-- =============================================================================
-- Everwish 0016 · One universal reveal: December 25
--
-- Final product decision: there are no custom reveal dates. Every wish opens on
-- the first December 25 on or after the day it was written, and stays open for
-- good afterwards:
--
--   written 9 Dec 2026  → opens 25 Dec 2026
--   written 25 Dec 2026 → open straight away (it is Christmas Day)
--   written 3 Jan 2027  → opens 25 Dec 2027
--
-- Everything is decided here, on the server's clock, never the browser's:
--   * wish messages AND sender identities (name, traits, hints) stay sealed to
--     the tree owner and everyone else until the wish opens; the writer can
--     always read their own wish;
--   * the ornament, card design and the wish count are visible all year;
--   * owners no longer read sender names directly from tables (wishes.display_name,
--     fan_stats, new-wish notifications), only through the functions below.
--
-- The reveal moment is 25 Dec 00:00 UTC (public.reveal_day_start). The app clock
-- (public.app_now) is now() plus an offset that only the service role can set,
-- so tests can visit Christmas; it must stay at zero in production.
-- =============================================================================

-- ---------- App clock ---------------------------------------------------------------------
create table public.app_clock (
  id         boolean primary key default true check (id),
  "offset"   interval not null default interval '0',
  updated_at timestamptz not null default now()
);
insert into public.app_clock default values;
alter table public.app_clock enable row level security;      -- no policies: service role only
revoke all on public.app_clock from anon, authenticated;

create function public.app_now()
returns timestamptz language sql stable
set search_path = ''
as $$ select now() + coalesce((select c."offset" from public.app_clock c where c.id), interval '0') $$;

-- ---------- The reveal rule ----------------------------------------------------------------
create function public.reveal_day_start(p_year int)
returns timestamptz language sql immutable
set search_path = ''
as $$ select make_timestamptz(p_year, 12, 25, 0, 0, 0, 'UTC') $$;

-- When a wish written at p_written opens.
create function public.wish_unlock_at(p_written timestamptz)
returns timestamptz language sql immutable
set search_path = ''
as $$
  select case
           when p_written < public.reveal_day_start(y) then public.reveal_day_start(y)
           when p_written < public.reveal_day_start(y) + interval '1 day' then p_written   -- written on Christmas Day
           else public.reveal_day_start(y + 1)
         end
    from (select extract(year from p_written at time zone 'UTC')::int as y) s
$$;

create function public.wish_is_unlocked(p_written timestamptz)
returns boolean language sql stable
set search_path = ''
as $$ select public.app_now() >= public.wish_unlock_at(p_written) $$;

-- The coming reveal: today's 25 December while it is Christmas Day, else the next one.
create function public.next_reveal_at()
returns timestamptz language sql stable
set search_path = ''
as $$
  select case
           when public.app_now() < public.reveal_day_start(y) + interval '1 day' then public.reveal_day_start(y)
           else public.reveal_day_start(y + 1)
         end
    from (select extract(year from public.app_now() at time zone 'UTC')::int as y) s
$$;

create function public.is_reveal_day()
returns boolean language sql stable
set search_path = ''
as $$ select public.app_now() >= public.next_reveal_at() $$;

-- Wishes are dated by the app clock.
alter table public.wishes alter column created_at set default public.app_now();
create index wishes_tree_created_idx on public.wishes (tree_id, created_at);

-- ---------- No custom reveal dates -----------------------------------------------------------
drop function public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[], timestamptz);
CREATE OR REPLACE FUNCTION public.publish_tree(p_request_id uuid, p_username text, p_display_name text, p_owner_name text, p_title text, p_template_id text, p_background_id text, p_music_track_id text, p_lights_enabled boolean, p_starter_decorations text[])
 RETURNS TABLE(tree_id uuid, slug text, created boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_check record;
  v_tree  public.trees%rowtype;
  v_geo   jsonb;
begin
  if v_uid is null or public.is_guest() then
    raise exception using errcode = 'P0001', message = 'REGISTERED_ACCOUNT_REQUIRED';
  end if;
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'REQUEST_ID_REQUIRED';
  end if;

  -- Serialise per user (also makes the idempotency check race-free).
  perform 1 from public.profiles where id = v_uid for update;

  -- Same request again (double click, retry after a network error) → same tree.
  select * into v_tree from public.trees t where t.owner_id = v_uid and t.creation_request_id = p_request_id;
  if found then
    return query select v_tree.id, v_tree.slug, false;
    return;
  end if;

  select * into v_check from public.check_username(p_username);
  if not v_check.available then
    raise exception using errcode = 'P0001', message = v_check.reason;
  end if;

  if (select count(*) from public.trees t where t.owner_id = v_uid) >= 10 then
    raise exception using errcode = 'P0001', message = 'TREE_LIMIT_REACHED';
  end if;
  select x.geometry into v_geo from public.tree_templates x where x.id = p_template_id and x.is_active;
  if v_geo is null then
    raise exception using errcode = 'P0001', message = 'INVALID_TEMPLATE';
  end if;
  if not exists (select 1 from public.backgrounds x where x.id = p_background_id and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_BACKGROUND';
  end if;
  if p_music_track_id is not null
     and not exists (select 1 from public.music_tracks x where x.id = p_music_track_id and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_MUSIC';
  end if;
  if cardinality(coalesce(p_starter_decorations, '{}')) > 8
     or exists (select 1 from unnest(coalesce(p_starter_decorations, '{}')) s(id)
                 where not exists (select 1 from public.decorations x where x.id = s.id and x.is_active)) then
    raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
  end if;

  update public.profiles
     set username = v_check.username,
         display_name = coalesce(nullif(trim(p_display_name), ''), display_name)
   where id = v_uid;

  insert into public.trees (owner_id, template_id, title, owner_name, creation_request_id)
  values (v_uid, p_template_id, trim(p_title), trim(p_owner_name), p_request_id)
  returning * into v_tree;

  update public.tree_customizations
     set background_id  = p_background_id,
         music_track_id = p_music_track_id,
         lights_enabled = coalesce(p_lights_enabled, true)
   where tree_customizations.tree_id = v_tree.id;

  -- Starter decorations hang at the design's default slots, filled top → bottom;
  -- a topper goes to the design's topper anchor (only the first one counts).
  insert into public.tree_decorations (tree_id, decoration_id, x, y, scale, layer, z)
  select v_tree.id, s.id, s.pt[1], s.pt[2], s.default_scale, 'front', (s.ord - 1)::smallint
    from (
      select x.id, x.ord, d.kind, d.default_scale,
             row_number() over (partition by d.kind order by x.ord) as rn,
             case when d.kind = 'topper'
                  then array[(v_geo->'topper'->>0)::numeric, (v_geo->'topper'->>1)::numeric]
                  else array[
                    (v_geo->'slots'->((row_number() over (partition by d.kind order by x.ord) - 1)
                       % jsonb_array_length(v_geo->'slots'))::int->>0)::numeric,
                    (v_geo->'slots'->((row_number() over (partition by d.kind order by x.ord) - 1)
                       % jsonb_array_length(v_geo->'slots'))::int->>1)::numeric]
             end as pt
        from unnest(coalesce(p_starter_decorations, '{}')) with ordinality as x(id, ord)
        join public.decorations d on d.id = x.id
    ) s
   where not (s.kind = 'topper' and s.rn > 1);

  insert into public.tree_customization_versions (tree_id, version, config)
  values (v_tree.id, 1, public.tree_config(v_tree.id));

  delete from public.tree_drafts where user_id = v_uid;

  return query select v_tree.id, v_tree.slug, true;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'USERNAME_TAKEN';
  when foreign_key_violation then
    raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
end;
$function$;

revoke execute on function public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[]) from public, anon;
grant  execute on function public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[]) to authenticated;

-- New-wish notifications no longer carry the sender's name.
CREATE OR REPLACE FUNCTION public.submit_wish(p_author_id uuid, p_slug text, p_message text, p_decoration_id text, p_design_id text, p_identity_mode wish_identity_mode DEFAULT 'signed'::wish_identity_mode, p_signature text DEFAULT NULL::text, p_traits text[] DEFAULT '{}'::text[], p_is_public boolean DEFAULT false, p_hints jsonb DEFAULT '[]'::jsonb, p_submission_key uuid DEFAULT NULL::uuid, p_client_hash text DEFAULT NULL::text)
 RETURNS TABLE(wish_id uuid, page integer, wish_number integer, wish_count integer, replayed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          jsonb_build_object('identity_mode', p_identity_mode,
                             'page', ceil(v_ord::numeric / v_per)::int));

  return query select v_wish_id, ceil(v_ord::numeric / v_per)::int, v_ord, v_count, false;
end;
$function$;
update public.notifications set payload = payload - 'display_name' where type = 'new_wish' and payload ? 'display_name';

-- ---------- Sender identities: through functions only ----------------------------------------
-- Owners and writers still read wish metadata directly, but not who wrote it.
revoke select on public.wishes from authenticated;
grant  select (id, tree_id, position, decoration_id, design_id, identity_mode, is_public, status,
               pinned_at, created_at, updated_at) on public.wishes to authenticated;

-- Fan statistics name the writers: only the fan reads their own row; owners see
-- top fans through get_top_fans, which counts opened wishes only.
drop policy "fan_stats: tree owner or fan reads" on public.fan_stats;
create policy "fan_stats: fan reads own" on public.fan_stats
  for select to authenticated using (fan_id = (select auth.uid()));

-- ---------- Reading -----------------------------------------------------------------------------
-- author: always · owner: once the wish has opened · anyone: once opened, if the writer made it public
create or replace function public.read_wish(p_wish_id uuid)
returns table (
  wish_id uuid, can_read boolean, locked_reason text, reveal_at timestamptz,
  identity_mode public.wish_identity_mode, display_name text, design_id text, decoration_id text,
  message text, signature text, hints jsonb, is_mine boolean, created_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  w public.wishes%rowtype;
  t public.trees%rowtype;
  c public.wish_contents%rowtype;
  v_author boolean; v_owner boolean; v_open boolean; v_can boolean;
begin
  select * into w from public.wishes where id = p_wish_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  select * into t from public.trees where id = w.tree_id;
  select * into c from public.wish_contents where wish_id = w.id;

  v_author := v_uid is not null and c.author_id = v_uid;
  v_owner  := v_uid is not null and t.owner_id = v_uid;
  v_open   := public.wish_is_unlocked(w.created_at);

  if (w.status = 'hidden' and not (v_owner or v_author)) or (w.status = 'removed' and not v_author) then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;

  v_can := v_author or (v_open and (v_owner or (w.is_public and w.status = 'visible')));

  return query select
    w.id, v_can,
    case when v_can then null when not v_open then 'NOT_REVEALED' else 'PRIVATE' end,
    public.wish_unlock_at(w.created_at), w.identity_mode,
    case when v_author or v_open then w.display_name end,
    w.design_id, w.decoration_id,
    case when v_can then c.message end,
    case when v_can then c.signature end,
    case when v_can and (v_author or v_owner) then c.hints else '[]'::jsonb end,
    v_author, w.created_at;
end;
$$;

create or replace function public.get_my_wishes()
returns table (
  wish_id uuid, tree_slug text, tree_title text, owner_name text, reveal_at timestamptz,
  decoration_id text, design_id text, identity_mode public.wish_identity_mode,
  message text, status public.wish_status, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select w.id, t.slug, t.title, t.owner_name, public.wish_unlock_at(w.created_at), w.decoration_id, w.design_id,
         w.identity_mode, c.message, w.status, w.created_at
    from public.wish_contents c
    join public.wishes w on w.id = c.wish_id
    join public.trees  t on t.id = w.tree_id
   where c.author_id = (select auth.uid())
   order by w.created_at desc
$$;

-- Writers can take a wish back until it opens.
create or replace function public.delete_my_wish(p_wish_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  w public.wishes%rowtype;
begin
  select wi.* into w from public.wishes wi
    join public.wish_contents c on c.wish_id = wi.id
   where wi.id = p_wish_id and c.author_id = v_uid;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  if public.wish_is_unlocked(w.created_at) then
    raise exception using errcode = 'P0001', message = 'WISH_LOCKED';
  end if;

  if w.identity_mode = 'signed' then
    update public.fan_stats set wish_count = greatest(wish_count - 1, 0)
     where tree_id = w.tree_id and fan_id = v_uid;
    delete from public.fan_stats where tree_id = w.tree_id and fan_id = v_uid and wish_count = 0;
  end if;
  delete from public.wishes where id = w.id;
end;
$$;

-- Top fans: signed wishes that have opened (names stay sealed until then).
create or replace function public.get_top_fans(p_slug text, p_limit int default 10)
returns table (rank int, display_name text, wish_count int)
language sql stable security definer
set search_path = ''
as $$
  select (row_number() over (order by f.n desc, f.first_at))::int, f.name, f.n
    from (
      select c.author_id,
             (array_agg(w.display_name order by w.created_at desc))[1] as name,
             count(*)::int as n,
             min(w.created_at) as first_at
        from public.trees t
        join public.wishes w on w.tree_id = t.id and w.status = 'visible' and w.identity_mode = 'signed'
        join public.wish_contents c on c.wish_id = w.id
       where t.slug = p_slug and public.wish_is_unlocked(w.created_at)
       group by c.author_id
    ) f
   order by f.n desc, f.first_at
   limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;

-- ---------- Public tree + wishes ------------------------------------------------------------
drop function public.get_public_tree(text);
create function public.get_public_tree(p_slug text)
returns table (
  id uuid, slug text, title text, owner_name text, owner_username text, template_id text,
  next_reveal_at timestamptz, is_reveal_day boolean, closes_at timestamptz, is_open boolean,
  wish_count int, sealed_count int, opened_count int, total_pages int,
  background_id text, music_track_id text, lights_enabled boolean, music_autoplay boolean,
  config jsonb, settings jsonb,
  is_owner boolean, created_at timestamptz, server_now timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.owner_name, p.username, t.template_id,
         public.next_reveal_at(), public.is_reveal_day(), t.closes_at,
         (t.accepting_wishes and (t.closes_at is null or t.closes_at > now())),
         s.total, s.total - s.opened, s.opened,
         greatest(1, ceil(s.total::numeric / public.wishes_per_page())::int),
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay,
         public.tree_config(t.id), c.settings,
         coalesce(t.owner_id = (select auth.uid()), false),
         t.created_at, public.app_now()
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
    join public.profiles p on p.id = t.owner_id
    cross join lateral (
      select count(*)::int as total,
             (count(*) filter (where public.wish_is_unlocked(w.created_at)))::int as opened
        from public.wishes w where w.tree_id = t.id and w.status = 'visible'
    ) s
   where t.slug = p_slug
$$;
revoke execute on function public.get_public_tree(text) from public;
grant  execute on function public.get_public_tree(text) to anon, authenticated;

drop function public.get_tree_wishes(text, int);
create function public.get_tree_wishes(p_slug text, p_page int default 1)
returns table (
  id uuid, page int, slot int, decoration_id text, design_id text,
  identity_mode public.wish_identity_mode, display_name text, traits text[],
  is_public boolean, is_pinned boolean, is_mine boolean, is_unlocked boolean, unlock_at timestamptz,
  created_at timestamptz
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
           w.decoration_id, w.design_id, w.identity_mode,
           case when x.open or x.mine then w.display_name end,
           case when x.open or x.mine then w.traits else '{}'::text[] end,
           w.is_public, w.pinned_at is not null, x.mine, x.open, public.wish_unlock_at(w.created_at),
           w.created_at
      from public.public_wish_order(v_tree_id) o
      join public.wishes w on w.id = o.wish_id
      cross join lateral (
        select public.wish_is_unlocked(w.created_at) as open,
               exists (select 1 from public.wish_contents c where c.wish_id = w.id and c.author_id = (select auth.uid())) as mine
      ) x
     where o.ord > (p_page - 1) * v_per and o.ord <= p_page * v_per
     order by o.ord;
end;
$$;
revoke execute on function public.get_tree_wishes(text, int) from public;
grant  execute on function public.get_tree_wishes(text, int) to anon, authenticated;

-- Every visible wish as an ornament for the tree itself (newest last), up to p_limit.
create function public.get_tree_ornaments(p_slug text, p_limit int default 120)
returns table (
  id uuid, ord int, decoration_id text, is_public boolean, is_pinned boolean,
  is_mine boolean, is_unlocked boolean, unlock_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_tree_id uuid;
begin
  select t.id into v_tree_id from public.trees t where t.slug = p_slug;
  if v_tree_id is null then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  return query
    select w.id, (row_number() over (order by w.position))::int, w.decoration_id, w.is_public,
           w.pinned_at is not null,
           exists (select 1 from public.wish_contents c where c.wish_id = w.id and c.author_id = (select auth.uid())),
           public.wish_is_unlocked(w.created_at), public.wish_unlock_at(w.created_at)
      from (select * from public.wishes w0
             where w0.tree_id = v_tree_id and w0.status = 'visible'
             order by w0.position desc
             limit least(greatest(coalesce(p_limit, 120), 1), 200)) w
     order by w.position;
end;
$$;
revoke execute on function public.get_tree_ornaments(text, int) from public;
grant  execute on function public.get_tree_ornaments(text, int) to anon, authenticated;

-- ---------- Owner ---------------------------------------------------------------------------------
drop function public.get_owner_wishes(text, text, text, text, int, int);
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
  created_at timestamptz, is_unlocked boolean, unlock_at timestamptz,
  message text, signature text, total_count int
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tree    public.trees%rowtype;
  v_q       text := nullif(trim(p_search), '');
  v_pattern text;
begin
  select * into v_tree from public.trees t where t.id = public.owned_tree_id(p_slug);
  if p_filter is null or p_filter not in ('all', 'visible', 'hidden', 'pinned', 'signed', 'anonymous', 'sealed', 'opened') then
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
  v_pattern := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select w.id, w.decoration_id, w.design_id, w.identity_mode,
           case when x.open then w.display_name end,
           w.is_public, w.status, w.pinned_at is not null, w.created_at,
           x.open, public.wish_unlock_at(w.created_at),
           case when x.open then c.message end,
           case when x.open then c.signature end,
           (count(*) over ())::int
      from public.wishes w
      join public.wish_contents c on c.wish_id = w.id
      cross join lateral (select public.wish_is_unlocked(w.created_at) as open) x
     where w.tree_id = v_tree.id
       and w.status <> 'removed'
       and case p_filter
             when 'visible'   then w.status = 'visible'
             when 'hidden'    then w.status = 'hidden'
             when 'pinned'    then w.pinned_at is not null
             when 'signed'    then w.identity_mode = 'signed'
             when 'anonymous' then w.identity_mode <> 'signed'
             when 'sealed'    then not x.open
             when 'opened'    then x.open
             else true
           end
       -- sealed wishes can't be found by their (sealed) name or message
       and (v_q is null or (x.open and (w.display_name ilike v_pattern or c.message ilike v_pattern)))
     order by
       case when p_sort = 'pinned' then w.pinned_at end desc nulls last,
       case when p_sort = 'name' then lower(case when x.open then w.display_name end) end asc nulls last,
       case when p_sort = 'oldest' then w.position end asc,
       w.position desc
     limit p_per_page offset (p_page - 1) * p_per_page;
end;
$$;
revoke execute on function public.get_owner_wishes(text, text, text, text, int, int) from public, anon;
grant  execute on function public.get_owner_wishes(text, text, text, text, int, int) to authenticated;

drop function public.get_owner_wish_summary(text);
create function public.get_owner_wish_summary(p_slug text)
returns table (
  total int, visible int, hidden int, pinned int, signed int, anonymous int,
  sealed int, opened int, next_reveal_at timestamptz, is_reveal_day boolean, server_now timestamptz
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
           (count(*) filter (where not public.wish_is_unlocked(w.created_at)))::int,
           (count(*) filter (where public.wish_is_unlocked(w.created_at)))::int,
           public.next_reveal_at(), public.is_reveal_day(), public.app_now()
      from public.wishes w
     where w.tree_id = v_tree.id and w.status <> 'removed';
end;
$$;
revoke execute on function public.get_owner_wish_summary(text) from public, anon;
grant  execute on function public.get_owner_wish_summary(text) to authenticated;

-- ---------- Remove the per-tree reveal date ----------------------------------------------------
alter table public.trees drop column reveal_at;
drop function public.default_reveal_at();

-- The clock and reveal helpers are used inside the functions above only.
revoke execute on function public.app_now()                     from public, anon, authenticated;
revoke execute on function public.reveal_day_start(int)         from public, anon, authenticated;
revoke execute on function public.wish_unlock_at(timestamptz)   from public, anon, authenticated;
revoke execute on function public.wish_is_unlocked(timestamptz) from public, anon, authenticated;
revoke execute on function public.next_reveal_at()              from public, anon, authenticated;
revoke execute on function public.is_reveal_day()               from public, anon, authenticated;
