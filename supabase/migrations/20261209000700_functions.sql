-- =============================================================================
-- Everwish 0007 · API functions (RPC)
-- All business-critical writes and every read of sealed content go through here.
-- Errors are raised with errcode P0001 and a stable UPPER_SNAKE code as message,
-- which the app maps to user-facing copy.
-- =============================================================================

-- ---------- Tree (public view by slug) -----------------------------------------
create function public.get_public_tree(p_slug text)
returns table (
  id uuid, slug text, title text, owner_name text, template_id text,
  reveal_at timestamptz, closes_at timestamptz, is_open boolean, is_revealed boolean,
  wish_count int, total_pages int,
  background_id text, music_track_id text, lights_enabled boolean, music_autoplay boolean, settings jsonb,
  is_owner boolean, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.owner_name, t.template_id,
         t.reveal_at, t.closes_at,
         (t.accepting_wishes and (t.closes_at is null or t.closes_at > now())) as is_open,
         (now() >= t.reveal_at) as is_revealed,
         (select count(*)::int from public.wishes w where w.tree_id = t.id and w.status = 'visible') as wish_count,
         greatest(1, ceil(t.wish_count::numeric / public.wishes_per_page())::int) as total_pages,
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay, c.settings,
         coalesce(t.owner_id = (select auth.uid()), false) as is_owner,
         t.created_at
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
   where t.slug = p_slug
$$;

-- ---------- Wishes on one tree page (metadata only, never message text) -------
create function public.get_tree_wishes(p_slug text, p_page int default 1)
returns table (
  id uuid, page int, slot int, decoration_id text, design_id text,
  identity_mode public.wish_identity_mode, display_name text, traits text[],
  is_public boolean, is_mine boolean, created_at timestamptz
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
    select w.id, (w.position / v_per) + 1, w.position % v_per,
           w.decoration_id, w.design_id, w.identity_mode, w.display_name, w.traits,
           w.is_public,
           exists (select 1 from public.wish_contents c where c.wish_id = w.id and c.author_id = (select auth.uid())),
           w.created_at
      from public.wishes w
     where w.tree_id = v_tree_id
       and w.status = 'visible'
       and w.position >= (p_page - 1) * v_per
       and w.position <  p_page * v_per
     order by w.position;
end;
$$;

-- ---------- Trait counts for category tabs ------------------------------------
create function public.get_tree_trait_counts(p_slug text)
returns table (trait text, wish_count int)
language sql stable security definer
set search_path = ''
as $$
  select tr, count(*)::int
    from public.trees t
    join public.wishes w on w.tree_id = t.id and w.status = 'visible'
    cross join lateral unnest(w.traits) as tr
   where t.slug = p_slug
   group by tr
   order by count(*) desc, tr
$$;

-- ---------- Top fans (signed wishes only) -------------------------------------
create function public.get_top_fans(p_slug text, p_limit int default 10)
returns table (rank int, display_name text, wish_count int)
language sql stable security definer
set search_path = ''
as $$
  select (row_number() over (order by f.wish_count desc, f.first_wish_at))::int,
         f.display_name, f.wish_count
    from public.trees t
    join public.fan_stats f on f.tree_id = t.id and f.wish_count > 0
   where t.slug = p_slug
   order by f.wish_count desc, f.first_wish_at
   limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;

-- ---------- Create a wish (atomic slot allocation) -----------------------------
create function public.create_wish(
  p_slug          text,
  p_message       text,
  p_decoration_id text,
  p_design_id     text,
  p_identity_mode public.wish_identity_mode default 'signed',
  p_signature     text default null,
  p_traits        text[] default '{}',
  p_is_public     boolean default false,
  p_hints         jsonb default '[]'::jsonb
)
returns table (wish_id uuid, page int, slot int)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid      uuid := auth.uid();
  v_tree     public.trees%rowtype;
  v_position int;
  v_wish_id  uuid;
  v_name     text;
  v_per constant int := public.wishes_per_page();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'AUTH_REQUIRED';
  end if;

  -- Lock the tree row: serialises slot allocation for concurrent writers.
  select * into v_tree from public.trees where slug = p_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  if not v_tree.accepting_wishes or (v_tree.closes_at is not null and v_tree.closes_at <= now()) then
    raise exception using errcode = 'P0001', message = 'TREE_CLOSED';
  end if;

  -- Rate limit: max 10 wishes per writer per 10 minutes (all trees).
  if (select count(*) from public.wish_contents
       where author_id = v_uid and created_at > now() - interval '10 minutes') >= 10 then
    raise exception using errcode = 'P0001', message = 'RATE_LIMITED';
  end if;

  if not exists (select 1 from public.decorations d where d.id = p_decoration_id and d.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
  end if;
  if not exists (select 1 from public.wish_designs d where d.id = p_design_id and d.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_DESIGN';
  end if;

  v_name := nullif(trim(p_signature), '');
  if p_identity_mode = 'signed' and v_name is null then
    raise exception using errcode = 'P0001', message = 'SIGNATURE_REQUIRED';
  end if;

  v_position := v_tree.wish_count;
  update public.trees set wish_count = wish_count + 1 where id = v_tree.id;

  insert into public.wishes (tree_id, position, decoration_id, design_id, identity_mode, display_name, traits, is_public)
  values (v_tree.id, v_position, p_decoration_id, p_design_id, p_identity_mode,
          case when p_identity_mode = 'signed' then v_name end,
          coalesce(p_traits, '{}'), coalesce(p_is_public, false))
  returning id into v_wish_id;

  insert into public.wish_contents (wish_id, author_id, message, signature, hints)
  values (v_wish_id, v_uid, trim(p_message),
          case when p_identity_mode = 'signed' then v_name end,
          case when p_identity_mode = 'guess' then coalesce(p_hints, '[]'::jsonb) else '[]'::jsonb end);

  if p_identity_mode = 'signed' then
    insert into public.fan_stats as f (tree_id, fan_id, display_name, wish_count)
    values (v_tree.id, v_uid, v_name, 1)
    on conflict (tree_id, fan_id) do update
      set wish_count = f.wish_count + 1, display_name = excluded.display_name, last_wish_at = now();
  end if;

  if v_tree.owner_id <> v_uid then
    insert into public.notifications (user_id, type, tree_id, wish_id, payload)
    values (v_tree.owner_id, 'new_wish', v_tree.id, v_wish_id,
            jsonb_build_object('display_name', case when p_identity_mode = 'signed' then v_name end,
                               'identity_mode', p_identity_mode,
                               'page', (v_position / v_per) + 1));
  end if;

  return query select v_wish_id, (v_position / v_per) + 1, v_position % v_per;
end;
$$;

-- ---------- Read a wish (the ONLY path to message text) ------------------------
-- author: always · owner: from reveal_at · anyone: from reveal_at if writer made it public
create function public.read_wish(p_wish_id uuid)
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
  v_author boolean; v_owner boolean; v_revealed boolean; v_can boolean;
begin
  select * into w from public.wishes where id = p_wish_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  select * into t from public.trees where id = w.tree_id;
  select * into c from public.wish_contents where wish_id = w.id;

  v_author   := v_uid is not null and c.author_id = v_uid;
  v_owner    := v_uid is not null and t.owner_id = v_uid;
  v_revealed := now() >= t.reveal_at;

  -- hidden wishes: only owner/author; removed: only author
  if (w.status = 'hidden' and not (v_owner or v_author)) or (w.status = 'removed' and not v_author) then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;

  v_can := v_author or (v_owner and v_revealed) or (w.is_public and v_revealed and w.status = 'visible');

  return query select
    w.id, v_can,
    case when v_can then null when not v_revealed then 'NOT_REVEALED' else 'PRIVATE' end,
    t.reveal_at, w.identity_mode, w.display_name, w.design_id, w.decoration_id,
    case when v_can then c.message end,
    case when v_can then c.signature end,
    case when v_can and (v_author or v_owner) then c.hints else '[]'::jsonb end,
    v_author, w.created_at;
end;
$$;

-- ---------- Wishes I have written ---------------------------------------------
create function public.get_my_wishes()
returns table (
  wish_id uuid, tree_slug text, tree_title text, owner_name text, reveal_at timestamptz,
  decoration_id text, design_id text, identity_mode public.wish_identity_mode,
  message text, status public.wish_status, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select w.id, t.slug, t.title, t.owner_name, t.reveal_at, w.decoration_id, w.design_id,
         w.identity_mode, c.message, w.status, w.created_at
    from public.wish_contents c
    join public.wishes w on w.id = c.wish_id
    join public.trees  t on t.id = w.tree_id
   where c.author_id = (select auth.uid())
   order by w.created_at desc
$$;

-- ---------- Author deletes own wish before the reveal --------------------------
create function public.delete_my_wish(p_wish_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  w public.wishes%rowtype;
  v_reveal timestamptz;
begin
  select wi.* into w from public.wishes wi
    join public.wish_contents c on c.wish_id = wi.id
   where wi.id = p_wish_id and c.author_id = v_uid;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  select reveal_at into v_reveal from public.trees where id = w.tree_id;
  if now() >= v_reveal then
    raise exception using errcode = 'P0001', message = 'WISH_LOCKED';
  end if;

  if w.identity_mode = 'signed' then
    update public.fan_stats set wish_count = greatest(wish_count - 1, 0)
     where tree_id = w.tree_id and fan_id = v_uid;
    delete from public.fan_stats where tree_id = w.tree_id and fan_id = v_uid and wish_count = 0;
  end if;
  delete from public.wishes where id = w.id;   -- cascades to wish_contents, notifications, reports
end;
$$;

-- ---------- Moderation: owner hides/unhides, admin can remove -----------------
create function public.set_wish_status(p_wish_id uuid, p_status public.wish_status)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select t.owner_id into v_owner
    from public.wishes w join public.trees t on t.id = w.tree_id
   where w.id = p_wish_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;

  if public.is_admin() then
    null;  -- admins may set any status
  elsif v_owner = auth.uid() and p_status in ('visible', 'hidden') then
    if (select status from public.wishes where id = p_wish_id) = 'removed' then
      raise exception using errcode = 'P0001', message = 'FORBIDDEN';
    end if;
  else
    raise exception using errcode = 'P0001', message = 'FORBIDDEN';
  end if;

  update public.wishes set status = p_status where id = p_wish_id;
end;
$$;

-- ---------- Report a wish ------------------------------------------------------
create function public.report_wish(p_wish_id uuid, p_reason public.report_reason, p_details text default null)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.wishes where id = p_wish_id and status = 'visible') then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  insert into public.content_reports (wish_id, reporter_id, reason, details)
  values (p_wish_id, v_uid, p_reason, nullif(trim(p_details), ''))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'ALREADY_REPORTED';
end;
$$;

-- ---------- Record a tree visit (anonymous-friendly analytics) -----------------
create function public.record_visit(p_slug text, p_visitor_key text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_tree public.trees%rowtype;
  v_hash text;
begin
  if p_visitor_key is null or char_length(p_visitor_key) not between 16 and 128 then
    raise exception using errcode = 'P0001', message = 'INVALID_VISITOR_KEY';
  end if;
  select * into v_tree from public.trees where slug = p_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  if v_uid is not null and v_uid = v_tree.owner_id then
    return;  -- owners don't count as visitors
  end if;

  v_hash := encode(extensions.digest(coalesce(v_uid::text, p_visitor_key), 'sha256'), 'hex');

  insert into public.visitors as v (tree_id, visitor_hash, user_id)
  values (v_tree.id, v_hash, v_uid)
  on conflict (tree_id, visitor_hash) do update
    set visit_count  = v.visit_count + case when v.last_seen_at < now() - interval '30 minutes' then 1 else 0 end,
        last_seen_at = now(),
        user_id      = coalesce(v.user_id, excluded.user_id);
end;
$$;

-- ---------- Owner dashboard stats ---------------------------------------------
create function public.get_tree_stats(p_slug text)
returns table (unique_visitors int, total_visits int, wish_count int, hidden_count int, fan_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_tree public.trees%rowtype;
begin
  select * into v_tree from public.trees where slug = p_slug;
  if not found or v_tree.owner_id is distinct from auth.uid() then
    raise exception using errcode = 'P0001', message = 'FORBIDDEN';
  end if;
  return query select
    (select count(*)::int from public.visitors where tree_id = v_tree.id),
    (select coalesce(sum(visit_count), 0)::int from public.visitors where tree_id = v_tree.id),
    (select count(*)::int from public.wishes where tree_id = v_tree.id and status = 'visible'),
    (select count(*)::int from public.wishes where tree_id = v_tree.id and status = 'hidden'),
    (select count(*)::int from public.fan_stats where tree_id = v_tree.id and wish_count > 0);
end;
$$;

-- ---------- Execute permissions -----------------------------------------------
-- Default: nobody. Then grant exactly what each role needs.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.wishes_per_page()                         to anon, authenticated;
grant execute on function public.is_guest()                                to anon, authenticated;
grant execute on function public.is_admin()                                to authenticated;
grant execute on function public.is_wish_author(uuid)                      to authenticated;
grant execute on function public.generate_slug(int)                        to authenticated;   -- column default
grant execute on function public.default_reveal_at()                       to authenticated;   -- column default
grant execute on function public.get_public_tree(text)                     to anon, authenticated;
grant execute on function public.get_tree_wishes(text, int)                to anon, authenticated;
grant execute on function public.get_tree_trait_counts(text)               to anon, authenticated;
grant execute on function public.get_top_fans(text, int)                   to anon, authenticated;
grant execute on function public.read_wish(uuid)                           to anon, authenticated;
grant execute on function public.record_visit(text, text)                  to anon, authenticated;
grant execute on function public.create_wish(text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb) to authenticated;
grant execute on function public.get_my_wishes()                           to authenticated;
grant execute on function public.delete_my_wish(uuid)                      to authenticated;
grant execute on function public.set_wish_status(uuid, public.wish_status) to authenticated;
grant execute on function public.report_wish(uuid, public.report_reason, text) to authenticated;
grant execute on function public.get_tree_stats(text)                      to authenticated;

-- Functions created later must be granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
