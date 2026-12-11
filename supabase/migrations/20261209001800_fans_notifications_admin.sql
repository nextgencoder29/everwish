-- =============================================================================
-- Everwish 0018 · Top fans, notifications, administration
--
--  1. Roles: staff helpers (moderator / admin), account and tree suspension
--  2. Top fans: leaderboard with ties, anonymous contributors, visibility settings,
--     and a per-person "keep my name off leaderboards" choice
--  3. Notifications: preferences, read / unread, optional email (outbox),
--     the Christmas "your wishes are open" alert
--  4. Administration: overview, users, trees, wish moderation, reports, spam
--     monitoring, content removal, audit log
--
-- Every administrative function is SECURITY DEFINER and checks the caller's role
-- itself (require_staff). The app checks too, but the database is the authority.
-- =============================================================================

-- ---------- 1 · Roles and suspension ---------------------------------------------------------

alter table public.profiles
  add column suspended_at          timestamptz,
  add column suspended_reason      text check (char_length(suspended_reason) <= 300),
  add column show_on_leaderboards  boolean not null default true;

-- People choose whether their name appears on Top Fans lists.
grant update (show_on_leaderboards) on public.profiles to authenticated;

alter table public.trees
  add column suspended_at      timestamptz,
  add column suspended_reason  text check (char_length(suspended_reason) <= 300);

-- The caller's staff role, or null (suspended staff have none).
create function public.staff_role()
returns public.user_role language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p
   where p.id = (select auth.uid()) and p.suspended_at is null and p.role in ('moderator', 'admin')
$$;

create function public.is_staff()
returns boolean language sql stable security definer
set search_path = ''
as $$ select public.staff_role() is not null $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$ select public.staff_role() = 'admin' $$;

-- Raises FORBIDDEN unless the caller has at least p_min ('moderator' or 'admin').
create function public.require_staff(p_min text default 'moderator')
returns public.user_role language plpgsql stable security definer
set search_path = ''
as $$
declare v public.user_role := public.staff_role();
begin
  if v is null or (p_min = 'admin' and v <> 'admin') then
    raise exception using errcode = 'P0001', message = 'FORBIDDEN';
  end if;
  return v;
end;
$$;

-- A tree is shown to the public unless an admin suspended it (its owner and staff still see it).
create function public.tree_is_viewable(p_suspended_at timestamptz, p_owner uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$ select p_suspended_at is null or p_owner = (select auth.uid()) or public.is_staff() $$;

-- Suspended accounts can't write wishes or create trees.
create function public.block_suspended_author()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles where id = new.author_id and suspended_at is not null) then
    raise exception using errcode = 'P0001', message = 'ACCOUNT_SUSPENDED';
  end if;
  return new;
end;
$$;
create trigger block_suspended_author before insert on public.wish_contents
  for each row execute function public.block_suspended_author();

create function public.block_suspended_owner()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles where id = new.owner_id and suspended_at is not null) then
    raise exception using errcode = 'P0001', message = 'ACCOUNT_SUSPENDED';
  end if;
  return new;
end;
$$;
create trigger block_suspended_owner before insert on public.trees
  for each row execute function public.block_suspended_owner();

-- Suspended trees take no wishes, and their owner can't reopen them.
create function public.block_suspended_tree_wish()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.trees where id = new.tree_id and suspended_at is not null) then
    raise exception using errcode = 'P0001', message = 'TREE_CLOSED';
  end if;
  return new;
end;
$$;
create trigger block_suspended_tree_wish before insert on public.wishes
  for each row execute function public.block_suspended_tree_wish();

create function public.keep_suspended_tree_closed()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if new.suspended_at is not null and new.accepting_wishes and not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'TREE_SUSPENDED';
  end if;
  return new;
end;
$$;
create trigger keep_suspended_tree_closed before update on public.trees
  for each row execute function public.keep_suspended_tree_closed();

revoke execute on function public.staff_role(), public.is_staff(), public.require_staff(text),
  public.tree_is_viewable(timestamptz, uuid), public.block_suspended_author(), public.block_suspended_owner(),
  public.block_suspended_tree_wish(), public.keep_suspended_tree_closed()
  from public, anon, authenticated;
-- The app asks "what can this person do?" for its own guards.
grant execute on function public.staff_role() to authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;  -- used by RLS policies

-- ---------- Audit log and abuse events ---------------------------------------------------------

create table public.admin_actions (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles (id) on delete set null,
  actor_role   public.user_role not null,
  action       text not null check (action ~ '^[a-z_]{3,40}$'),
  target_type  text not null check (target_type in ('user', 'tree', 'wish', 'report')),
  target_id    uuid not null,
  details      jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at   timestamptz not null default now()
);
create index admin_actions_created_idx on public.admin_actions (created_at desc);
create index admin_actions_target_idx on public.admin_actions (target_type, target_id);
create index admin_actions_actor_idx on public.admin_actions (actor_id);
alter table public.admin_actions enable row level security;
create policy "admin_actions: admins read" on public.admin_actions for select to authenticated using (public.is_admin());
revoke all on public.admin_actions from anon;
revoke insert, update, delete, truncate on public.admin_actions from authenticated;

create function public.log_admin_action(p_role public.user_role, p_action text, p_type text, p_id uuid, p_details jsonb default '{}')
returns void language sql volatile security definer
set search_path = ''
as $$
  insert into public.admin_actions (actor_id, actor_role, action, target_type, target_id, details)
  values ((select auth.uid()), p_role, p_action, p_type, p_id, coalesce(p_details, '{}'::jsonb))
$$;
revoke execute on function public.log_admin_action(public.user_role, text, text, uuid, jsonb) from public, anon, authenticated;

-- Refused wish attempts (spam, rate limits, bots), written by the server. No IPs:
-- client_hash is the HMAC the wish system already uses for rate limits.
create table public.abuse_events (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('spam', 'rate_limited', 'duplicate', 'bot', 'form_expired', 'suspended')),
  tree_id      uuid references public.trees (id) on delete set null,
  user_id      uuid references public.profiles (id) on delete set null,
  client_hash  text check (client_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now()
);
create index abuse_events_created_idx on public.abuse_events (created_at desc);
create index abuse_events_kind_idx on public.abuse_events (kind, created_at desc);
create index abuse_events_tree_idx on public.abuse_events (tree_id);
create index abuse_events_user_idx on public.abuse_events (user_id);
alter table public.abuse_events enable row level security;  -- no policies: functions only
revoke all on public.abuse_events from anon, authenticated;

create function public.log_abuse_event(p_kind text, p_slug text default null, p_user_id uuid default null, p_client_hash text default null)
returns void language sql volatile security definer
set search_path = ''
as $$
  insert into public.abuse_events (kind, tree_id, user_id, client_hash)
  values (p_kind, (select id from public.trees where slug = p_slug),
          (select id from public.profiles where id = p_user_id),
          case when p_client_hash ~ '^[0-9a-f]{64}$' then p_client_hash end)
$$;
revoke execute on function public.log_abuse_event(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.log_abuse_event(text, text, uuid, text) to service_role;

-- ---------- 2 · Top fans -----------------------------------------------------------------------

create type public.leaderboard_visibility as enum ('public', 'owner', 'hidden');

alter table public.trees
  add column leaderboard_visibility     public.leaderboard_visibility not null default 'public',
  add column leaderboard_show_anonymous boolean not null default true;

/*
 * The Top Fans leaderboard of one tree.
 *   - counts VALID wishes: visible (not hidden or removed) and opened (their
 *     25 December has come), so names never appear before the reveal
 *   - named rows: signed wishes, grouped by writer, under the name they last signed with
 *   - ties share a rank (1, 2, 2, 4)
 *   - writers who chose "keep my name off leaderboards", and secret / guess-who
 *     wishes, are only counted in one "anonymous contributors" row (if the owner shows it)
 *   - suspended accounts are left out
 *   - visibility: 'public' everyone · 'owner' only the tree's owner · 'hidden' nobody
 */
create function public.get_leaderboard(p_slug text, p_limit int default 10)
returns table (rank int, display_name text, wish_count int, contributors int, is_anonymous boolean, is_me boolean)
language sql stable security definer
set search_path = ''
as $$
  with tree as (
    select t.id, t.leaderboard_show_anonymous as show_anon
      from public.trees t
     where t.slug = p_slug
       and public.tree_is_viewable(t.suspended_at, t.owner_id)
       and (t.leaderboard_visibility = 'public'
            or (t.leaderboard_visibility = 'owner' and t.owner_id = (select auth.uid())))
  ),
  valid as (
    select w.created_at, w.position, w.display_name, c.author_id,
           (w.identity_mode = 'signed' and p.show_on_leaderboards) as named
      from tree
      join public.wishes w on w.tree_id = tree.id and w.status = 'visible'
      join public.wish_contents c on c.wish_id = w.id
      join public.profiles p on p.id = c.author_id and p.suspended_at is null
     where public.wish_is_unlocked(w.created_at)
  ),
  fans as (
    select v.author_id,
           (array_agg(v.display_name order by v.created_at desc, v.position desc))[1] as name,
           count(*)::int as n,
           min(v.created_at) as first_at
      from valid v where v.named
     group by v.author_id
  ),
  ranked as (
    select (rank() over (order by f.n desc))::int as rank, f.name, f.n,
           (row_number() over (order by f.n desc, f.first_at, f.author_id))::int as ord,
           f.author_id = (select auth.uid()) as me
      from fans f
  ),
  anon as (
    select count(*)::int as n, count(distinct v.author_id)::int as people
      from valid v where not v.named
  )
  select x.rank, x.name, x.n, x.people, x.anon, x.me
    from (
      select r.rank, r.name, r.n, 1 as people, false as anon, r.me, r.ord
        from ranked r
       where r.ord <= least(greatest(coalesce(p_limit, 10), 1), 50)
      union all
      select null::int, null::text, a.n, a.people, true, false, 0
        from anon a, tree
       where tree.show_anon and a.n > 0
    ) x
   order by x.anon, x.ord
$$;
grant execute on function public.get_leaderboard(text, int) to anon, authenticated;

-- Kept for existing callers: the named rows of the leaderboard.
create or replace function public.get_top_fans(p_slug text, p_limit int default 10)
returns table (rank int, display_name text, wish_count int)
language sql stable security definer
set search_path = ''
as $$
  select l.rank, l.display_name, l.wish_count
    from public.get_leaderboard(p_slug, p_limit) l
   where not l.is_anonymous
$$;

create function public.set_tree_leaderboard(p_slug text, p_visibility public.leaderboard_visibility, p_show_anonymous boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.trees
     set leaderboard_visibility = coalesce(p_visibility, leaderboard_visibility),
         leaderboard_show_anonymous = coalesce(p_show_anonymous, leaderboard_show_anonymous)
   where id = public.owned_tree_id(p_slug);
end;
$$;
revoke execute on function public.set_tree_leaderboard(text, public.leaderboard_visibility, boolean) from public, anon;
grant execute on function public.set_tree_leaderboard(text, public.leaderboard_visibility, boolean) to authenticated;

-- Owners open / close their tree to new wishes (a suspended tree stays closed).
create function public.set_tree_accepting_wishes(p_slug text, p_accepting boolean)
returns boolean language plpgsql volatile security definer
set search_path = ''
as $$
declare v_id uuid := public.owned_tree_id(p_slug);
begin
  if p_accepting and exists (select 1 from public.trees where id = v_id and suspended_at is not null) then
    raise exception using errcode = 'P0001', message = 'TREE_SUSPENDED';
  end if;
  update public.trees set accepting_wishes = coalesce(p_accepting, accepting_wishes) where id = v_id;
  return p_accepting;
end;
$$;
revoke execute on function public.set_tree_accepting_wishes(text, boolean) from public, anon;
grant execute on function public.set_tree_accepting_wishes(text, boolean) to authenticated;

-- ---------- Public tree functions: hide suspended trees ------------------------------------------

drop function public.get_public_tree(text);
create function public.get_public_tree(p_slug text)
returns table (
  id uuid, slug text, title text, owner_name text, owner_username text, template_id text,
  next_reveal_at timestamptz, is_reveal_day boolean, closes_at timestamptz, is_open boolean,
  wish_count int, sealed_count int, opened_count int, total_pages int,
  background_id text, music_track_id text, lights_enabled boolean, music_autoplay boolean,
  config jsonb, settings jsonb, is_owner boolean, created_at timestamptz, server_now timestamptz,
  leaderboard_visibility public.leaderboard_visibility, leaderboard_show_anonymous boolean, is_suspended boolean
)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.owner_name, p.username, t.template_id,
         public.next_reveal_at(), public.is_reveal_day(), t.closes_at,
         (t.accepting_wishes and t.suspended_at is null and (t.closes_at is null or t.closes_at > now())),
         s.total, s.total - s.opened, s.opened,
         greatest(1, ceil(s.total::numeric / public.wishes_per_page())::int),
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay,
         public.tree_config(t.id), c.settings,
         coalesce(t.owner_id = (select auth.uid()), false),
         t.created_at, public.app_now(),
         t.leaderboard_visibility, t.leaderboard_show_anonymous, t.suspended_at is not null
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
    join public.profiles p on p.id = t.owner_id
    cross join lateral (
      select count(*)::int as total,
             (count(*) filter (where public.wish_is_unlocked(w.created_at)))::int as opened
        from public.wishes w where w.tree_id = t.id and w.status = 'visible'
    ) s
   where t.slug = p_slug and public.tree_is_viewable(t.suspended_at, t.owner_id)
$$;
grant execute on function public.get_public_tree(text) to anon, authenticated;

create or replace function public.resolve_public_tree(p_username text, p_slug text default null)
returns table (username text, slug text)
language sql stable security definer
set search_path = ''
as $$
  select p.username, t.slug
    from public.profiles p
    join public.trees t on t.owner_id = p.id
   where p.username = lower(trim(p_username))
     and (p_slug is null or t.slug = p_slug)
     and public.tree_is_viewable(t.suspended_at, t.owner_id)
   order by t.created_at desc, t.id
   limit 1
$$;

create or replace function public.get_tree_wishes(p_slug text, p_page int default 1)
returns table (id uuid, page int, slot int, decoration_id text, design_id text, identity_mode public.wish_identity_mode,
               display_name text, traits text[], is_public boolean, is_pinned boolean, is_mine boolean,
               is_unlocked boolean, unlock_at timestamptz, created_at timestamptz)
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
  select t.id into v_tree_id from public.trees t
   where t.slug = p_slug and public.tree_is_viewable(t.suspended_at, t.owner_id);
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

create or replace function public.get_tree_ornaments(p_slug text, p_limit int default 120)
returns table (id uuid, ord int, decoration_id text, is_public boolean, is_pinned boolean, is_mine boolean,
               is_unlocked boolean, unlock_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_tree_id uuid;
begin
  select t.id into v_tree_id from public.trees t
   where t.slug = p_slug and public.tree_is_viewable(t.suspended_at, t.owner_id);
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

-- ---------- 3 · Notifications ------------------------------------------------------------------

create type public.email_frequency as enum ('off', 'instant', 'daily');

create table public.notification_preferences (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  new_wish_in_app       boolean not null default true,
  new_wish_email        public.email_frequency not null default 'off',
  christmas_in_app      boolean not null default true,
  christmas_email       boolean not null default false,
  report_updates_in_app boolean not null default true,
  updated_at            timestamptz not null default now()
);
create trigger set_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();
alter table public.notification_preferences enable row level security;
create policy "notification_preferences: user reads own" on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.notification_preferences from anon;
revoke insert, update, delete, truncate on public.notification_preferences from authenticated;

-- Emails waiting to be sent by the server job (POST /api/jobs/notification-emails).
create table public.notification_emails (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        public.notification_type not null,
  tree_id     uuid references public.trees (id) on delete cascade,
  payload     jsonb not null default '{}'::jsonb,
  frequency   public.email_frequency not null check (frequency <> 'off'),
  status      text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts    int not null default 0,
  last_error  text check (char_length(last_error) <= 500),
  locked_at   timestamptz,
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notification_emails_pending_idx on public.notification_emails (frequency, created_at) where status in ('pending', 'sending');
create index notification_emails_user_idx on public.notification_emails (user_id);
create index notification_emails_tree_idx on public.notification_emails (tree_id);
alter table public.notification_emails enable row level security;  -- no policies: server job only
revoke all on public.notification_emails from anon, authenticated;

-- One Christmas alert per tree per year.
create unique index notifications_christmas_once on public.notifications (tree_id, (payload ->> 'year'))
  where type = 'tree_revealed';

/*
 * Every notification passes through the recipient's preferences: it may also be
 * queued as an email, and it is dropped from the in-app list if they turned that off.
 */
create function public.route_notification()
returns trigger language plpgsql security definer
set search_path = ''
as $$
declare
  p public.notification_preferences%rowtype;
  v_email public.email_frequency := 'off';
  v_in_app boolean := true;
begin
  select * into p from public.notification_preferences where user_id = new.user_id;
  if not found then
    p.new_wish_in_app := true; p.new_wish_email := 'off';
    p.christmas_in_app := true; p.christmas_email := false; p.report_updates_in_app := true;
  end if;

  case new.type
    when 'new_wish' then v_in_app := p.new_wish_in_app; v_email := p.new_wish_email;
    when 'tree_revealed' then v_in_app := p.christmas_in_app; v_email := case when p.christmas_email then 'instant' else 'off' end;
    when 'report_update' then v_in_app := p.report_updates_in_app;
    else null;
  end case;

  if v_email <> 'off' then
    insert into public.notification_emails (user_id, type, tree_id, payload, frequency)
    values (new.user_id, new.type, new.tree_id, new.payload, v_email);
  end if;
  if not v_in_app then
    return null;
  end if;
  return new;
end;
$$;
create trigger route_notification before insert on public.notifications
  for each row execute function public.route_notification();
revoke execute on function public.route_notification() from public, anon, authenticated;

create function public.get_my_notifications(p_unread_only boolean default false, p_limit int default 20, p_before timestamptz default null)
returns table (id uuid, type public.notification_type, created_at timestamptz, read_at timestamptz,
               tree_slug text, tree_title text, owner_username text, payload jsonb)
language sql stable security definer
set search_path = ''
as $$
  select n.id, n.type, n.created_at, n.read_at, t.slug, t.title, p.username, n.payload
    from public.notifications n
    left join public.trees t on t.id = n.tree_id
    left join public.profiles p on p.id = t.owner_id
   where n.user_id = (select auth.uid())
     and (not coalesce(p_unread_only, false) or n.read_at is null)
     and (p_before is null or n.created_at < p_before)
   order by n.created_at desc, n.id
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

create function public.get_unread_notification_count()
returns int language sql stable security definer
set search_path = ''
as $$ select count(*)::int from public.notifications where user_id = (select auth.uid()) and read_at is null $$;

-- Marks the given notifications (or all, when p_ids is null) read; returns how many changed.
create function public.mark_notifications_read(p_ids uuid[] default null)
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare v int;
begin
  update public.notifications set read_at = now()
   where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v = row_count;
  return v;
end;
$$;

create function public.mark_notification_unread(p_id uuid)
returns void language sql volatile security definer
set search_path = ''
as $$ update public.notifications set read_at = null where id = p_id and user_id = (select auth.uid()) $$;

create function public.delete_notification(p_id uuid)
returns void language sql volatile security definer
set search_path = ''
as $$ delete from public.notifications where id = p_id and user_id = (select auth.uid()) $$;

create function public.get_notification_preferences()
returns table (new_wish_in_app boolean, new_wish_email public.email_frequency, christmas_in_app boolean,
               christmas_email boolean, report_updates_in_app boolean, has_email boolean)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p.new_wish_in_app, true), coalesce(p.new_wish_email, 'off'), coalesce(p.christmas_in_app, true),
         coalesce(p.christmas_email, false), coalesce(p.report_updates_in_app, true),
         coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false)
    from auth.users u
    left join public.notification_preferences p on p.user_id = u.id
   where u.id = (select auth.uid())
$$;

create function public.set_notification_preferences(
  p_new_wish_in_app boolean, p_new_wish_email public.email_frequency, p_christmas_in_app boolean,
  p_christmas_email boolean, p_report_updates_in_app boolean
)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or public.is_guest()
     or exists (select 1 from auth.users u where u.id = v_uid and (u.is_anonymous or u.email is null)) then
    raise exception using errcode = 'P0001', message = 'REGISTERED_ACCOUNT_REQUIRED';
  end if;
  insert into public.notification_preferences as n
    (user_id, new_wish_in_app, new_wish_email, christmas_in_app, christmas_email, report_updates_in_app)
  values (v_uid, coalesce(p_new_wish_in_app, true), coalesce(p_new_wish_email, 'off'), coalesce(p_christmas_in_app, true),
          coalesce(p_christmas_email, false), coalesce(p_report_updates_in_app, true))
  on conflict (user_id) do update set
    new_wish_in_app = excluded.new_wish_in_app, new_wish_email = excluded.new_wish_email,
    christmas_in_app = excluded.christmas_in_app, christmas_email = excluded.christmas_email,
    report_updates_in_app = excluded.report_updates_in_app;
  -- Emails no longer wanted are not sent.
  update public.notification_emails set status = 'skipped'
   where user_id = v_uid and status = 'pending'
     and ((type = 'new_wish' and (coalesce(p_new_wish_email, 'off') = 'off' or frequency <> p_new_wish_email))
          or (type = 'tree_revealed' and not coalesce(p_christmas_email, false)));
end;
$$;

revoke execute on function public.get_my_notifications(boolean, int, timestamptz), public.get_unread_notification_count(),
  public.mark_notifications_read(uuid[]), public.mark_notification_unread(uuid), public.delete_notification(uuid),
  public.get_notification_preferences(),
  public.set_notification_preferences(boolean, public.email_frequency, boolean, boolean, boolean)
  from public, anon;
grant execute on function public.get_my_notifications(boolean, int, timestamptz), public.get_unread_notification_count(),
  public.mark_notifications_read(uuid[]), public.mark_notification_unread(uuid), public.delete_notification(uuid),
  public.get_notification_preferences(),
  public.set_notification_preferences(boolean, public.email_frequency, boolean, boolean, boolean)
  to authenticated;

-- Christmas Day: tell every owner whose wishes just opened. Idempotent; run by the server job.
create function public.queue_christmas_notifications()
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v int;
  v_day timestamptz := public.reveal_day_start(extract(year from public.app_now() at time zone 'UTC')::int);
begin
  if not public.is_reveal_day() then
    return 0;
  end if;
  insert into public.notifications (user_id, type, tree_id, payload)
  select t.owner_id, 'tree_revealed', t.id,
         jsonb_build_object('year', extract(year from v_day at time zone 'UTC')::int, 'count', count(*)::int)
    from public.trees t
    join public.wishes w on w.tree_id = t.id and w.status = 'visible'
   where t.suspended_at is null and public.wish_unlock_at(w.created_at) = v_day
   group by t.id, t.owner_id
  on conflict do nothing;
  get diagnostics v = row_count;
  return v;
end;
$$;

-- The email job: take a batch of due emails (locking them), then report how each went.
create function public.claim_notification_emails(p_frequency public.email_frequency, p_limit int default 50)
returns table (id uuid, email text, recipient_name text, type public.notification_type, tree_title text,
               tree_slug text, owner_username text, payload jsonb, created_at timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Stuck in 'sending' for 15 minutes (job crashed): try again.
  update public.notification_emails set status = 'pending' where status = 'sending' and locked_at < now() - interval '15 minutes';
  -- No address to send to (guests) or the person no longer wants it.
  update public.notification_emails e set status = 'skipped'
    from auth.users u where u.id = e.user_id and e.status = 'pending' and (u.email is null or u.is_anonymous);

  return query
    with picked as (
      select e.id from public.notification_emails e
       where e.status = 'pending' and e.frequency = p_frequency and e.attempts < 5
       order by e.created_at
       limit least(greatest(coalesce(p_limit, 50), 1), 500)
       for update skip locked
    ), locked as (
      update public.notification_emails e set status = 'sending', locked_at = now(), attempts = e.attempts + 1
        from picked where e.id = picked.id
      returning e.*
    )
    select l.id, u.email::text, pr.display_name, l.type, t.title, t.slug, op.username, l.payload, l.created_at
      from locked l
      join auth.users u on u.id = l.user_id
      join public.profiles pr on pr.id = l.user_id
      left join public.trees t on t.id = l.tree_id
      left join public.profiles op on op.id = t.owner_id
     order by l.created_at;
end;
$$;

create function public.complete_notification_emails(p_ids uuid[], p_ok boolean, p_error text default null)
returns void language sql volatile security definer
set search_path = ''
as $$
  update public.notification_emails
     set status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
         sent_at = case when p_ok then now() end,
         last_error = case when p_ok then null else left(p_error, 500) end,
         locked_at = null
   where id = any (p_ids) and status = 'sending'
$$;

revoke execute on function public.queue_christmas_notifications(), public.claim_notification_emails(public.email_frequency, int),
  public.complete_notification_emails(uuid[], boolean, text) from public, anon, authenticated;
grant execute on function public.queue_christmas_notifications(), public.claim_notification_emails(public.email_frequency, int),
  public.complete_notification_emails(uuid[], boolean, text) to service_role;

-- ---------- 4 · Administration -----------------------------------------------------------------

-- Counts for the dashboard (moderators and admins).
create function public.admin_overview()
returns table (
  users_total int, users_registered int, users_guests int, users_new_7d int, users_suspended int, staff int,
  trees_total int, trees_new_7d int, trees_suspended int, trees_closed int,
  wishes_total int, wishes_visible int, wishes_hidden int, wishes_removed int, wishes_24h int, wishes_7d int,
  reports_open int, reports_reviewing int, abuse_24h int, abuse_7d int
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_staff('moderator');
  return query select
    (select count(*)::int from public.profiles),
    (select count(*)::int from public.profiles where not is_anonymous),
    (select count(*)::int from public.profiles where is_anonymous),
    (select count(*)::int from public.profiles where created_at > now() - interval '7 days'),
    (select count(*)::int from public.profiles where suspended_at is not null),
    (select count(*)::int from public.profiles where role in ('moderator', 'admin')),
    (select count(*)::int from public.trees),
    (select count(*)::int from public.trees where created_at > now() - interval '7 days'),
    (select count(*)::int from public.trees where suspended_at is not null),
    (select count(*)::int from public.trees where not accepting_wishes),
    (select count(*)::int from public.wishes),
    (select count(*)::int from public.wishes where status = 'visible'),
    (select count(*)::int from public.wishes where status = 'hidden'),
    (select count(*)::int from public.wishes where status = 'removed'),
    (select count(*)::int from public.wish_contents where created_at > now() - interval '24 hours'),
    (select count(*)::int from public.wish_contents where created_at > now() - interval '7 days'),
    (select count(*)::int from public.content_reports where status = 'open'),
    (select count(*)::int from public.content_reports where status = 'reviewing'),
    (select count(*)::int from public.abuse_events where created_at > now() - interval '24 hours'),
    (select count(*)::int from public.abuse_events where created_at > now() - interval '7 days');
end;
$$;

-- New users / trees / wishes / refused attempts per day (UTC), oldest first.
create function public.admin_daily_activity(p_days int default 14)
returns table (day date, new_users int, new_trees int, new_wishes int, abuse_events int)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_days int := least(greatest(coalesce(p_days, 14), 1), 90);
begin
  perform public.require_staff('moderator');
  return query
    select d::date,
           (select count(*)::int from public.profiles x where (x.created_at at time zone 'UTC')::date = d::date),
           (select count(*)::int from public.trees x where (x.created_at at time zone 'UTC')::date = d::date),
           (select count(*)::int from public.wish_contents x where (x.created_at at time zone 'UTC')::date = d::date),
           (select count(*)::int from public.abuse_events x where (x.created_at at time zone 'UTC')::date = d::date)
      from generate_series((now() at time zone 'UTC')::date - (v_days - 1), (now() at time zone 'UTC')::date, interval '1 day') d
     order by 1;
end;
$$;

-- ----- Users (admins) -----

create function public.admin_list_users(
  p_search text default null, p_status text default 'all', p_page int default 1, p_per_page int default 20
)
returns table (id uuid, email text, display_name text, username text, role public.user_role, is_anonymous boolean,
               suspended_at timestamptz, suspended_reason text, created_at timestamptz, last_sign_in_at timestamptz,
               tree_count int, wish_count int, reported_count int, total_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_per int := least(greatest(coalesce(p_per_page, 20), 1), 100);
  v_q text := nullif(lower(trim(p_search)), '');
begin
  perform public.require_staff('admin');
  if p_status not in ('all', 'registered', 'guests', 'staff', 'suspended') then
    raise exception using errcode = 'P0001', message = 'INVALID_FILTER';
  end if;
  return query
    with base as (
      select p.*, u.email::text as email, u.last_sign_in_at
        from public.profiles p join auth.users u on u.id = p.id
       where (v_q is null or lower(coalesce(u.email, '')) like '%' || v_q || '%'
              or lower(coalesce(p.display_name, '')) like '%' || v_q || '%'
              or coalesce(p.username, '') like '%' || v_q || '%'
              or p.id::text = v_q)
         and case p_status
               when 'registered' then not p.is_anonymous
               when 'guests' then p.is_anonymous
               when 'staff' then p.role in ('moderator', 'admin')
               when 'suspended' then p.suspended_at is not null
               else true end
    )
    select b.id, b.email, b.display_name, b.username, b.role, b.is_anonymous, b.suspended_at, b.suspended_reason,
           b.created_at, b.last_sign_in_at,
           (select count(*)::int from public.trees t where t.owner_id = b.id),
           (select count(*)::int from public.wish_contents c where c.author_id = b.id),
           (select count(distinct r.wish_id)::int from public.content_reports r
              join public.wish_contents c on c.wish_id = r.wish_id where c.author_id = b.id),
           (count(*) over ())::int
      from base b
     order by b.created_at desc, b.id
     limit v_per offset (greatest(coalesce(p_page, 1), 1) - 1) * v_per;
end;
$$;

create function public.admin_set_user_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_old public.user_role;
begin
  perform public.require_staff('admin');
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0001', message = 'CANNOT_CHANGE_SELF';
  end if;
  select role into v_old from public.profiles where id = p_user_id and not is_anonymous for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
  perform public.log_admin_action('admin', 'set_role', 'user', p_user_id, jsonb_build_object('from', v_old, 'to', p_role));
end;
$$;

create function public.admin_set_user_suspended(p_user_id uuid, p_suspended boolean, p_reason text default null)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_role public.user_role;
begin
  perform public.require_staff('admin');
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0001', message = 'CANNOT_CHANGE_SELF';
  end if;
  select role into v_role from public.profiles where id = p_user_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  if p_suspended and v_role = 'admin' then
    raise exception using errcode = 'P0001', message = 'CANNOT_SUSPEND_ADMIN';
  end if;
  update public.profiles
     set suspended_at = case when p_suspended then coalesce(suspended_at, now()) end,
         suspended_reason = case when p_suspended then nullif(left(trim(p_reason), 300), '') end
   where id = p_user_id;
  perform public.log_admin_action('admin', case when p_suspended then 'suspend_user' else 'restore_user' end, 'user', p_user_id,
                                  jsonb_build_object('reason', nullif(trim(p_reason), '')));
end;
$$;

-- Content removal: every wish a person wrote, removed in one go (e.g. a spammer).
create function public.admin_remove_user_wishes(p_user_id uuid, p_reason text default null)
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare v int;
begin
  perform public.require_staff('admin');
  update public.wishes w set status = 'removed'
    from public.wish_contents c
   where c.wish_id = w.id and c.author_id = p_user_id and w.status <> 'removed';
  get diagnostics v = row_count;
  update public.content_reports r set status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now()
    from public.wish_contents c
   where c.wish_id = r.wish_id and c.author_id = p_user_id and r.status in ('open', 'reviewing');
  perform public.log_admin_action('admin', 'remove_user_wishes', 'user', p_user_id,
                                  jsonb_build_object('count', v, 'reason', nullif(trim(p_reason), '')));
  return v;
end;
$$;

-- Checks and logs an account deletion; the app then deletes the auth user (service role).
create function public.admin_prepare_user_deletion(p_user_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_role public.user_role;
begin
  perform public.require_staff('admin');
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0001', message = 'CANNOT_CHANGE_SELF';
  end if;
  select role into v_role from public.profiles where id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  if v_role = 'admin' then
    raise exception using errcode = 'P0001', message = 'CANNOT_DELETE_ADMIN';
  end if;
  perform public.log_admin_action('admin', 'delete_user', 'user', p_user_id, '{}');
end;
$$;

-- ----- Trees (admins) -----

create function public.admin_list_trees(
  p_search text default null, p_status text default 'all', p_page int default 1, p_per_page int default 20
)
returns table (id uuid, slug text, title text, owner_name text, owner_id uuid, owner_username text, owner_email text,
               wishes int, open_reports int, accepting_wishes boolean, suspended_at timestamptz, suspended_reason text,
               leaderboard_visibility public.leaderboard_visibility, created_at timestamptz, total_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_per int := least(greatest(coalesce(p_per_page, 20), 1), 100);
  v_q text := nullif(lower(trim(p_search)), '');
begin
  perform public.require_staff('admin');
  if p_status not in ('all', 'open', 'closed', 'suspended', 'reported') then
    raise exception using errcode = 'P0001', message = 'INVALID_FILTER';
  end if;
  return query
    with base as (
      select t.*, p.username, u.email::text as email,
             (select count(*)::int from public.wishes w where w.tree_id = t.id and w.status = 'visible') as n,
             (select count(*)::int from public.content_reports r join public.wishes w on w.id = r.wish_id
               where w.tree_id = t.id and r.status in ('open', 'reviewing')) as reports
        from public.trees t
        join public.profiles p on p.id = t.owner_id
        join auth.users u on u.id = t.owner_id
       where (v_q is null or lower(t.title) like '%' || v_q || '%' or lower(t.slug) = v_q
              or coalesce(p.username, '') like '%' || v_q || '%' or lower(coalesce(u.email, '')) like '%' || v_q || '%')
    )
    select b.id, b.slug, b.title, b.owner_name, b.owner_id, b.username, b.email, b.n, b.reports, b.accepting_wishes,
           b.suspended_at, b.suspended_reason, b.leaderboard_visibility, b.created_at, (count(*) over ())::int
      from base b
     where case p_status
             when 'open' then b.accepting_wishes and b.suspended_at is null
             when 'closed' then not b.accepting_wishes
             when 'suspended' then b.suspended_at is not null
             when 'reported' then b.reports > 0
             else true end
     order by b.created_at desc, b.id
     limit v_per offset (greatest(coalesce(p_page, 1), 1) - 1) * v_per;
end;
$$;

create function public.admin_set_tree_suspended(p_tree_id uuid, p_suspended boolean, p_reason text default null)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_owner uuid;
begin
  perform public.require_staff('admin');
  select owner_id into v_owner from public.trees where id = p_tree_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  update public.trees
     set suspended_at = case when p_suspended then coalesce(suspended_at, now()) end,
         suspended_reason = case when p_suspended then nullif(left(trim(p_reason), 300), '') end,
         accepting_wishes = case when p_suspended then false else accepting_wishes end
   where id = p_tree_id;
  insert into public.notifications (user_id, type, tree_id, payload)
  values (v_owner, 'system', p_tree_id,
          jsonb_build_object('kind', case when p_suspended then 'tree_suspended' else 'tree_restored' end,
                             'reason', nullif(trim(p_reason), '')));
  perform public.log_admin_action('admin', case when p_suspended then 'suspend_tree' else 'restore_tree' end, 'tree', p_tree_id,
                                  jsonb_build_object('reason', nullif(trim(p_reason), '')));
end;
$$;

create function public.admin_set_tree_accepting(p_tree_id uuid, p_accepting boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.require_staff('admin');
  update public.trees set accepting_wishes = p_accepting where id = p_tree_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  perform public.log_admin_action('admin', case when p_accepting then 'open_tree' else 'close_tree' end, 'tree', p_tree_id, '{}');
end;
$$;

create function public.admin_delete_tree(p_tree_id uuid, p_reason text default null)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v public.trees%rowtype;
begin
  perform public.require_staff('admin');
  delete from public.trees where id = p_tree_id returning * into v;
  if v.id is null then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  insert into public.notifications (user_id, type, payload)
  values (v.owner_id, 'system', jsonb_build_object('kind', 'tree_deleted', 'title', v.title, 'reason', nullif(trim(p_reason), '')));
  perform public.log_admin_action('admin', 'delete_tree', 'tree', p_tree_id,
                                  jsonb_build_object('title', v.title, 'slug', v.slug, 'reason', nullif(trim(p_reason), '')));
end;
$$;

-- ----- Wishes (moderators) -----
-- Staff read a message only when someone reported it: everything else stays as
-- private as the Christmas reveal promises.
create function public.admin_list_wishes(
  p_filter text default 'reported', p_search text default null, p_page int default 1, p_per_page int default 20
)
returns table (id uuid, tree_id uuid, tree_slug text, tree_title text, owner_username text, decoration_id text,
               identity_mode public.wish_identity_mode, display_name text, status public.wish_status,
               created_at timestamptz, is_unlocked boolean, reports int, open_reports int,
               message text, author_id uuid, total_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_role public.user_role := public.require_staff('moderator');
  v_per int := least(greatest(coalesce(p_per_page, 20), 1), 100);
  v_q text := nullif(lower(trim(p_search)), '');
begin
  if p_filter not in ('all', 'reported', 'visible', 'hidden', 'removed') then
    raise exception using errcode = 'P0001', message = 'INVALID_FILTER';
  end if;
  return query
    with base as (
      select w.*, t.slug, t.title, p.username,
             (select count(*)::int from public.content_reports r where r.wish_id = w.id) as n_reports,
             (select count(*)::int from public.content_reports r where r.wish_id = w.id and r.status in ('open', 'reviewing')) as n_open
        from public.wishes w
        join public.trees t on t.id = w.tree_id
        join public.profiles p on p.id = t.owner_id
       where (v_q is null or lower(t.title) like '%' || v_q || '%' or lower(t.slug) = v_q
              or coalesce(p.username, '') like '%' || v_q || '%' or lower(coalesce(w.display_name, '')) like '%' || v_q || '%'
              or w.id::text = v_q)
    )
    -- Names stay sealed until Christmas Day for staff too, unless the wish was reported.
    select b.id, b.tree_id, b.slug, b.title, b.username, b.decoration_id, b.identity_mode,
           case when b.n_reports > 0 or public.wish_is_unlocked(b.created_at) then b.display_name end, b.status,
           b.created_at, public.wish_is_unlocked(b.created_at), b.n_reports, b.n_open,
           case when b.n_reports > 0 then c.message end,
           case when b.n_reports > 0 and v_role = 'admin' then c.author_id end,
           (count(*) over ())::int
      from base b
      join public.wish_contents c on c.wish_id = b.id
     where case p_filter
             when 'reported' then b.n_reports > 0
             when 'visible' then b.status = 'visible'
             when 'hidden' then b.status = 'hidden'
             when 'removed' then b.status = 'removed'
             else true end
     order by (p_filter = 'reported' and b.n_open > 0) desc, b.created_at desc, b.id
     limit v_per offset (greatest(coalesce(p_page, 1), 1) - 1) * v_per;
end;
$$;

create function public.admin_set_wish_status(p_wish_id uuid, p_status public.wish_status, p_reason text default null)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.require_staff('moderator');
  v_old public.wish_status;
begin
  select status into v_old from public.wishes where id = p_wish_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'WISH_NOT_FOUND';
  end if;
  update public.wishes set status = p_status where id = p_wish_id;
  if p_status in ('hidden', 'removed') then
    perform public.close_reports(p_wish_id, 'actioned', p_status::text);
  end if;
  perform public.log_admin_action(v_role, 'set_wish_status', 'wish', p_wish_id,
                                  jsonb_build_object('from', v_old, 'to', p_status, 'reason', nullif(trim(p_reason), '')));
end;
$$;

-- ----- Reports (moderators) -----

-- Closes the open reports of a wish and tells each reporter how it ended.
create function public.close_reports(p_wish_id uuid, p_status public.report_status, p_outcome text)
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare v int;
begin
  with closed as (
    update public.content_reports set status = p_status, reviewed_by = auth.uid(), reviewed_at = now()
     where wish_id = p_wish_id and status in ('open', 'reviewing')
    returning id, reporter_id
  ), told as (
    insert into public.notifications (user_id, type, wish_id, payload)
    select c.reporter_id, 'report_update', p_wish_id,
           jsonb_build_object('report_id', c.id, 'status', p_status, 'outcome', p_outcome)
      from closed c
    returning 1
  )
  select count(*) into v from told;
  return v;
end;
$$;
revoke execute on function public.close_reports(uuid, public.report_status, text) from public, anon, authenticated;

create function public.admin_list_reports(p_status text default 'open', p_page int default 1, p_per_page int default 20)
returns table (id uuid, wish_id uuid, reason public.report_reason, details text, status public.report_status,
               created_at timestamptz, reviewed_at timestamptz, reviewer_name text, reporter_name text,
               wish_status public.wish_status, wish_message text, wish_identity public.wish_identity_mode,
               wish_display_name text, wish_created_at timestamptz, tree_slug text, tree_title text,
               owner_username text, reports_on_wish int, total_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_per int := least(greatest(coalesce(p_per_page, 20), 1), 100);
begin
  perform public.require_staff('moderator');
  if p_status not in ('open', 'reviewing', 'actioned', 'dismissed', 'all', 'active') then
    raise exception using errcode = 'P0001', message = 'INVALID_FILTER';
  end if;
  return query
    select r.id, r.wish_id, r.reason, r.details, r.status, r.created_at, r.reviewed_at,
           rv.display_name, rp.display_name, w.status, c.message, w.identity_mode, w.display_name, w.created_at,
           t.slug, t.title, op.username,
           (select count(*)::int from public.content_reports r2 where r2.wish_id = r.wish_id),
           (count(*) over ())::int
      from public.content_reports r
      join public.wishes w on w.id = r.wish_id
      join public.wish_contents c on c.wish_id = w.id
      join public.trees t on t.id = w.tree_id
      join public.profiles op on op.id = t.owner_id
      left join public.profiles rv on rv.id = r.reviewed_by
      left join public.profiles rp on rp.id = r.reporter_id
     where case p_status when 'all' then true when 'active' then r.status in ('open', 'reviewing')
                         else r.status::text = p_status end
     order by (r.status = 'open') desc, r.created_at, r.id
     limit v_per offset (greatest(coalesce(p_page, 1), 1) - 1) * v_per;
end;
$$;

-- p_action: 'reviewing' (take it), 'dismiss' (nothing wrong), 'hide' or 'remove' (the wish).
create function public.admin_resolve_report(p_report_id uuid, p_action text, p_note text default null)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.require_staff('moderator');
  v_wish uuid;
  v_status public.report_status;
begin
  select wish_id, status into v_wish, v_status from public.content_reports where id = p_report_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'REPORT_NOT_FOUND';
  end if;
  if p_action = 'reviewing' then
    update public.content_reports set status = 'reviewing', reviewed_by = auth.uid(), reviewed_at = now()
     where id = p_report_id and status = 'open';
  elsif p_action = 'dismiss' then
    if v_status not in ('open', 'reviewing') then
      raise exception using errcode = 'P0001', message = 'REPORT_CLOSED';
    end if;
    perform public.close_reports(v_wish, 'dismissed', 'no_action');
  elsif p_action in ('hide', 'remove') then
    update public.wishes set status = case when p_action = 'hide' then 'hidden' else 'removed' end::public.wish_status
     where id = v_wish;
    perform public.close_reports(v_wish, 'actioned', case when p_action = 'hide' then 'hidden' else 'removed' end);
  else
    raise exception using errcode = 'P0001', message = 'INVALID_ACTION';
  end if;
  perform public.log_admin_action(v_role, 'resolve_report', 'report', p_report_id,
                                  jsonb_build_object('action', p_action, 'wish_id', v_wish, 'note', nullif(trim(p_note), '')));
end;
$$;

-- ----- Spam monitoring (moderators) -----

create function public.admin_abuse_by_kind(p_days int default 7)
returns table (kind text, events int, last_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_staff('moderator');
  return query
    select e.kind, count(*)::int, max(e.created_at)
      from public.abuse_events e
     where e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     group by e.kind order by 2 desc;
end;
$$;

-- Sources of refused attempts: a short prefix of the client hash (never an address), with counts.
create function public.admin_abuse_sources(p_days int default 7, p_limit int default 10)
returns table (source text, events int, kinds text[], trees int, last_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_staff('moderator');
  return query
    select left(e.client_hash, 10), count(*)::int, array_agg(distinct e.kind order by e.kind),
           count(distinct e.tree_id)::int, max(e.created_at)
      from public.abuse_events e
     where e.client_hash is not null
       and e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     group by left(e.client_hash, 10)
     order by 2 desc, 5 desc
     limit least(greatest(coalesce(p_limit, 10), 1), 50);
end;
$$;

-- Trees receiving the most refused attempts.
create function public.admin_abuse_targets(p_days int default 7, p_limit int default 10)
returns table (tree_id uuid, tree_slug text, tree_title text, owner_username text, events int, last_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_staff('moderator');
  return query
    select t.id, t.slug, t.title, p.username, count(*)::int, max(e.created_at)
      from public.abuse_events e
      join public.trees t on t.id = e.tree_id
      join public.profiles p on p.id = t.owner_id
     where e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     group by t.id, t.slug, t.title, p.username
     order by 5 desc, 6 desc
     limit least(greatest(coalesce(p_limit, 10), 1), 50);
end;
$$;

-- Accepted wishes that look like spam: one writer posting a lot, or the same text on many trees.
-- The repeated text is shown (it went to several people, so it isn't a private message);
-- single wishes stay sealed.
create function public.admin_spam_signals(p_days int default 7)
returns table (signal text, author_id uuid, author_name text, sample text, wishes int, trees int, last_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.require_staff('moderator');
  v_since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90));
begin
  return query
    (select 'burst'::text, case when v_role = 'admin' then c.author_id end, max(p.display_name), null::text,
            count(*)::int, count(distinct w.tree_id)::int, max(c.created_at)
       from public.wish_contents c
       join public.wishes w on w.id = c.wish_id and w.status <> 'removed'
       join public.profiles p on p.id = c.author_id
      where c.created_at > v_since
      group by c.author_id
     having count(*) >= 20 or count(distinct w.tree_id) >= 10
      order by 5 desc limit 20)
    union all
    (select 'repeated_text'::text, null::uuid, null::text, left(min(c.message), 160),
            count(*)::int, count(distinct w.tree_id)::int, max(c.created_at)
       from public.wish_contents c
       join public.wishes w on w.id = c.wish_id and w.status <> 'removed'
      where c.created_at > v_since
      group by public.normalize_wish_text(c.message)
     having count(distinct w.tree_id) >= 3
      order by 6 desc limit 20);
end;
$$;

-- Content removal for a repeated-text signal: removes every copy written in the period.
create function public.admin_remove_repeated_text(p_sample text, p_days int default 7)
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.require_staff('moderator');
  v int;
begin
  update public.wishes w set status = 'removed'
    from public.wish_contents c
   where c.wish_id = w.id and w.status <> 'removed'
     and c.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     and public.normalize_wish_text(c.message) = public.normalize_wish_text(p_sample);
  get diagnostics v = row_count;
  if v > 0 then
    perform public.log_admin_action(v_role, 'remove_repeated_text', 'wish', gen_random_uuid(),
                                    jsonb_build_object('sample', left(p_sample, 160), 'count', v));
  end if;
  return v;
end;
$$;

create function public.admin_recent_actions(p_limit int default 30)
returns table (id uuid, actor_name text, actor_role public.user_role, action text, target_type text, target_id uuid,
               details jsonb, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_staff('moderator');
  return query
    select a.id, p.display_name, a.actor_role, a.action, a.target_type, a.target_id, a.details, a.created_at
      from public.admin_actions a left join public.profiles p on p.id = a.actor_id
     where public.is_admin() or a.actor_id = auth.uid()
     order by a.created_at desc
     limit least(greatest(coalesce(p_limit, 30), 1), 200);
end;
$$;

-- Staff functions: callable by signed-in users (each checks the role itself), never by anon.
do $$
declare f text;
begin
  foreach f in array array[
    'admin_overview()', 'admin_daily_activity(int)',
    'admin_list_users(text, text, int, int)', 'admin_set_user_role(uuid, public.user_role)',
    'admin_set_user_suspended(uuid, boolean, text)', 'admin_remove_user_wishes(uuid, text)',
    'admin_prepare_user_deletion(uuid)',
    'admin_list_trees(text, text, int, int)', 'admin_set_tree_suspended(uuid, boolean, text)',
    'admin_set_tree_accepting(uuid, boolean)', 'admin_delete_tree(uuid, text)',
    'admin_list_wishes(text, text, int, int)', 'admin_set_wish_status(uuid, public.wish_status, text)',
    'admin_list_reports(text, int, int)', 'admin_resolve_report(uuid, text, text)',
    'admin_abuse_by_kind(int)', 'admin_abuse_sources(int, int)', 'admin_abuse_targets(int, int)',
    'admin_spam_signals(int)', 'admin_remove_repeated_text(text, int)', 'admin_recent_actions(int)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- The old moderation entry point now uses the staff roles too (owners keep hide / show).
create or replace function public.set_wish_status(p_wish_id uuid, p_status public.wish_status)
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

  if public.is_staff() then
    perform public.admin_set_wish_status(p_wish_id, p_status, null);
    return;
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

-- Reporting: one report per person per wish; reports can't be about your own wish.
create or replace function public.report_wish(p_wish_id uuid, p_reason public.report_reason, p_details text default null)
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
  if public.is_wish_author(p_wish_id) then
    raise exception using errcode = 'P0001', message = 'OWN_WISH';
  end if;
  if char_length(trim(coalesce(p_details, ''))) > 500 then
    raise exception using errcode = 'P0001', message = 'INVALID_DETAILS';
  end if;
  insert into public.content_reports (wish_id, reporter_id, reason, details)
  values (p_wish_id, v_uid, p_reason, nullif(trim(p_details), ''))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'ALREADY_REPORTED';
end;
$$;
revoke execute on function public.report_wish(uuid, public.report_reason, text) from public, anon;
grant execute on function public.report_wish(uuid, public.report_reason, text) to authenticated;
