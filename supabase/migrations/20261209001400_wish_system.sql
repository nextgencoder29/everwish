-- =============================================================================
-- Everwish 0014 · The wish system
--
-- Visitors
--   submit_wish(...)   the ONLY way to write a wish. Callable by the server only
--                      (service_role): the Next.js server action checks the
--                      visitor's session, the form's honeypot and timing token,
--                      and passes the author id plus a hashed client address.
--                      Clients can no longer call a write function directly,
--                      so none of the server checks can be skipped.
--   Protections, all enforced here as well:
--     · validation        message 1–1000 chars, name 1–40, active card + ornament
--     · rate limits       10 wishes / 10 min per writer, 30 / hour per client address
--     · spam              more than 2 links, or one character repeated 25+ times
--     · duplicates        the same submission key returns the first result
--                         (double clicks, retries); the same text by the same
--                         writer on the same tree within 24 h is refused
--     · own tree          owners can't write wishes on their own tree
--
-- Owners
--   get_owner_wishes       search, filter, sort and page through every wish
--   get_owner_wish_summary counts per filter
--   set_wish_pinned        pin / unpin (max 12, shown first on the public page)
--   set_wish_status        hide / unhide (exists since 0007)
--   owner_delete_wish      delete for good
--   Every one of them checks that the caller owns the tree.
--
-- Public pagination is now "dense": pages are counted over the wishes that are
-- visible (pinned first, then in the order they were written), so hidden or
-- deleted wishes never leave holes. trees.wish_count stays the position
-- allocator only.
-- =============================================================================

-- ---------- Columns ------------------------------------------------------------------
alter table public.wishes add column pinned_at timestamptz;
create index wishes_public_order_idx on public.wishes (tree_id, status, pinned_at desc nulls last, position);

-- One random key per submission (per form). Scoped to the author, so nobody can
-- look up someone else's wish with a key.
alter table public.wish_contents add column submission_key uuid;
create unique index wish_contents_author_submission_key on public.wish_contents (author_id, submission_key)
  where submission_key is not null;

-- ---------- Rate limit events per client address ---------------------------------------
-- client_hash is an HMAC of the visitor's IP address made by the server with a
-- server-only secret: no raw address is ever stored. Rows older than a day are
-- cleaned up as new ones arrive.
create table public.wish_rate_events (
  id           bigint generated always as identity primary key,
  client_hash  text not null check (client_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now()
);
create index wish_rate_events_client_idx on public.wish_rate_events (client_hash, created_at desc);
alter table public.wish_rate_events enable row level security;   -- no policies: functions only
revoke all on public.wish_rate_events from anon, authenticated;

-- ---------- Helpers ----------------------------------------------------------------------
-- Same rules as src/features/wishes/rules.ts (the form checks them first).
create function public.wish_spam_reason(p_message text)
returns text language sql immutable
set search_path = ''
as $$
  select case
    when (select count(*) from regexp_matches(coalesce(p_message, ''), '(https?://|www\.)', 'gi')) > 2 then 'TOO_MANY_LINKS'
    when coalesce(p_message, '') ~ '(.)\1{24,}' then 'REPEATED_CHARACTERS'
  end
$$;

create function public.normalize_wish_text(p_text text)
returns text language sql immutable
set search_path = ''
as $$ select lower(regexp_replace(trim(coalesce(p_text, '')), '\s+', ' ', 'g')) $$;

-- Public order of a tree's visible wishes: pinned first (latest pin first), then
-- in the order they were written. ord is 1-based.
create function public.public_wish_order(p_tree_id uuid)
returns table (wish_id uuid, ord int)
language sql stable
set search_path = ''
as $$
  select w.id, (row_number() over (order by w.pinned_at desc nulls last, w.position))::int
    from public.wishes w
   where w.tree_id = p_tree_id and w.status = 'visible'
$$;

create function public.visible_wish_count(p_tree_id uuid)
returns int language sql stable
set search_path = ''
as $$ select count(*)::int from public.wishes w where w.tree_id = p_tree_id and w.status = 'visible' $$;

-- ---------- Submit a wish (server only) --------------------------------------------------
drop function public.create_wish(text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb);

create function public.submit_wish(
  p_author_id      uuid,
  p_slug           text,
  p_message        text,
  p_decoration_id  text,
  p_design_id      text,
  p_identity_mode  public.wish_identity_mode default 'signed',
  p_signature      text default null,
  p_traits         text[] default '{}',
  p_is_public      boolean default false,
  p_hints          jsonb default '[]'::jsonb,
  p_submission_key uuid default null,
  p_client_hash    text default null
)
returns table (wish_id uuid, page int, wish_number int, wish_count int, replayed boolean)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tree     public.trees%rowtype;
  v_position int;
  v_wish_id  uuid;
  v_name     text;
  v_message  text := trim(p_message);
  v_ord      int;
  v_count    int;
  v_per constant int := public.wishes_per_page();
begin
  if p_author_id is null or not exists (select 1 from public.profiles where id = p_author_id) then
    raise exception using errcode = 'P0001', message = 'AUTH_REQUIRED';
  end if;

  -- Lock the tree row: serialises slot allocation and repeated submissions.
  select * into v_tree from public.trees where slug = p_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;

  -- The same submission again (double click, network retry): return the first result.
  if p_submission_key is not null then
    select c.wish_id into v_wish_id
      from public.wish_contents c join public.wishes w on w.id = c.wish_id
     where c.author_id = p_author_id and c.submission_key = p_submission_key and w.tree_id = v_tree.id;
    if v_wish_id is not null then
      select o.ord into v_ord from public.public_wish_order(v_tree.id) o where o.wish_id = v_wish_id;
      return query select v_wish_id, greatest(1, ceil(coalesce(v_ord, 1)::numeric / v_per)::int),
                          coalesce(v_ord, 0), public.visible_wish_count(v_tree.id), true;
      return;
    end if;
  end if;

  if v_tree.owner_id = p_author_id then
    raise exception using errcode = 'P0001', message = 'OWN_TREE';
  end if;
  if not v_tree.accepting_wishes or (v_tree.closes_at is not null and v_tree.closes_at <= now()) then
    raise exception using errcode = 'P0001', message = 'TREE_CLOSED';
  end if;

  -- Validation
  if v_message is null or char_length(v_message) not between 1 and 1000 then
    raise exception using errcode = 'P0001', message = 'INVALID_MESSAGE';
  end if;
  v_name := nullif(trim(p_signature), '');
  if p_identity_mode = 'signed' and v_name is null then
    raise exception using errcode = 'P0001', message = 'SIGNATURE_REQUIRED';
  end if;
  if p_identity_mode = 'signed' and char_length(v_name) > 40 then
    raise exception using errcode = 'P0001', message = 'INVALID_NAME';
  end if;
  if not exists (select 1 from public.decorations d where d.id = p_decoration_id and d.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
  end if;
  if not exists (select 1 from public.wish_designs d where d.id = p_design_id and d.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_DESIGN';
  end if;
  if p_client_hash is not null and p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'INVALID_CLIENT';
  end if;

  -- Spam
  if public.wish_spam_reason(v_message) is not null then
    raise exception using errcode = 'P0001', message = 'SPAM_DETECTED';
  end if;

  -- Rate limits: per writer (all trees) and per client address.
  if (select count(*) from public.wish_contents
       where author_id = p_author_id and created_at > now() - interval '10 minutes') >= 10 then
    raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
  end if;
  if p_client_hash is not null then
    if (select count(*) from public.wish_rate_events
         where client_hash = p_client_hash and created_at > now() - interval '1 hour') >= 30 then
      raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
    end if;
  end if;

  -- The same text by the same writer on this tree within a day.
  if exists (select 1 from public.wish_contents c join public.wishes w on w.id = c.wish_id
              where c.author_id = p_author_id and w.tree_id = v_tree.id
                and c.created_at > now() - interval '24 hours'
                and public.normalize_wish_text(c.message) = public.normalize_wish_text(v_message)) then
    raise exception using errcode = 'P0001', message = 'DUPLICATE_WISH';
  end if;

  -- Write
  v_position := v_tree.wish_count;
  update public.trees set wish_count = wish_count + 1 where id = v_tree.id;

  insert into public.wishes (tree_id, position, decoration_id, design_id, identity_mode, display_name, traits, is_public)
  values (v_tree.id, v_position, p_decoration_id, p_design_id, p_identity_mode,
          case when p_identity_mode = 'signed' then v_name end,
          coalesce(p_traits, '{}'), coalesce(p_is_public, false))
  returning id into v_wish_id;

  insert into public.wish_contents (wish_id, author_id, message, signature, hints, submission_key)
  values (v_wish_id, p_author_id, v_message,
          case when p_identity_mode = 'signed' then v_name end,
          case when p_identity_mode = 'guess' then coalesce(p_hints, '[]'::jsonb) else '[]'::jsonb end,
          p_submission_key);

  if p_client_hash is not null then
    delete from public.wish_rate_events where client_hash = p_client_hash and created_at < now() - interval '1 day';
    insert into public.wish_rate_events (client_hash) values (p_client_hash);
  end if;

  if p_identity_mode = 'signed' then
    insert into public.fan_stats as f (tree_id, fan_id, display_name, wish_count)
    values (v_tree.id, p_author_id, v_name, 1)
    on conflict (tree_id, fan_id) do update
      set wish_count = f.wish_count + 1, display_name = excluded.display_name, last_wish_at = now();
  end if;

  select o.ord into v_ord from public.public_wish_order(v_tree.id) o where o.wish_id = v_wish_id;
  v_count := public.visible_wish_count(v_tree.id);

  insert into public.notifications (user_id, type, tree_id, wish_id, payload)
  values (v_tree.owner_id, 'new_wish', v_tree.id, v_wish_id,
          jsonb_build_object('display_name', case when p_identity_mode = 'signed' then v_name end,
                             'identity_mode', p_identity_mode,
                             'page', ceil(v_ord::numeric / v_per)::int));

  return query select v_wish_id, ceil(v_ord::numeric / v_per)::int, v_ord, v_count, false;
end;
$$;

-- ---------- Public wishes: dense pages, pinned first ---------------------------------------
drop function public.get_tree_wishes(text, int);
create function public.get_tree_wishes(p_slug text, p_page int default 1)
returns table (
  id uuid, page int, slot int, decoration_id text, design_id text,
  identity_mode public.wish_identity_mode, display_name text, traits text[],
  is_public boolean, is_pinned boolean, is_mine boolean, created_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tree_id uuid;
  v_per constant int := public.wishes_per_page();
begin
  if p_page is null or p_page < 1 then
    raise exception using errcode = 'P0001', message = 'INVALID_PAGE';
  end if;
  select t.id into v_tree_id from public.trees t where t.slug = p_slug;
  if v_tree_id is null then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;

  return query
    select w.id, p_page, o.ord - 1 - (p_page - 1) * v_per,
           w.decoration_id, w.design_id, w.identity_mode, w.display_name, w.traits,
           w.is_public, w.pinned_at is not null,
           exists (select 1 from public.wish_contents c where c.wish_id = w.id and c.author_id = (select auth.uid())),
           w.created_at
      from public.public_wish_order(v_tree_id) o
      join public.wishes w on w.id = o.wish_id
     where o.ord > (p_page - 1) * v_per and o.ord <= p_page * v_per
     order by o.ord;
end;
$$;

-- total_pages now counts visible wishes only (same return type as 0012).
create or replace function public.get_public_tree(p_slug text)
returns table (
  id uuid, slug text, title text, owner_name text, owner_username text, template_id text,
  reveal_at timestamptz, closes_at timestamptz, is_open boolean, is_revealed boolean,
  wish_count int, total_pages int,
  background_id text, music_track_id text, lights_enabled boolean, music_autoplay boolean,
  config jsonb, settings jsonb,
  is_owner boolean, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.owner_name, p.username, t.template_id,
         t.reveal_at, t.closes_at,
         (t.accepting_wishes and (t.closes_at is null or t.closes_at > now())),
         (now() >= t.reveal_at),
         public.visible_wish_count(t.id),
         greatest(1, ceil(public.visible_wish_count(t.id)::numeric / public.wishes_per_page())::int),
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay,
         public.tree_config(t.id), c.settings,
         coalesce(t.owner_id = (select auth.uid()), false),
         t.created_at
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
    join public.profiles p on p.id = t.owner_id
   where t.slug = p_slug
$$;

-- ---------- Owner: list, search, filter, sort, page ----------------------------------------
-- Messages and signatures come back only once the tree is revealed (the same rule
-- as read_wish), and search looks inside messages only then.
create function public.get_owner_wishes(
  p_slug     text,
  p_search   text default null,
  p_filter   text default 'all',
  p_sort     text default 'newest',
  p_page     int  default 1,
  p_per_page int  default 10
)
returns table (
  id uuid, decoration_id text, design_id text, identity_mode public.wish_identity_mode,
  display_name text, is_public boolean, status public.wish_status, is_pinned boolean,
  created_at timestamptz, message text, signature text, total_count int
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tree     public.trees%rowtype;
  v_revealed boolean;
  v_q        text := nullif(trim(p_search), '');
  v_pattern  text;
begin
  select * into v_tree from public.trees t where t.id = public.owned_tree_id(p_slug);
  if p_filter is null or p_filter not in ('all', 'visible', 'hidden', 'pinned', 'signed', 'anonymous') then
    raise exception using errcode = 'P0001', message = 'INVALID_FILTER';
  end if;
  if p_sort is null or p_sort not in ('newest', 'oldest', 'name', 'pinned') then
    raise exception using errcode = 'P0001', message = 'INVALID_SORT';
  end if;
  if p_page is null or p_page < 1 or p_per_page is null or p_per_page not between 1 and 50 then
    raise exception using errcode = 'P0001', message = 'INVALID_PAGE';
  end if;
  if v_q is not null and char_length(v_q) > 100 then
    raise exception using errcode = 'P0001', message = 'INVALID_SEARCH';
  end if;

  v_revealed := now() >= v_tree.reveal_at;
  v_pattern := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select w.id, w.decoration_id, w.design_id, w.identity_mode, w.display_name, w.is_public, w.status,
           w.pinned_at is not null, w.created_at,
           case when v_revealed then c.message end,
           case when v_revealed then c.signature end,
           (count(*) over ())::int
      from public.wishes w
      join public.wish_contents c on c.wish_id = w.id
     where w.tree_id = v_tree.id
       and w.status <> 'removed'
       and case p_filter
             when 'visible'   then w.status = 'visible'
             when 'hidden'    then w.status = 'hidden'
             when 'pinned'    then w.pinned_at is not null
             when 'signed'    then w.identity_mode = 'signed'
             when 'anonymous' then w.identity_mode <> 'signed'
             else true
           end
       and (v_q is null
            or w.display_name ilike v_pattern
            or (v_revealed and c.message ilike v_pattern))
     order by
       case when p_sort = 'pinned' then w.pinned_at end desc nulls last,
       case when p_sort = 'name' then lower(w.display_name) end asc nulls last,
       case when p_sort = 'oldest' then w.position end asc,
       w.position desc
     limit p_per_page offset (p_page - 1) * p_per_page;
end;
$$;

create function public.get_owner_wish_summary(p_slug text)
returns table (
  total int, visible int, hidden int, pinned int, signed int, anonymous int,
  reveal_at timestamptz, is_revealed boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_tree public.trees%rowtype;
begin
  select * into v_tree from public.trees t where t.id = public.owned_tree_id(p_slug);
  return query
    select count(*)::int,
           (count(*) filter (where w.status = 'visible'))::int,
           (count(*) filter (where w.status = 'hidden'))::int,
           (count(*) filter (where w.pinned_at is not null))::int,
           (count(*) filter (where w.identity_mode = 'signed'))::int,
           (count(*) filter (where w.identity_mode <> 'signed'))::int,
           v_tree.reveal_at, now() >= v_tree.reveal_at
      from public.wishes w
     where w.tree_id = v_tree.id and w.status <> 'removed';
end;
$$;

-- ---------- Owner: pin, delete ---------------------------------------------------------
-- The wish, if the caller owns its tree; the same error otherwise (no probing).
create function public.owned_wish(p_wish_id uuid)
returns public.wishes language plpgsql stable security definer
set search_path = ''
as $$
declare w public.wishes%rowtype;
begin
  select wi.* into w
    from public.wishes wi join public.trees t on t.id = wi.tree_id
   where wi.id = p_wish_id and t.owner_id = (select auth.uid()) and wi.status <> 'removed';
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  return w;
end;
$$;

create function public.set_wish_pinned(p_wish_id uuid, p_pinned boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare w public.wishes%rowtype := public.owned_wish(p_wish_id);
begin
  if coalesce(p_pinned, false) and w.pinned_at is null then
    -- lock the tree so two pins at once can't pass the limit together
    perform 1 from public.trees where id = w.tree_id for update;
    if (select count(*) from public.wishes where tree_id = w.tree_id and pinned_at is not null and status <> 'removed')
       >= public.wishes_per_page() then
      raise exception using errcode = 'P0001', message = 'PIN_LIMIT';
    end if;
    update public.wishes set pinned_at = now() where id = w.id;
  elsif not coalesce(p_pinned, false) then
    update public.wishes set pinned_at = null where id = w.id;
  end if;
end;
$$;

create function public.owner_delete_wish(p_wish_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  w public.wishes%rowtype := public.owned_wish(p_wish_id);
  v_author uuid;
begin
  if w.identity_mode = 'signed' then
    select author_id into v_author from public.wish_contents where wish_id = w.id;
    update public.fan_stats set wish_count = greatest(wish_count - 1, 0)
     where tree_id = w.tree_id and fan_id = v_author;
    delete from public.fan_stats where tree_id = w.tree_id and fan_id = v_author and wish_count = 0;
  end if;
  delete from public.wishes where id = w.id;   -- cascades to contents, notifications, reports
end;
$$;

-- ---------- Permissions ------------------------------------------------------------------
revoke execute on function public.wish_spam_reason(text)          from public, anon, authenticated;
revoke execute on function public.normalize_wish_text(text)       from public, anon, authenticated;
revoke execute on function public.public_wish_order(uuid)         from public, anon, authenticated;
revoke execute on function public.visible_wish_count(uuid)        from public, anon, authenticated;
revoke execute on function public.owned_wish(uuid)                from public, anon, authenticated;
revoke execute on function public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)
  from public, anon, authenticated;
grant  execute on function public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)
  to service_role;

revoke execute on function public.get_tree_wishes(text, int) from public;
grant  execute on function public.get_tree_wishes(text, int) to anon, authenticated;

revoke execute on function public.get_owner_wishes(text, text, text, text, int, int) from public, anon;
grant  execute on function public.get_owner_wishes(text, text, text, text, int, int) to authenticated;
revoke execute on function public.get_owner_wish_summary(text) from public, anon;
grant  execute on function public.get_owner_wish_summary(text) to authenticated;
revoke execute on function public.set_wish_pinned(uuid, boolean) from public, anon;
grant  execute on function public.set_wish_pinned(uuid, boolean) to authenticated;
revoke execute on function public.owner_delete_wish(uuid) from public, anon;
grant  execute on function public.owner_delete_wish(uuid) to authenticated;
