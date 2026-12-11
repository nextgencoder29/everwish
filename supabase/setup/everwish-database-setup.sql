-- Everwish: complete database setup for a NEW, EMPTY Supabase project.
--
-- How to use (no terminal needed):
--   Supabase dashboard -> SQL Editor -> New query -> paste this whole file -> Run.
--
-- Generated from supabase/migrations/ by scripts/build-setup-sql.py; do not edit by hand.
-- It runs in one transaction: if anything fails, nothing is changed.
-- It also records each migration as applied, so `supabase db push` later
-- only runs migrations added after this file.
-- Run it once. On a project that already has the tables it stops with an error.

begin;

-- ====================================================================
-- 20261209000100_foundation.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0001 · Foundation: extensions, enums, shared helpers
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Enums ---------------------------------------------------------------
create type public.user_role            as enum ('user', 'admin');
create type public.wish_identity_mode   as enum ('signed', 'secret', 'guess');
create type public.wish_status          as enum ('visible', 'hidden', 'removed');
create type public.notification_type    as enum ('new_wish', 'tree_revealed', 'report_update', 'system');
create type public.report_reason        as enum ('spam', 'harassment', 'hate', 'sexual', 'self_harm', 'personal_info', 'other');
create type public.report_status        as enum ('open', 'reviewing', 'actioned', 'dismissed');

-- ---------- Shared settings -----------------------------------------------------
-- Ornament slots per tree page. Single source of truth for pagination in SQL.
create function public.wishes_per_page()
returns int language sql immutable parallel safe
set search_path = ''
as $$ select 12 $$;

-- ---------- updated_at trigger --------------------------------------------------
create function public.set_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- Share-link slug -----------------------------------------------------
-- 8 chars from a 56-char alphabet without look-alikes (0 O o 1 l I) ≈ 1.0e14 combos.
create function public.generate_slug(len int default 8)
returns text language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea := extensions.gen_random_bytes(len);
  result text := '';
begin
  for i in 0 .. len - 1 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return result;
end;
$$;

-- Default reveal moment: Dec 25 (UTC) of this year, or next year if already past.
create function public.default_reveal_at()
returns timestamptz language sql stable
set search_path = ''
as $$
  select case
    when now() < make_timestamptz(extract(year from now())::int, 12, 25, 0, 0, 0, 'UTC')
      then make_timestamptz(extract(year from now())::int, 12, 25, 0, 0, 0, 'UTC')
    else make_timestamptz(extract(year from now())::int + 1, 12, 25, 0, 0, 0, 'UTC')
  end
$$;

-- True when the current JWT belongs to a Supabase anonymous (guest) user.
create function public.is_guest()
returns boolean language sql stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

-- ====================================================================
-- 20261209000200_catalog.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0002 · Catalog (reference data for the owner's illustrated assets)
-- tree_templates · backgrounds · decorations · wish_designs · music_tracks
-- IDs are stable kebab-case keys; display names can change without breaking data.
-- =============================================================================

create table public.tree_templates (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (char_length(name) between 1 and 60),
  category    text not null check (category in ('classic', 'themed')),
  image_path  text not null check (image_path like '/assets/%'),
  is_premium  boolean not null default false,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.backgrounds (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (char_length(name) between 1 and 60),
  image_path  text not null check (image_path like '/assets/%'),
  -- focal point (0..1) used when cropping the 16:9 scene for portrait phones
  focal_x     numeric(4,3) not null default 0.5 check (focal_x between 0 and 1),
  focal_y     numeric(4,3) not null default 0.5 check (focal_y between 0 and 1),
  is_premium  boolean not null default false,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.decorations (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (char_length(name) between 1 and 60),
  category    text not null check (category in ('bauble', 'snowflake', 'star', 'heart', 'bell', 'nature', 'gift', 'treat', 'other')),
  image_path  text not null check (image_path like '/assets/%'),
  is_premium  boolean not null default false,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.wish_designs (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null check (char_length(name) between 1 and 60),
  image_path  text not null check (image_path like '/assets/%'),
  placeholder text not null default 'Write something warm…' check (char_length(placeholder) <= 80),
  is_premium  boolean not null default false,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.music_tracks (
  id            text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null check (char_length(title) between 1 and 80),
  mp3_path      text not null check (mp3_path like '/audio/%.mp3'),
  ogg_path      text check (ogg_path like '/audio/%.ogg'),
  duration_sec  int check (duration_sec > 0),
  is_premium    boolean not null default false,
  is_active     boolean not null default true,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- updated_at triggers + RLS (public read of active items; writes only via service role / migrations)
do $$
declare t text;
begin
  foreach t in array array['tree_templates','backgrounds','decorations','wish_designs','music_tracks'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "catalog: anyone reads active items" on public.%I for select to anon, authenticated using (is_active)', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('create index %I on public.%I (sort_order) where is_active', t || '_active_sort_idx', t);
  end loop;
end $$;

-- ====================================================================
-- 20261209000300_users.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0003 · Users (public.profiles, 1:1 with auth.users)
-- Supabase Auth owns credentials in auth.users; app data lives here.
-- =============================================================================

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (char_length(display_name) between 1 and 50),
  avatar_url    text check (avatar_url ~ '^https://'),
  role          public.user_role not null default 'user',
  is_anonymous  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "profiles: users read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy "profiles: users update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Users may change only their display name / avatar (never role or is_anonymous).
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

-- Admin check used by moderation policies.
create function public.is_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  )
$$;

-- ---------- Keep profiles in sync with auth.users -------------------------------
create function public.handle_new_auth_user()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url, is_anonymous)
  values (
    new.id,
    nullif(left(trim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name', '')), 50), ''),
    case when new.raw_user_meta_data ->> 'avatar_url' ~ '^https://'
         then new.raw_user_meta_data ->> 'avatar_url' end,
    coalesce(new.is_anonymous, false)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- A guest who links Google / email becomes a permanent user with the same id.
create function public.handle_auth_user_updated()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles p
     set is_anonymous = coalesce(new.is_anonymous, false),
         display_name = coalesce(p.display_name, nullif(left(trim(coalesce(
                          new.raw_user_meta_data ->> 'display_name',
                          new.raw_user_meta_data ->> 'full_name',
                          new.raw_user_meta_data ->> 'name', '')), 50), ''))
   where p.id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of is_anonymous, raw_user_meta_data on auth.users
  for each row execute function public.handle_auth_user_updated();

-- Visitors without a session read these only through functions, never directly.
revoke all on public.profiles from anon;

-- ====================================================================
-- 20261209000400_trees.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0004 · Trees and tree customizations
-- Trees are private-by-link: there is NO public SELECT policy, so the table
-- cannot be enumerated. Visitors read a tree only through get_public_tree(slug).
-- =============================================================================

create table public.trees (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique default public.generate_slug()
                      check (slug ~ '^[2-9a-zA-Z]{6,16}$'),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  template_id       text not null references public.tree_templates (id) on update cascade,
  title             text not null check (char_length(trim(title)) between 1 and 40),
  owner_name        text not null check (char_length(trim(owner_name)) between 1 and 30),
  reveal_at         timestamptz not null default public.default_reveal_at(),
  closes_at         timestamptz,
  accepting_wishes  boolean not null default true,
  wish_count        int not null default 0 check (wish_count >= 0),  -- slots allocated (also drives pagination)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint trees_closes_after_creation check (closes_at is null or closes_at > created_at)
);

create index trees_owner_id_idx    on public.trees (owner_id, created_at desc);
create index trees_template_id_idx on public.trees (template_id);

create trigger set_updated_at before update on public.trees
  for each row execute function public.set_updated_at();

create table public.tree_customizations (
  tree_id         uuid primary key references public.trees (id) on delete cascade,
  background_id   text not null default 'snowy-cabin-night' references public.backgrounds (id) on update cascade,
  music_track_id  text default 'everwish-theme' references public.music_tracks (id) on update cascade on delete set null,
  lights_enabled  boolean not null default true,
  music_autoplay  boolean not null default true,
  -- forward-compatible bag for design options not yet modelled (toppers, effects …)
  settings        jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index tree_customizations_background_idx on public.tree_customizations (background_id);
create index tree_customizations_music_idx      on public.tree_customizations (music_track_id);

create trigger set_updated_at before update on public.tree_customizations
  for each row execute function public.set_updated_at();

-- Every tree gets its customization row automatically.
create function public.handle_new_tree()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.tree_customizations (tree_id) values (new.id);
  return new;
end;
$$;

create trigger on_tree_created after insert on public.trees
  for each row execute function public.handle_new_tree();

-- ---------- RLS ---------------------------------------------------------------
alter table public.trees               enable row level security;
alter table public.tree_customizations enable row level security;

-- Owners (registered accounts only; guests cannot own trees).
create policy "trees: owner reads own" on public.trees
  for select to authenticated using (owner_id = (select auth.uid()));

create policy "trees: registered users create own" on public.trees
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_guest());

create policy "trees: owner updates own" on public.trees
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "trees: owner deletes own" on public.trees
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "customizations: owner reads" on public.tree_customizations
  for select to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

create policy "customizations: owner updates" on public.tree_customizations
  for update to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

-- Column-level write permissions: system columns (slug, owner, counters) are immutable to clients.
revoke insert, update, delete, truncate on public.trees from anon, authenticated;
grant insert (owner_id, template_id, title, owner_name, reveal_at, closes_at) on public.trees to authenticated;
grant update (template_id, title, owner_name, reveal_at, closes_at, accepting_wishes) on public.trees to authenticated;
grant delete on public.trees to authenticated;

revoke insert, update, delete, truncate on public.tree_customizations from anon, authenticated;
grant update (background_id, music_track_id, lights_enabled, music_autoplay, settings) on public.tree_customizations to authenticated;

-- Visitors without a session read these only through functions, never directly.
revoke all on public.trees from anon;
revoke all on public.tree_customizations from anon;

-- ====================================================================
-- 20261209000500_wishes.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0005 · Wishes, sealed wish contents, fan statistics, notifications
--
-- Privacy model
--   wishes         public metadata only (ornament, card design, display name, slot)
--   wish_contents  message + author. RLS enabled with NO policies → unreadable
--                  except through SECURITY DEFINER functions (read_wish, …) that
--                  apply the reveal rules. author_id never leaves the database
--                  for secret/guess wishes, not even to the tree owner.
-- =============================================================================

create table public.wishes (
  id              uuid primary key default gen_random_uuid(),
  tree_id         uuid not null references public.trees (id) on delete cascade,
  position        int  not null check (position >= 0),
  decoration_id   text not null references public.decorations (id) on update cascade,
  design_id       text not null references public.wish_designs (id) on update cascade,
  identity_mode   public.wish_identity_mode not null default 'signed',
  display_name    text check (char_length(trim(display_name)) between 1 and 40),
  traits          text[] not null default '{}'
                    check (cardinality(traits) <= 3
                           and array_to_string(traits, ',') ~ '^([a-z][a-z-]{0,23}(,[a-z][a-z-]{0,23})*)?$'),
  is_public       boolean not null default false,
  status          public.wish_status not null default 'visible',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint wishes_tree_position_key unique (tree_id, position),
  -- a signed wish must show a name; secret / guess wishes must never carry one
  constraint wishes_display_name_matches_mode check (
    (identity_mode = 'signed' and display_name is not null)
    or (identity_mode <> 'signed' and display_name is null))
);

create index wishes_tree_status_position_idx on public.wishes (tree_id, status, position);
create index wishes_decoration_idx on public.wishes (decoration_id);
create index wishes_design_idx     on public.wishes (design_id);
create index wishes_traits_idx     on public.wishes using gin (traits);

create trigger set_updated_at before update on public.wishes
  for each row execute function public.set_updated_at();

create table public.wish_contents (
  wish_id     uuid primary key references public.wishes (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  message     text not null check (char_length(trim(message)) between 1 and 1000),
  signature   text check (char_length(trim(signature)) between 1 and 40),
  -- "let them guess": up to 3 short hints the owner can unlock
  hints       jsonb not null default '[]'::jsonb
                check (jsonb_typeof(hints) = 'array' and jsonb_array_length(hints) <= 3),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index wish_contents_author_created_idx on public.wish_contents (author_id, created_at desc);

create trigger set_updated_at before update on public.wish_contents
  for each row execute function public.set_updated_at();

-- ---------- Fan statistics ("Top fans") ----------------------------------------
-- Counts SIGNED wishes per writer per tree. Secret/guess wishes are never counted
-- here, so this table can't be used to de-anonymise anyone.
create table public.fan_stats (
  tree_id        uuid not null references public.trees (id) on delete cascade,
  fan_id         uuid not null references public.profiles (id) on delete cascade,
  display_name   text not null check (char_length(trim(display_name)) between 1 and 40),
  wish_count     int  not null default 0 check (wish_count >= 0),
  first_wish_at  timestamptz not null default now(),
  last_wish_at   timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (tree_id, fan_id)
);

create index fan_stats_leaderboard_idx on public.fan_stats (tree_id, wish_count desc, last_wish_at);
create index fan_stats_fan_idx on public.fan_stats (fan_id);

create trigger set_updated_at before update on public.fan_stats
  for each row execute function public.set_updated_at();

-- ---------- Notifications ------------------------------------------------------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        public.notification_type not null,
  tree_id     uuid references public.trees (id) on delete cascade,
  wish_id     uuid references public.wishes (id) on delete cascade,
  payload     jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_user_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_tree_idx on public.notifications (tree_id);
create index notifications_wish_idx on public.notifications (wish_id);

-- ---------- RLS ---------------------------------------------------------------
alter table public.wishes        enable row level security;
alter table public.wish_contents enable row level security;   -- intentionally no policies
alter table public.fan_stats     enable row level security;
alter table public.notifications enable row level security;

-- Wishes metadata: the tree owner sees all on their tree; writers see their own.
-- Visitors use get_tree_wishes(slug, page) instead (tree is private-by-link).
-- wish_contents is unreadable to clients, so authorship is checked by a definer helper.
create function public.is_wish_author(p_wish_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.wish_contents c
                 where c.wish_id = p_wish_id and c.author_id = (select auth.uid()))
$$;

create policy "wishes: tree owner or author reads" on public.wishes
  for select to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid()))
         or public.is_wish_author(id));

create policy "fan_stats: tree owner or fan reads" on public.fan_stats
  for select to authenticated
  using (fan_id = (select auth.uid())
         or exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

create policy "notifications: user reads own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

create policy "notifications: user marks own read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "notifications: user deletes own" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- All wish writes go through functions (create_wish, set_wish_status, delete_my_wish).
revoke insert, update, delete, truncate on public.wishes        from anon, authenticated;
revoke all                              on public.wish_contents from anon, authenticated;
revoke insert, update, delete, truncate on public.fan_stats     from anon, authenticated;
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
grant delete           on public.notifications to authenticated;

-- Visitors without a session read these only through functions, never directly.
revoke all on public.wishes from anon;
revoke all on public.fan_stats from anon;
revoke all on public.notifications from anon;

-- ====================================================================
-- 20261209000600_visitors_reports.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0006 · Visitors (tree visit analytics) and content reports
-- =============================================================================

-- One row per distinct visitor per tree. visitor_hash = sha256 of a random
-- browser id (or user id) — no IPs, no user agents, no raw identifiers.
create table public.visitors (
  id             uuid primary key default gen_random_uuid(),
  tree_id        uuid not null references public.trees (id) on delete cascade,
  visitor_hash   text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  user_id        uuid references public.profiles (id) on delete set null,
  visit_count    int not null default 1 check (visit_count >= 1),
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  constraint visitors_tree_visitor_key unique (tree_id, visitor_hash)
);

create index visitors_tree_last_seen_idx on public.visitors (tree_id, last_seen_at desc);
create index visitors_user_idx on public.visitors (user_id);

create table public.content_reports (
  id           uuid primary key default gen_random_uuid(),
  wish_id      uuid not null references public.wishes (id) on delete cascade,
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reason       public.report_reason not null,
  details      text check (char_length(details) <= 500),
  status       public.report_status not null default 'open',
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint content_reports_one_per_reporter unique (wish_id, reporter_id),
  constraint content_reports_review_consistent check (
    (status in ('open') and reviewed_at is null) or status <> 'open')
);

create index content_reports_status_created_idx on public.content_reports (status, created_at);
create index content_reports_reporter_idx on public.content_reports (reporter_id);
create index content_reports_reviewed_by_idx on public.content_reports (reviewed_by);

create trigger set_updated_at before update on public.content_reports
  for each row execute function public.set_updated_at();

alter table public.visitors        enable row level security;
alter table public.content_reports enable row level security;

create policy "visitors: tree owner reads" on public.visitors
  for select to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

create policy "reports: reporter or admin reads" on public.content_reports
  for select to authenticated using (reporter_id = (select auth.uid()) or public.is_admin());

create policy "reports: admins update" on public.content_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

revoke insert, update, delete, truncate on public.visitors        from anon, authenticated;
revoke insert, update, delete, truncate on public.content_reports from anon, authenticated;
grant update (status, reviewed_by, reviewed_at) on public.content_reports to authenticated;  -- still gated by admin policy

-- Visitors without a session read these only through functions, never directly.
revoke all on public.visitors from anon;
revoke all on public.content_reports from anon;

-- ====================================================================
-- 20261209000700_functions.sql
-- ====================================================================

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

-- ====================================================================
-- 20261209000800_catalog_data.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0008 · Catalog data (from the "Complete Asset Pack" sheet, batch 01)
-- Display names are copied exactly as written on the sheet; spellings are pending
-- owner confirmation (see docs/design-intake/design-inventory.md, open items).
-- Ornament names are descriptive placeholders until the owner supplies names.
-- image paths point at files that will be added under /public when the original
-- asset files are delivered.
-- =============================================================================

insert into public.tree_templates (id, name, category, image_path, sort_order) values
  ('classic-pine',    'Classic Pine',    'classic', '/assets/trees/classic-pine.png',     1),
  ('snowy-pine',      'Snowy Pine',      'classic', '/assets/trees/snowy-pine.png',       2),
  ('lavender-glow',   'Laverder Glow',   'classic', '/assets/trees/lavender-glow.png',    3),
  ('cherry-blossom',  'Cherry Blossom',  'classic', '/assets/trees/cherry-blossom.png',   4),
  ('peppermint',      'Peppermint',      'classic', '/assets/trees/peppermint.png',       5),
  ('golden-luxe',     'Golden Luxs',     'classic', '/assets/trees/golden-luxe.png',      6),
  ('velvet-red',      'Velset Red',      'classic', '/assets/trees/velvet-red.png',       7),
  ('emerald-frost',   'Emerald Frost',   'classic', '/assets/trees/emerald-frost.png',    8),
  ('aurora-blue',     'Aurora Blue',     'classic', '/assets/trees/aurora-blue.png',      9),
  ('pastel-dream',    'Pastal Dreamt',   'classic', '/assets/trees/pastel-dream.png',    10),
  ('copper-glow',     'Copper Glow',     'classic', '/assets/trees/copper-glow.png',     11),
  ('starlit-white',   'Starlit White',   'classic', '/assets/trees/starlit-white.png',   12),
  ('mint-evergreen',  'Mint Evergreen',  'classic', '/assets/trees/mint-evergreen.png',  13),
  ('sakura-pink',     'Sakura Pink',     'classic', '/assets/trees/sakura-pink.png',     14),
  ('royal-blue',      'Royal Blue',      'classic', '/assets/trees/royal-blue.png',      15),
  ('classic-simple',  'Classic (Simple)','themed',  '/assets/variations/classic-simple.png', 101),
  ('elegant',         'Elegant',         'themed',  '/assets/variations/elegant.png',        102),
  ('luxury-gold',     'Luxury Gold',     'themed',  '/assets/variations/luxury-gold.png',    103),
  ('romantic-pink',   'Romantic Pink',   'themed',  '/assets/variations/romantic-pink.png',  104),
  ('ice-crystal',     'Ice Crystal',     'themed',  '/assets/variations/ice-crystal.png',    105),
  ('candy-festive',   'Candy Festive',   'themed',  '/assets/variations/candy-festive.png',  106),
  ('vintage-red',     'Vintage Red',     'themed',  '/assets/variations/vintage-red.png',    107),
  ('rainbow-glow',    'Rainbow Glow',    'themed',  '/assets/variations/rainbow-glow.png',   108);

insert into public.backgrounds (id, name, image_path, sort_order) values
  ('snowy-cabin-night', 'Snowy Cabin Night', '/assets/backgrounds/snowy-cabin-night.jpg', 1),
  ('snowy-forest',      'Snowy Forest',      '/assets/backgrounds/snowy-forest.jpg',      2),
  ('mountain-night',    'Mountain Night',    '/assets/backgrounds/mountain-night.jpg',    3),
  ('aurora-sky',        'Aurora Sky',        '/assets/backgrounds/aurora-sky.jpg',        4),
  ('cozy-fireplace',    'Cozy Fireplace',    '/assets/backgrounds/cozy-fireplace.jpg',    5),
  ('winter-village',    'Winter Village',    '/assets/backgrounds/winter-village.jpg',    6),
  ('frosty-lake',       'Frosty Lake',       '/assets/backgrounds/frosty-lake.jpg',       7),
  ('starry-forest',     'Starry Forest',     '/assets/backgrounds/starry-forest.jpg',     8);

insert into public.decorations (id, name, category, image_path, sort_order) values
  ('bauble-red',           'Red Bauble',            'bauble',    '/assets/ornaments/bauble-red.png',           1),
  ('bauble-gold',          'Gold Bauble',           'bauble',    '/assets/ornaments/bauble-gold.png',          2),
  ('bauble-silver',        'Silver Bauble',         'bauble',    '/assets/ornaments/bauble-silver.png',        3),
  ('bauble-rose-gold',     'Rose Gold Bauble',      'bauble',    '/assets/ornaments/bauble-rose-gold.png',     4),
  ('bauble-blue',          'Blue Bauble',           'bauble',    '/assets/ornaments/bauble-blue.png',          5),
  ('bauble-green',         'Green Bauble',          'bauble',    '/assets/ornaments/bauble-green.png',         6),
  ('bauble-frosted',       'Frosted Bauble',        'bauble',    '/assets/ornaments/bauble-frosted.png',       7),
  ('bauble-blush',         'Blush Bauble',          'bauble',    '/assets/ornaments/bauble-blush.png',         8),
  ('bauble-candy-swirl',   'Candy Swirl Bauble',    'bauble',    '/assets/ornaments/bauble-candy-swirl.png',   9),
  ('bauble-ruby',          'Ruby Bauble',           'bauble',    '/assets/ornaments/bauble-ruby.png',         10),
  ('bauble-amber',         'Amber Bauble',          'bauble',    '/assets/ornaments/bauble-amber.png',        11),
  ('bauble-pink',          'Pink Bauble',           'bauble',    '/assets/ornaments/bauble-pink.png',         12),
  ('snowflake-white',      'White Snowflake',       'snowflake', '/assets/ornaments/snowflake-white.png',     13),
  ('snowflake-gold',       'Gold Snowflake',        'snowflake', '/assets/ornaments/snowflake-gold.png',      14),
  ('star-gold',            'Gold Star',             'star',      '/assets/ornaments/star-gold.png',           15),
  ('star-silver',          'Silver Star',           'star',      '/assets/ornaments/star-silver.png',         16),
  ('heart',                'Heart',                 'heart',     '/assets/ornaments/heart.png',               17),
  ('bell',                 'Bell',                  'bell',      '/assets/ornaments/bell.png',                18),
  ('pinecone',             'Pinecone',              'nature',    '/assets/ornaments/pinecone.png',            19),
  ('gift-red',             'Red Gift',              'gift',      '/assets/ornaments/gift-red.png',            20),
  ('gift-white',           'White Gift',            'gift',      '/assets/ornaments/gift-white.png',          21),
  ('candy-cane',           'Candy Cane',            'treat',     '/assets/ornaments/candy-cane.png',          22),
  ('stocking',             'Stocking',              'other',     '/assets/ornaments/stocking.png',            23),
  ('gingerbread',          'Gingerbread',           'treat',     '/assets/ornaments/gingerbread.png',         24);

insert into public.wish_designs (id, name, image_path, placeholder, sort_order) values
  ('holly',          'Holly',          '/assets/wish-cards/holly.png',          'Write something warm…',     1),
  ('snowflake',      'Snowflake',      '/assets/wish-cards/snowflake.png',      'Share your wish…',          2),
  ('cherry-blossom', 'Cherry Blossom', '/assets/wish-cards/cherry-blossom.png', 'Write your heartfelt wish…', 3);

insert into public.music_tracks (id, title, mp3_path, ogg_path, sort_order) values
  ('everwish-theme',     'Everwish Theme',     '/audio/everwish_theme.mp3',     '/audio/everwish_theme.ogg',     1),
  ('winter-night',       'Winter Night',       '/audio/winter_night.mp3',       '/audio/winter_night.ogg',       2),
  ('cozy-fireplace',     'Cozy Fireplace',     '/audio/cozy_fireplace.mp3',     '/audio/cozy_fireplace.ogg',     3),
  ('magical-christmas',  'Magical Christmas',  '/audio/magical_christmas.mp3',  '/audio/magical_christmas.ogg',  4),
  ('soft-piano-wish',    'Soft Piano Wish',    '/audio/soft_piano_wish.mp3',    '/audio/soft_piano_wish.ogg',    5);

-- ====================================================================
-- 20261209000900_tree_wizard.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0009 · Tree creation wizard
--   • unique usernames on profiles
--   • starter decorations on tree customizations
--   • server-side wizard drafts ("save progress")
--   • check_username() and an atomic, idempotent publish_tree()
-- =============================================================================

-- ---------- Usernames ------------------------------------------------------------
create function public.is_reserved_username(p_username text)
returns boolean language sql immutable parallel safe
set search_path = ''
as $$
  select lower(p_username) = any (array[
    'admin','administrator','api','app','auth','about','account','contact','create','dashboard',
    'everwish','help','home','login','logout','me','moderator','new','null','official','privacy',
    'root','settings','sign-in','sign-up','signin','signup','staff','support','system','t','terms',
    'tree','trees','undefined','user','users','wish','wishes','www'])
$$;

alter table public.profiles
  add column username text
    constraint profiles_username_format check (username ~ '^[a-z0-9](?:[a-z0-9_]{1,18}[a-z0-9])$')
    constraint profiles_username_not_reserved check (not public.is_reserved_username(username));

create unique index profiles_username_key on public.profiles (username);

-- ---------- Starter decorations (chosen by the owner in the wizard) -------------
alter table public.tree_customizations
  add column starter_decorations text[] not null default '{}'
    constraint tree_customizations_starter_decorations_check
      check (cardinality(starter_decorations) <= 8
             and array_to_string(starter_decorations, ',') ~ '^([a-z0-9-]+(,[a-z0-9-]+)*)?$');

-- arrays can't carry foreign keys, so validate against the catalog with a trigger
create function public.validate_starter_decorations()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.starter_decorations) as d(id)
    where not exists (select 1 from public.decorations x where x.id = d.id and x.is_active)
  ) then
    raise exception using errcode = '23503', message = 'INVALID_DECORATION';
  end if;
  return new;
end;
$$;

create trigger validate_starter_decorations
  before insert or update of starter_decorations on public.tree_customizations
  for each row execute function public.validate_starter_decorations();

grant update (starter_decorations) on public.tree_customizations to authenticated;

-- ---------- Idempotent creation --------------------------------------------------
alter table public.trees add column creation_request_id uuid;
create unique index trees_owner_request_key on public.trees (owner_id, creation_request_id)
  where creation_request_id is not null;

-- ---------- Wizard drafts ("save progress") -------------------------------------
create table public.tree_drafts (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  step        smallint not null default 1 check (step between 1 and 7),
  data        jsonb not null default '{}'::jsonb
                check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 16384),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger set_updated_at before update on public.tree_drafts
  for each row execute function public.set_updated_at();

alter table public.tree_drafts enable row level security;

create policy "drafts: registered owner manages own" on public.tree_drafts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not public.is_guest());

revoke all on public.tree_drafts from anon;
revoke truncate on public.tree_drafts from authenticated;

-- ---------- check_username -------------------------------------------------------
create function public.check_username(p_username text)
returns table (username text, available boolean, reason text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_name text := lower(trim(coalesce(p_username, '')));
begin
  if v_name !~ '^[a-z0-9](?:[a-z0-9_]{1,18}[a-z0-9])$' then
    return query select v_name, false, 'USERNAME_INVALID';
  elsif public.is_reserved_username(v_name) then
    return query select v_name, false, 'USERNAME_RESERVED';
  elsif exists (select 1 from public.profiles p where p.username = v_name and p.id <> (select auth.uid())) then
    return query select v_name, false, 'USERNAME_TAKEN';
  else
    return query select v_name, true, null::text;
  end if;
end;
$$;

-- ---------- publish_tree ---------------------------------------------------------
create function public.publish_tree(
  p_request_id          uuid,
  p_username            text,
  p_display_name        text,
  p_owner_name          text,
  p_title               text,
  p_template_id         text,
  p_background_id       text,
  p_music_track_id      text,
  p_lights_enabled      boolean,
  p_starter_decorations text[],
  p_reveal_at           timestamptz
)
returns table (tree_id uuid, slug text, created boolean)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_check record;
  v_tree  public.trees%rowtype;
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
  if not exists (select 1 from public.tree_templates x where x.id = p_template_id and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_TEMPLATE';
  end if;
  if not exists (select 1 from public.backgrounds x where x.id = p_background_id and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_BACKGROUND';
  end if;
  if p_music_track_id is not null
     and not exists (select 1 from public.music_tracks x where x.id = p_music_track_id and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_MUSIC';
  end if;
  if p_reveal_at is null or p_reveal_at <= now() or p_reveal_at > now() + interval '400 days' then
    raise exception using errcode = 'P0001', message = 'INVALID_REVEAL_DATE';
  end if;

  update public.profiles
     set username = v_check.username,
         display_name = coalesce(nullif(trim(p_display_name), ''), display_name)
   where id = v_uid;

  insert into public.trees (owner_id, template_id, title, owner_name, reveal_at, creation_request_id)
  values (v_uid, p_template_id, trim(p_title), trim(p_owner_name), p_reveal_at, p_request_id)
  returning * into v_tree;

  update public.tree_customizations
     set background_id       = p_background_id,
         music_track_id      = p_music_track_id,
         lights_enabled      = coalesce(p_lights_enabled, true),
         starter_decorations = coalesce(p_starter_decorations, '{}')
   where tree_customizations.tree_id = v_tree.id;

  delete from public.tree_drafts where user_id = v_uid;

  return query select v_tree.id, v_tree.slug, true;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'USERNAME_TAKEN';
  when foreign_key_violation then
    raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
end;
$$;

-- ---------- get_public_tree: add owner username + starter decorations ------------
drop function public.get_public_tree(text);
create function public.get_public_tree(p_slug text)
returns table (
  id uuid, slug text, title text, owner_name text, owner_username text, template_id text,
  reveal_at timestamptz, closes_at timestamptz, is_open boolean, is_revealed boolean,
  wish_count int, total_pages int,
  background_id text, music_track_id text, lights_enabled boolean, music_autoplay boolean,
  starter_decorations text[], settings jsonb,
  is_owner boolean, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.owner_name, p.username, t.template_id,
         t.reveal_at, t.closes_at,
         (t.accepting_wishes and (t.closes_at is null or t.closes_at > now())),
         (now() >= t.reveal_at),
         (select count(*)::int from public.wishes w where w.tree_id = t.id and w.status = 'visible'),
         greatest(1, ceil(t.wish_count::numeric / public.wishes_per_page())::int),
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay,
         c.starter_decorations, c.settings,
         coalesce(t.owner_id = (select auth.uid()), false),
         t.created_at
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
    join public.profiles p on p.id = t.owner_id
   where t.slug = p_slug
$$;

-- ---------- Permissions ----------------------------------------------------------
revoke execute on function public.is_reserved_username(text) from public, anon, authenticated;
grant  execute on function public.is_reserved_username(text) to authenticated;  -- used by a CHECK constraint
revoke execute on function public.check_username(text) from public, anon;
revoke execute on function public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[], timestamptz) from public, anon;
grant  execute on function public.check_username(text) to authenticated;
grant  execute on function public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[], timestamptz) to authenticated;
grant  execute on function public.get_public_tree(text) to anon, authenticated;

-- ====================================================================
-- 20261209001000_customization_engine.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0010 · Tree customization engine
--
-- Data-driven: nothing about a particular tree design is hard-coded in the app.
--   tree_templates.geometry   where decorations may go on THIS illustration
--                             (placement area, default slots, light points, topper)
--   decorations.kind          ornament | topper, and a default size
--   tree_decorations          every decoration placed on a tree: position, size,
--                             rotation, layer (behind/in front of the tree), z-order
--   tree_customizations       options (lights + light style, snowfall, music …)
--                             and a version number for safe concurrent editing
--   tree_customization_versions  the last 20 saved configurations (restore)
--
-- A tree's whole look is one JSON "config" document, read and written atomically:
--   { "templateId", "backgroundId", "musicTrackId", "lightsEnabled", "lightStyle",
--     "snowfall", "decorations": [{ "decorationId", "x", "y", "scale", "rotation",
--                                  "layer", "z" }] }
-- Coordinates are percentages of the tree illustration's box (0–100).
-- =============================================================================

-- ---------- Geometry validation ------------------------------------------------
-- A list of [x, y] points with both coordinates between 0 and 100.
create function public.is_point_list(p jsonb, min_len int, max_len int)
returns boolean language plpgsql immutable
set search_path = ''
as $$
declare e jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between min_len and max_len then
    return false;
  end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'array' or jsonb_array_length(e) <> 2
       or jsonb_typeof(e->0) <> 'number' or jsonb_typeof(e->1) <> 'number'
       or (e->>0)::numeric not between 0 and 100 or (e->>1)::numeric not between 0 and 100 then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create function public.is_valid_tree_geometry(g jsonb)
returns boolean language plpgsql immutable
set search_path = ''
as $$
begin
  return g is not null and jsonb_typeof(g) = 'object'
     and jsonb_typeof(g->'aspect') = 'number' and (g->>'aspect')::numeric between 0.4 and 2.5
     and public.is_point_list(g->'area', 3, 64)
     and public.is_point_list(g->'slots', 1, 40)
     and public.is_point_list(g->'lights', 0, 120)
     -- topper: a single [x, y] point
     and jsonb_typeof(g->'topper') = 'array' and jsonb_array_length(g->'topper') = 2
     and jsonb_typeof(g->'topper'->0) = 'number' and jsonb_typeof(g->'topper'->1) = 'number'
     and (g->'topper'->>0)::numeric between 0 and 100 and (g->'topper'->>1)::numeric between 0 and 100;
end;
$$;

-- Ray casting, plus a small tolerance so points on (or a hair outside) the edge count.
create function public.point_in_area(px numeric, py numeric, area jsonb, tolerance numeric default 2)
returns boolean language plpgsql immutable
set search_path = ''
as $$
declare
  n int := jsonb_array_length(area);
  inside boolean := false;
  j int;
  xi numeric; yi numeric; xj numeric; yj numeric;
  t numeric; cx numeric; cy numeric;
begin
  j := n - 1;
  for i in 0 .. n - 1 loop
    xi := (area->i->>0)::numeric; yi := (area->i->>1)::numeric;
    xj := (area->j->>0)::numeric; yj := (area->j->>1)::numeric;
    if ((yi > py) <> (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi) + xi) then
      inside := not inside;
    end if;
    -- distance from the point to this edge
    t := case when (xj - xi) ^ 2 + (yj - yi) ^ 2 = 0 then 0
              else greatest(0, least(1, ((px - xi) * (xj - xi) + (py - yi) * (yj - yi)) / ((xj - xi) ^ 2 + (yj - yi) ^ 2))) end;
    cx := xi + t * (xj - xi); cy := yi + t * (yj - yi);
    if sqrt((px - cx) ^ 2 + (py - cy) ^ 2) <= tolerance then
      return true;
    end if;
    j := i;
  end loop;
  return inside;
end;
$$;

-- ---------- Catalog: per-design geometry, decoration kinds ------------------------
-- The default is a generic cone so a new design works before its geometry is computed
-- (scripts/compute-tree-geometry.py derives the real one from the artwork).
alter table public.tree_templates
  add column geometry jsonb not null default '{
    "aspect": 0.9,
    "area":   [[50,12],[86,88],[14,88]],
    "slots":  [[50,30],[40,45],[60,45],[35,60],[50,60],[65,60],[30,72],[50,72],[70,72],[27,84],[50,84],[73,84]],
    "lights": [[50,22],[45,36],[55,36],[40,50],[52,52],[62,50],[34,64],[46,66],[58,66],[68,64],[28,78],[40,80],[52,80],[64,80],[74,78]],
    "topper": [50,7]
  }'::jsonb
  constraint tree_templates_geometry_check check (public.is_valid_tree_geometry(geometry));

alter table public.decorations
  add column kind text not null default 'ornament' check (kind in ('ornament', 'topper')),
  add column default_scale numeric(3,2) not null default 1 check (default_scale between 0.5 and 2);

update public.decorations set kind = 'topper', default_scale = 1.3 where id in ('star-gold', 'star-silver');

-- ---------- Customization options + version ----------------------------------------
alter table public.tree_customizations
  add column light_style text not null default 'warm' check (light_style in ('warm', 'golden', 'multicolor', 'icy')),
  add column snowfall    boolean not null default false,
  add column version     int not null default 1 check (version >= 1);

-- ---------- Placed decorations -------------------------------------------------------
create table public.tree_decorations (
  id             uuid primary key default gen_random_uuid(),
  tree_id        uuid not null references public.trees (id) on delete cascade,
  decoration_id  text not null references public.decorations (id) on update cascade,
  x              numeric(5,2) not null check (x between 0 and 100),
  y              numeric(5,2) not null check (y between 0 and 100),
  scale          numeric(3,2) not null default 1 check (scale between 0.5 and 2),
  rotation       smallint not null default 0 check (rotation between -180 and 180),
  layer          text not null default 'front' check (layer in ('back', 'front')),
  z              smallint not null default 0 check (z between 0 and 999),
  created_at     timestamptz not null default now()
);

create index tree_decorations_tree_idx on public.tree_decorations (tree_id, layer, z);
create index tree_decorations_decoration_idx on public.tree_decorations (decoration_id);

alter table public.tree_decorations enable row level security;
-- Owners can read their placements directly; everyone else reads through
-- get_public_tree. All writes go through save_tree_customization (atomic, validated).
create policy "tree_decorations: owner reads own" on public.tree_decorations
  for select to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

revoke all on public.tree_decorations from anon;
revoke insert, update, delete, truncate on public.tree_decorations from authenticated;

-- ---------- Saved versions (restore) -----------------------------------------------
create table public.tree_customization_versions (
  tree_id     uuid not null references public.trees (id) on delete cascade,
  version     int not null check (version >= 1),
  config      jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 32768),
  created_at  timestamptz not null default now(),
  primary key (tree_id, version)
);

alter table public.tree_customization_versions enable row level security;
-- sealed: read only through get_tree_customization_history / _version
revoke all on public.tree_customization_versions from anon, authenticated;

-- ---------- Config document ---------------------------------------------------------
-- The canonical JSON for a tree's current look (decorations back → front).
create function public.tree_config(p_tree_id uuid)
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'templateId',    t.template_id,
    'backgroundId',  c.background_id,
    'musicTrackId',  c.music_track_id,
    'lightsEnabled', c.lights_enabled,
    'lightStyle',    c.light_style,
    'snowfall',      c.snowfall,
    'decorations',   coalesce((
      select jsonb_agg(jsonb_build_object(
               'decorationId', d.decoration_id, 'x', d.x, 'y', d.y, 'scale', d.scale,
               'rotation', d.rotation, 'layer', d.layer, 'z', d.z)
             order by d.layer = 'front', d.z, d.created_at)
        from public.tree_decorations d where d.tree_id = t.id), '[]'::jsonb))
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
   where t.id = p_tree_id
$$;

-- Resolves a slug to a tree the caller owns, or fails with TREE_NOT_FOUND
-- (same error for "doesn't exist" and "not yours": no enumeration).
create function public.owned_tree_id(p_slug text)
returns uuid language plpgsql stable security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  select t.id into v_id from public.trees t where t.slug = p_slug and t.owner_id = (select auth.uid());
  if v_id is null then
    raise exception using errcode = 'P0001', message = 'TREE_NOT_FOUND';
  end if;
  return v_id;
end;
$$;

-- ---------- Read for editing ----------------------------------------------------------
create function public.get_tree_customization(p_slug text)
returns table (tree_id uuid, slug text, title text, owner_name text, version int, updated_at timestamptz, config jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_id uuid := public.owned_tree_id(p_slug);
begin
  return query
    select t.id, t.slug, t.title, t.owner_name, c.version, c.updated_at, public.tree_config(t.id)
      from public.trees t join public.tree_customizations c on c.tree_id = t.id
     where t.id = v_id;
end;
$$;

-- ---------- Save (validate everything, replace atomically, keep a version) --------------
create function public.save_tree_customization(p_slug text, p_expected_version int, p_config jsonb)
returns table (version int, updated_at timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tree_id  uuid := public.owned_tree_id(p_slug);
  v_current  int;
  v_template public.tree_templates%rowtype;
  v_music    text;
  v_d        jsonb;
  v_kind     text;
  v_toppers  int := 0;
  v_version  int;
  v_updated  timestamptz;
begin
  if public.is_guest() then
    raise exception using errcode = 'P0001', message = 'REGISTERED_ACCOUNT_REQUIRED';
  end if;

  -- Serialise saves of the same tree; reject stale editors (another tab/device saved first).
  select c.version into v_current from public.tree_customizations c where c.tree_id = v_tree_id for update;
  if p_expected_version is distinct from v_current then
    raise exception using errcode = 'P0001', message = 'VERSION_CONFLICT';
  end if;

  if p_config is null or jsonb_typeof(p_config) <> 'object' or octet_length(p_config::text) > 32768 then
    raise exception using errcode = 'P0001', message = 'INVALID_CONFIG';
  end if;

  select * into v_template from public.tree_templates x
   where x.id = p_config->>'templateId' and x.is_active;
  if not found then
    raise exception using errcode = 'P0001', message = 'INVALID_TEMPLATE';
  end if;
  if not exists (select 1 from public.backgrounds x where x.id = p_config->>'backgroundId' and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_BACKGROUND';
  end if;
  v_music := case when jsonb_typeof(p_config->'musicTrackId') = 'string' then p_config->>'musicTrackId' end;
  if (p_config ? 'musicTrackId') and jsonb_typeof(p_config->'musicTrackId') not in ('string', 'null') then
    raise exception using errcode = 'P0001', message = 'INVALID_MUSIC';
  end if;
  if v_music is not null and not exists (select 1 from public.music_tracks x where x.id = v_music and x.is_active) then
    raise exception using errcode = 'P0001', message = 'INVALID_MUSIC';
  end if;
  if jsonb_typeof(p_config->'lightsEnabled') <> 'boolean' or jsonb_typeof(p_config->'snowfall') <> 'boolean'
     or coalesce(p_config->>'lightStyle', '') not in ('warm', 'golden', 'multicolor', 'icy') then
    raise exception using errcode = 'P0001', message = 'INVALID_OPTIONS';
  end if;
  if jsonb_typeof(p_config->'decorations') <> 'array' then
    raise exception using errcode = 'P0001', message = 'INVALID_CONFIG';
  end if;
  if jsonb_array_length(p_config->'decorations') > 40 then
    raise exception using errcode = 'P0001', message = 'TOO_MANY_DECORATIONS';
  end if;

  for v_d in select value from jsonb_array_elements(p_config->'decorations') loop
    if jsonb_typeof(v_d) <> 'object'
       or jsonb_typeof(v_d->'decorationId') <> 'string'
       or jsonb_typeof(v_d->'x') <> 'number' or jsonb_typeof(v_d->'y') <> 'number'
       or jsonb_typeof(v_d->'scale') <> 'number' or jsonb_typeof(v_d->'rotation') <> 'number'
       or jsonb_typeof(v_d->'z') <> 'number'
       or (v_d->>'x')::numeric not between 0 and 100 or (v_d->>'y')::numeric not between 0 and 100
       or (v_d->>'scale')::numeric not between 0.5 and 2
       or (v_d->>'rotation')::numeric not between -180 and 180
       or (v_d->>'z')::numeric not between 0 and 999
       or coalesce(v_d->>'layer', '') not in ('back', 'front') then
      raise exception using errcode = 'P0001', message = 'INVALID_PLACEMENT';
    end if;
    select x.kind into v_kind from public.decorations x where x.id = v_d->>'decorationId' and x.is_active;
    if v_kind is null then
      raise exception using errcode = 'P0001', message = 'INVALID_DECORATION';
    end if;
    if v_kind = 'topper' then
      v_toppers := v_toppers + 1;       -- toppers sit above the foliage, at the tip
    elsif not public.point_in_area((v_d->>'x')::numeric, (v_d->>'y')::numeric, v_template.geometry->'area') then
      raise exception using errcode = 'P0001', message = 'PLACEMENT_OUTSIDE_TREE';
    end if;
  end loop;
  if v_toppers > 1 then
    raise exception using errcode = 'P0001', message = 'TOO_MANY_TOPPERS';
  end if;

  update public.trees t set template_id = v_template.id where t.id = v_tree_id;

  update public.tree_customizations c
     set background_id  = p_config->>'backgroundId',
         music_track_id = v_music,
         lights_enabled = (p_config->>'lightsEnabled')::boolean,
         light_style    = p_config->>'lightStyle',
         snowfall       = (p_config->>'snowfall')::boolean,
         version        = c.version + 1
   where c.tree_id = v_tree_id
   returning c.version, c.updated_at into v_version, v_updated;

  delete from public.tree_decorations d where d.tree_id = v_tree_id;
  insert into public.tree_decorations (tree_id, decoration_id, x, y, scale, rotation, layer, z)
  select v_tree_id, e->>'decorationId', round((e->>'x')::numeric, 2), round((e->>'y')::numeric, 2),
         round((e->>'scale')::numeric, 2), round((e->>'rotation')::numeric)::smallint, e->>'layer',
         round((e->>'z')::numeric)::smallint
    from jsonb_array_elements(p_config->'decorations') e;

  insert into public.tree_customization_versions (tree_id, version, config)
  values (v_tree_id, v_version, public.tree_config(v_tree_id));
  delete from public.tree_customization_versions v
   where v.tree_id = v_tree_id and v.version <= v_version - 20;

  return query select v_version, v_updated;
end;
$$;

-- ---------- History (restore) ---------------------------------------------------------
create function public.get_tree_customization_history(p_slug text)
returns table (version int, saved_at timestamptz, template_id text, decoration_count int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_id uuid := public.owned_tree_id(p_slug);
begin
  return query
    select v.version, v.created_at, v.config->>'templateId', jsonb_array_length(v.config->'decorations')
      from public.tree_customization_versions v
     where v.tree_id = v_id
     order by v.version desc;
end;
$$;

create function public.get_tree_customization_version(p_slug text, p_version int)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_id uuid := public.owned_tree_id(p_slug);
  v_config jsonb;
begin
  select v.config into v_config from public.tree_customization_versions v
   where v.tree_id = v_id and v.version = p_version;
  if v_config is null then
    raise exception using errcode = 'P0001', message = 'VERSION_NOT_FOUND';
  end if;
  return v_config;
end;
$$;

-- ---------- Permissions -----------------------------------------------------------------
revoke execute on function public.is_point_list(jsonb, int, int)                    from public, anon;
revoke execute on function public.is_valid_tree_geometry(jsonb)                      from public, anon;
revoke execute on function public.point_in_area(numeric, numeric, jsonb, numeric)   from public, anon;
revoke execute on function public.tree_config(uuid)                                  from public, anon, authenticated;
revoke execute on function public.owned_tree_id(text)                                from public, anon, authenticated;
revoke execute on function public.get_tree_customization(text)                       from public, anon;
revoke execute on function public.save_tree_customization(text, int, jsonb)          from public, anon;
revoke execute on function public.get_tree_customization_history(text)               from public, anon;
revoke execute on function public.get_tree_customization_version(text, int)          from public, anon;

grant execute on function public.get_tree_customization(text)                to authenticated;
grant execute on function public.save_tree_customization(text, int, jsonb)   to authenticated;
grant execute on function public.get_tree_customization_history(text)        to authenticated;
grant execute on function public.get_tree_customization_version(text, int)   to authenticated;

-- ====================================================================
-- 20261209001100_tree_geometry_data.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0011 · Tree geometry data (GENERATED by scripts/compute-tree-geometry.py)
-- Placement area, default slots, light points and topper anchor per tree design,
-- derived from each illustration's transparency. Re-run the script after adding
-- or replacing tree artwork.
-- =============================================================================

update public.tree_templates set geometry = '{"aspect":0.897,"area":[[7.8,79.7],[10.9,71.4],[23.3,45.4],[29.6,35.2],[33.7,28.7],[37.8,24.1],[38.9,23.1],[43.0,20.3],[46.1,18.5],[52.3,18.5],[60.6,23.1],[68.9,34.3],[75.1,45.4],[79.2,53.7],[87.5,71.4],[90.6,79.7],[90.6,80.6],[85.4,85.3],[65.8,87.1],[30.6,87.1],[12.0,86.2],[9.9,84.4],[7.8,80.6]],"slots":[[49.3,28.1],[28.6,43.2],[69.9,43.2],[22.6,57.6],[49.3,57.6],[75.9,57.6],[17.3,70.7],[49.2,70.7],[81.1,70.7],[15.5,83.0],[48.5,83.0],[81.6,83.0]],"lights":[[44.7,21.2],[51.5,21.2],[41.0,31.8],[51.5,31.8],[61.9,31.8],[30.9,42.3],[41.7,42.3],[52.5,42.3],[63.3,42.3],[30.1,52.8],[40.8,52.8],[51.4,52.8],[62.0,52.8],[72.7,52.8],[21.2,63.3],[31.6,63.3],[42.0,63.3],[52.4,63.3],[62.8,63.3],[73.2,63.3],[20.8,73.9],[30.9,73.9],[41.1,73.9],[51.2,73.9],[61.4,73.9],[71.6,73.9],[81.7,73.9],[16.0,84.4],[24.7,84.4],[33.4,84.4],[42.1,84.4],[50.8,84.4],[59.5,84.4],[68.2,84.4],[76.8,84.4]],"topper":[50.0,8.4]}'::jsonb where id = 'classic-pine';
update public.tree_templates set geometry = '{"aspect":0.906,"area":[[8.8,76.8],[19.2,51.5],[22.3,44.0],[39.9,23.4],[47.1,19.6],[65.7,19.6],[67.8,20.6],[77.1,40.3],[89.5,69.3],[90.5,72.1],[91.6,81.5],[91.6,84.3],[90.5,86.2],[89.5,87.1],[84.3,89.0],[77.1,90.0],[43.0,90.0],[27.4,89.0],[10.9,87.1],[8.8,82.5]],"slots":[[53.3,29.5],[26.5,45.0],[74.5,45.0],[21.4,59.7],[50.6,59.7],[79.8,59.7],[16.8,73.1],[50.5,73.1],[84.2,73.1],[16.7,85.7],[50.5,85.7],[84.4,85.7]],"lights":[[46.9,22.5],[58.7,22.5],[42.6,33.2],[55.1,33.2],[67.7,33.2],[29.0,44.0],[41.6,44.0],[54.3,44.0],[66.9,44.0],[29.3,54.8],[41.1,54.8],[52.9,54.8],[64.7,54.8],[76.5,54.8],[20.3,65.6],[31.6,65.6],[42.8,65.6],[54.0,65.6],[65.3,65.6],[76.5,65.6],[20.3,76.4],[30.9,76.4],[41.5,76.4],[52.1,76.4],[62.8,76.4],[73.4,76.4],[84.0,76.4],[17.2,87.1],[26.1,87.1],[35.0,87.1],[43.9,87.1],[52.9,87.1],[61.8,87.1],[70.7,87.1],[79.7,87.1]],"topper":[51.1,8.5]}'::jsonb where id = 'snowy-pine';
update public.tree_templates set geometry = '{"aspect":0.896,"area":[[5.4,78.9],[10.6,61.1],[26.3,32.9],[30.5,27.3],[38.9,18.9],[61.9,18.9],[64.0,20.7],[75.5,32.9],[76.6,34.8],[87.0,54.5],[94.4,68.6],[94.4,81.7],[89.1,89.2],[87.0,90.1],[56.7,91.1],[13.8,91.1],[5.4,83.6]],"slots":[[50.5,29.0],[24.6,44.9],[76.9,44.9],[17.5,60.0],[50.6,60.0],[83.6,60.0],[13.9,73.7],[50.6,73.7],[87.4,73.7],[15.5,86.7],[49.9,86.7],[84.3,86.7]],"lights":[[41.6,21.8],[54.3,21.8],[39.3,32.8],[53.8,32.8],[68.4,32.8],[27.5,43.9],[41.2,43.9],[54.9,43.9],[68.6,43.9],[26.9,55.0],[40.1,55.0],[53.3,55.0],[66.5,55.0],[79.7,55.0],[16.9,66.0],[29.6,66.0],[42.2,66.0],[54.9,66.0],[67.5,66.0],[80.2,66.0],[18.0,77.1],[29.5,77.1],[41.0,77.1],[52.4,77.1],[63.9,77.1],[75.3,77.1],[86.8,77.1],[16.9,88.2],[25.9,88.2],[34.9,88.2],[43.9,88.2],[52.9,88.2],[61.9,88.2],[70.9,88.2],[79.9,88.2]],"topper":[50.6,8.6]}'::jsonb where id = 'lavender-glow';
update public.tree_templates set geometry = '{"aspect":0.897,"area":[[7.9,77.9],[9.9,69.6],[13.0,60.3],[20.3,46.4],[26.5,36.2],[31.7,28.7],[35.8,24.1],[46.1,17.6],[52.4,17.6],[59.6,20.4],[71.0,36.2],[76.1,43.6],[82.4,56.6],[85.5,64.0],[90.6,77.0],[90.6,77.9],[89.6,79.8],[81.3,83.5],[14.1,83.5],[8.9,82.6],[7.9,81.6]],"slots":[[48.8,26.8],[27.5,41.3],[70.5,41.3],[21.0,55.2],[48.7,55.2],[76.4,55.2],[16.7,67.7],[48.7,67.7],[80.8,67.7],[14.4,79.5],[48.8,79.5],[83.2,79.5]],"lights":[[45.3,20.2],[52.8,20.2],[40.1,30.3],[50.8,30.3],[61.6,30.3],[29.8,40.4],[41.1,40.4],[52.3,40.4],[63.5,40.4],[28.9,50.5],[39.9,50.5],[51.0,50.5],[62.1,50.5],[73.1,50.5],[19.5,60.6],[30.3,60.6],[41.0,60.6],[51.7,60.6],[62.4,60.6],[73.2,60.6],[20.4,70.7],[30.6,70.7],[40.8,70.7],[50.9,70.7],[61.1,70.7],[71.3,70.7],[81.4,70.7],[14.2,80.9],[23.2,80.9],[32.2,80.9],[41.2,80.9],[50.2,80.9],[59.2,80.9],[68.3,80.9],[77.3,80.9]],"topper":[48.9,8.1]}'::jsonb where id = 'cherry-blossom';
update public.tree_templates set geometry = '{"aspect":0.857,"area":[[8.0,81.4],[11.2,73.1],[14.4,65.8],[24.1,44.6],[32.6,31.8],[42.3,20.8],[45.5,18.9],[54.1,18.9],[60.5,25.3],[64.8,30.9],[85.1,65.8],[90.5,80.5],[90.5,81.4],[89.4,83.2],[86.2,86.0],[66.9,87.8],[23.0,87.8],[9.1,86.0],[8.0,82.3]],"slots":[[49.2,28.6],[28.5,43.7],[68.5,43.7],[22.9,58.2],[49.3,58.2],[75.7,58.2],[18.0,71.3],[49.6,71.3],[81.1,71.3],[14.8,83.7],[48.6,83.7],[82.4,83.7]],"lights":[[44.4,21.7],[51.2,21.7],[41.1,32.2],[50.9,32.2],[60.8,32.2],[30.8,42.8],[41.2,42.8],[51.6,42.8],[62.1,42.8],[30.2,53.4],[40.6,53.4],[51.1,53.4],[61.5,53.4],[71.9,53.4],[21.6,63.9],[32.0,63.9],[42.4,63.9],[52.8,63.9],[63.1,63.9],[73.5,63.9],[21.3,74.5],[31.4,74.5],[41.4,74.5],[51.5,74.5],[61.6,74.5],[71.6,74.5],[81.7,74.5],[15.0,85.0],[24.0,85.0],[32.9,85.0],[41.8,85.0],[50.7,85.0],[59.6,85.0],[68.5,85.0],[77.4,85.0]],"topper":[49.4,8.3]}'::jsonb where id = 'peppermint';
update public.tree_templates set geometry = '{"aspect":0.923,"area":[[8.1,79.2],[21.0,53.5],[24.2,47.6],[34.9,29.8],[40.3,22.9],[47.8,16.9],[54.2,16.9],[64.9,27.8],[76.7,46.6],[85.3,66.4],[90.6,79.2],[90.6,80.2],[86.3,87.2],[71.3,90.1],[42.4,90.1],[24.2,89.1],[10.3,86.2],[8.1,80.2]],"slots":[[50.6,27.2],[30.6,43.3],[70.8,43.3],[23.5,58.7],[50.2,58.7],[76.8,58.7],[17.6,72.6],[49.6,72.6],[81.7,72.6],[16.3,85.7],[48.6,85.7],[81.0,85.7]],"lights":[[46.6,19.9],[52.3,19.9],[42.7,31.1],[52.5,31.1],[62.2,31.1],[32.9,42.3],[43.4,42.3],[53.8,42.3],[64.3,42.3],[31.3,53.5],[41.8,53.5],[52.4,53.5],[63.0,53.5],[73.6,53.5],[21.8,64.8],[32.2,64.8],[42.6,64.8],[53.1,64.8],[63.5,64.8],[73.9,64.8],[20.6,76.0],[31.0,76.0],[41.3,76.0],[51.6,76.0],[61.9,76.0],[72.2,76.0],[82.5,76.0],[20.7,87.2],[28.8,87.2],[36.9,87.2],[45.0,87.2],[53.0,87.2],[61.1,87.2],[69.2,87.2],[77.2,87.2]],"topper":[50.0,5.6]}'::jsonb where id = 'golden-luxe';
update public.tree_templates set geometry = '{"aspect":0.923,"area":[[5.6,81.1],[29.1,37.6],[34.5,29.6],[39.8,23.7],[47.3,16.8],[53.8,16.8],[61.3,22.7],[66.6,29.6],[77.3,49.4],[89.1,73.2],[91.3,79.1],[91.3,81.1],[88.1,85.0],[87.0,86.0],[70.9,89.0],[34.5,89.0],[22.7,88.0],[10.9,86.0]],"slots":[[50.7,26.9],[30.1,42.8],[70.0,42.8],[23.2,57.9],[49.8,57.9],[76.5,57.9],[16.9,71.7],[49.5,71.7],[82.2,71.7],[15.8,84.7],[48.9,84.7],[82.1,84.7]],"lights":[[46.8,19.7],[52.6,19.7],[42.5,30.7],[52.5,30.7],[62.4,30.7],[32.3,41.8],[42.7,41.8],[53.1,41.8],[63.6,41.8],[31.0,52.9],[41.5,52.9],[52.0,52.9],[62.6,52.9],[73.1,52.9],[21.3,64.0],[31.8,64.0],[42.3,64.0],[52.9,64.0],[63.4,64.0],[73.9,64.0],[19.9,75.0],[30.4,75.0],[40.9,75.0],[51.4,75.0],[61.9,75.0],[72.4,75.0],[82.9,75.0],[17.4,86.1],[25.9,86.1],[34.5,86.1],[43.0,86.1],[51.5,86.1],[60.1,86.1],[68.6,86.1],[77.2,86.1]],"topper":[50.6,5.5]}'::jsonb where id = 'velvet-red';
update public.tree_templates set geometry = '{"aspect":0.921,"area":[[5.0,81.7],[22.5,47.3],[29.1,36.2],[37.9,23.1],[45.6,16.0],[52.2,16.0],[59.9,23.1],[70.8,37.2],[81.8,57.5],[93.9,80.7],[93.9,81.7],[88.4,87.8],[67.5,88.8],[24.7,88.8],[14.9,87.8],[9.4,86.8]],"slots":[[49.1,26.2],[29.4,42.2],[69.7,42.2],[22.5,57.5],[49.6,57.5],[76.7,57.5],[16.6,71.3],[49.7,71.3],[82.7,71.3],[14.1,84.4],[49.4,84.4],[84.7,84.4]],"lights":[[44.9,18.9],[50.6,18.9],[41.7,30.1],[51.2,30.1],[60.7,30.1],[31.7,41.2],[42.2,41.2],[52.7,41.2],[63.3,41.2],[30.3,52.4],[41.0,52.4],[51.6,52.4],[62.3,52.4],[73.0,52.4],[20.8,63.6],[31.5,63.6],[42.2,63.6],[52.8,63.6],[63.5,63.6],[74.2,63.6],[19.8,74.7],[30.5,74.7],[41.1,74.7],[51.8,74.7],[62.5,74.7],[73.1,74.7],[83.8,74.7],[15.1,85.9],[24.4,85.9],[33.6,85.9],[42.9,85.9],[52.1,85.9],[61.4,85.9],[70.7,85.9],[79.9,85.9]],"topper":[48.8,5.5]}'::jsonb where id = 'emerald-frost';
update public.tree_templates set geometry = '{"aspect":0.943,"area":[[7.7,83.1],[17.5,58.5],[33.7,31.9],[38.1,25.8],[45.7,19.6],[52.2,19.6],[60.8,24.8],[70.6,39.1],[93.4,84.1],[89.0,89.2],[83.6,91.2],[67.3,92.3],[22.9,92.3],[13.1,91.2],[8.8,89.2],[7.7,84.1]],"slots":[[49.7,29.8],[29.1,45.8],[70.1,45.8],[21.7,61.0],[49.1,61.0],[76.5,61.0],[17.2,74.8],[49.8,74.8],[82.5,74.8],[15.0,87.9],[49.3,87.9],[83.6,87.9]],"lights":[[45.0,22.5],[51.6,22.5],[41.6,33.7],[51.8,33.7],[62.0,33.7],[31.5,44.8],[42.2,44.8],[52.9,44.8],[63.6,44.8],[29.6,56.0],[40.4,56.0],[51.2,56.0],[62.1,56.0],[72.9,56.0],[20.6,67.1],[31.3,67.1],[41.9,67.1],[52.6,67.1],[63.3,67.1],[73.9,67.1],[20.7,78.2],[31.2,78.2],[41.6,78.2],[52.1,78.2],[62.6,78.2],[73.0,78.2],[83.5,78.2],[15.5,89.4],[24.5,89.4],[33.5,89.4],[42.5,89.4],[51.6,89.4],[60.6,89.4],[69.6,89.4],[78.6,89.4]],"topper":[50.0,8.9]}'::jsonb where id = 'aurora-blue';
update public.tree_templates set geometry = '{"aspect":0.901,"area":[[8.0,81.0],[14.6,66.2],[22.2,50.4],[24.4,46.4],[29.9,37.5],[34.3,30.6],[38.7,25.6],[46.4,18.7],[53.0,18.7],[60.7,23.7],[71.6,38.5],[78.2,50.4],[93.6,81.0],[89.2,85.0],[87.0,86.0],[81.5,87.0],[69.4,87.9],[16.8,87.9],[10.2,87.0],[8.0,82.0]],"slots":[[50.2,28.4],[30.0,43.6],[70.6,43.6],[23.6,58.2],[50.3,58.2],[77.0,58.2],[18.4,71.3],[50.5,71.3],[82.6,71.3],[15.3,83.8],[49.6,83.8],[84.0,83.8]],"lights":[[46.0,21.5],[52.1,21.5],[42.2,32.1],[52.1,32.1],[62.1,32.1],[32.3,42.7],[42.9,42.7],[53.5,42.7],[64.1,42.7],[31.1,53.3],[41.8,53.3],[52.4,53.3],[63.0,53.3],[73.6,53.3],[22.1,63.9],[32.6,63.9],[43.0,63.9],[53.5,63.9],[63.9,63.9],[74.4,63.9],[21.8,74.6],[32.1,74.6],[42.4,74.6],[52.7,74.6],[63.0,74.6],[73.3,74.6],[83.6,74.6],[15.7,85.2],[24.7,85.2],[33.7,85.2],[42.8,85.2],[51.8,85.2],[60.8,85.2],[69.8,85.2],[78.8,85.2]],"topper":[50.6,8.6]}'::jsonb where id = 'pastel-dream';
update public.tree_templates set geometry = '{"aspect":1.072,"area":[[7.9,78.3],[10.9,67.4],[11.9,64.2],[17.0,53.3],[28.1,31.6],[33.2,25.1],[35.2,23.0],[42.3,16.5],[58.5,16.5],[61.5,19.7],[69.6,29.5],[71.6,32.7],[82.7,53.3],[90.8,78.3],[90.8,79.4],[89.8,82.6],[87.8,84.8],[80.7,88.0],[31.2,88.0],[11.9,85.9],[7.9,82.6]],"slots":[[49.6,26.5],[27.0,42.2],[72.4,42.2],[20.7,57.3],[49.6,57.3],[78.5,57.3],[16.2,70.9],[49.2,70.9],[82.1,70.9],[15.7,83.7],[49.0,83.7],[82.4,83.7]],"lights":[[43.4,19.3],[53.0,19.3],[39.9,30.3],[52.1,30.3],[64.2,30.3],[29.5,41.3],[41.4,41.3],[53.3,41.3],[65.2,41.3],[28.9,52.2],[40.5,52.2],[52.2,52.2],[63.8,52.2],[75.5,52.2],[19.2,63.2],[30.3,63.2],[41.4,63.2],[52.5,63.2],[63.6,63.2],[74.7,63.2],[20.1,74.2],[30.5,74.2],[40.9,74.2],[51.4,74.2],[61.8,74.2],[72.2,74.2],[82.6,74.2],[17.1,85.2],[25.7,85.2],[34.4,85.2],[43.0,85.2],[51.6,85.2],[60.2,85.2],[68.8,85.2],[77.4,85.2]],"topper":[48.9,5.5]}'::jsonb where id = 'copper-glow';
update public.tree_templates set geometry = '{"aspect":0.976,"area":[[8.5,79.6],[11.9,71.0],[28.5,31.9],[39.6,21.1],[47.4,15.7],[53.0,15.7],[60.7,21.1],[65.2,26.5],[69.6,33.0],[83.0,56.9],[85.2,62.3],[88.5,71.0],[90.7,78.6],[90.7,82.9],[85.2,86.2],[66.3,87.2],[26.3,87.2],[17.4,86.2],[10.7,85.1],[8.5,82.9]],"slots":[[49.7,25.7],[28.5,41.4],[70.3,41.4],[23.2,56.5],[50.4,56.5],[77.6,56.5],[18.3,70.1],[50.2,70.1],[82.1,70.1],[15.1,82.9],[49.6,82.9],[84.1,82.9]],"lights":[[46.0,18.5],[52.0,18.5],[40.5,29.5],[51.3,29.5],[62.0,29.5],[30.7,40.5],[41.6,40.5],[52.6,40.5],[63.6,40.5],[30.7,51.5],[41.4,51.5],[52.2,51.5],[63.0,51.5],[73.8,51.5],[22.0,62.4],[32.5,62.4],[43.0,62.4],[53.5,62.4],[64.0,62.4],[74.6,62.4],[21.7,73.4],[31.8,73.4],[42.0,73.4],[52.1,73.4],[62.3,73.4],[72.4,73.4],[82.5,73.4],[16.3,84.4],[25.1,84.4],[34.0,84.4],[42.9,84.4],[51.8,84.4],[60.7,84.4],[69.6,84.4],[78.4,84.4]],"topper":[50.0,5.4]}'::jsonb where id = 'starlit-white';
update public.tree_templates set geometry = '{"aspect":1.0,"area":[[5.9,83.4],[29.8,36.7],[38.9,23.0],[46.9,16.2],[52.6,16.2],[60.6,23.0],[65.1,28.7],[69.7,35.5],[77.7,50.3],[89.1,75.4],[91.3,82.2],[91.3,85.6],[89.1,87.9],[85.6,89.1],[76.5,91.3],[23.0,91.3],[9.3,86.8]],"slots":[[50.0,26.7],[30.3,43.2],[70.1,43.2],[23.4,59.0],[50.0,59.0],[76.6,59.0],[17.2,73.3],[49.6,73.3],[81.9,73.3],[15.9,86.8],[49.8,86.8],[83.7,86.8]],"lights":[[45.9,19.2],[51.4,19.2],[42.4,30.7],[52.1,30.7],[61.8,30.7],[32.5,42.2],[42.9,42.2],[53.3,42.2],[63.7,42.2],[31.3,53.7],[41.8,53.7],[52.2,53.7],[62.7,53.7],[73.2,53.7],[21.6,65.3],[32.0,65.3],[42.5,65.3],[52.9,65.3],[63.4,65.3],[73.9,65.3],[20.3,76.8],[30.7,76.8],[41.1,76.8],[51.5,76.8],[61.9,76.8],[72.3,76.8],[82.7,76.8],[19.9,88.3],[28.2,88.3],[36.6,88.3],[45.0,88.3],[53.4,88.3],[61.8,88.3],[70.2,88.3],[78.6,88.3]],"topper":[48.7,5.7]}'::jsonb where id = 'mint-evergreen';
update public.tree_templates set geometry = '{"aspect":1.048,"area":[[8.0,64.0],[14.1,45.8],[22.3,31.9],[35.6,17.9],[44.8,14.7],[54.0,14.7],[58.1,15.8],[68.3,21.2],[78.5,34.0],[86.7,49.0],[90.8,68.3],[90.8,69.4],[89.8,75.8],[81.6,82.2],[23.3,82.2],[15.1,79.0],[10.0,75.8],[8.0,73.7]],"slots":[[50.2,24.2],[23.1,39.0],[76.2,39.0],[17.7,53.2],[49.6,53.2],[81.5,53.2],[14.5,66.0],[49.1,66.0],[83.7,66.0],[19.6,78.2],[50.3,78.2],[80.9,78.2]],"lights":[[41.7,17.4],[52.3,17.4],[38.6,27.8],[52.7,27.8],[66.7,27.8],[26.0,38.1],[39.9,38.1],[53.9,38.1],[67.8,38.1],[26.0,48.5],[39.2,48.5],[52.4,48.5],[65.7,48.5],[78.9,48.5],[17.0,58.8],[29.0,58.8],[40.9,58.8],[52.8,58.8],[64.7,58.8],[76.7,58.8],[19.3,69.2],[30.1,69.2],[40.8,69.2],[51.5,69.2],[62.3,69.2],[73.0,69.2],[83.7,69.2],[21.9,79.5],[29.7,79.5],[37.5,79.5],[45.3,79.5],[53.1,79.5],[60.9,79.5],[68.6,79.5],[76.4,79.5]],"topper":[49.4,5.1]}'::jsonb where id = 'sakura-pink';
update public.tree_templates set geometry = '{"aspect":1.0,"area":[[8.1,81.3],[19.3,55.7],[23.7,46.8],[29.3,36.8],[38.1,23.5],[39.3,22.4],[45.9,16.8],[53.7,16.8],[60.4,21.3],[72.6,35.7],[87.0,70.2],[90.4,80.2],[90.4,82.4],[88.1,86.8],[72.6,90.2],[22.6,90.2],[15.9,87.9],[9.3,84.6]],"slots":[[50.5,27.1],[29.7,43.2],[71.7,43.2],[23.1,58.6],[50.1,58.6],[77.1,58.6],[18.0,72.6],[49.9,72.6],[81.8,72.6],[17.7,85.8],[50.1,85.8],[82.5,85.8]],"lights":[[45.4,19.8],[52.3,19.8],[42.5,31.0],[53.0,31.0],[63.5,31.0],[32.1,42.3],[43.1,42.3],[54.1,42.3],[65.1,42.3],[30.8,53.5],[41.6,53.5],[52.4,53.5],[63.1,53.5],[73.9,53.5],[21.8,64.7],[32.2,64.7],[42.7,64.7],[53.2,64.7],[63.7,64.7],[74.1,64.7],[21.2,76.0],[31.4,76.0],[41.6,76.0],[51.7,76.0],[61.9,76.0],[72.1,76.0],[82.3,76.0],[20.2,87.2],[28.4,87.2],[36.5,87.2],[44.7,87.2],[52.8,87.2],[61.0,87.2],[69.1,87.2],[77.3,87.2]],"topper":[48.8,5.6]}'::jsonb where id = 'royal-blue';
update public.tree_templates set geometry = '{"aspect":0.836,"area":[[8.2,82.0],[23.4,51.1],[39.5,18.9],[40.3,17.5],[60.4,17.5],[82.9,59.8],[91.7,78.6],[92.5,82.7],[92.5,86.7],[86.9,90.7],[85.3,91.4],[78.1,92.1],[15.4,92.1],[8.2,87.4]],"slots":[[50.5,28.0],[30.6,44.4],[70.8,44.4],[24.1,60.0],[51.0,60.0],[77.9,60.0],[18.2,74.2],[50.8,74.2],[83.4,74.2],[15.1,87.6],[49.9,87.6],[84.7,87.6]],"lights":[[43.2,20.5],[53.4,20.5],[42.2,31.9],[52.6,31.9],[63.0,31.9],[32.8,43.4],[43.4,43.4],[53.9,43.4],[64.4,43.4],[31.9,54.8],[42.5,54.8],[53.0,54.8],[63.6,54.8],[74.2,54.8],[22.4,66.2],[33.0,66.2],[43.5,66.2],[54.1,66.2],[64.6,66.2],[75.2,66.2],[21.4,77.7],[31.9,77.7],[42.4,77.7],[52.9,77.7],[63.4,77.7],[73.9,77.7],[84.4,77.7],[17.1,89.1],[26.0,89.1],[34.9,89.1],[43.8,89.1],[52.7,89.1],[61.6,89.1],[70.5,89.1],[79.4,89.1]],"topper":[49.1,5.7]}'::jsonb where id = 'classic-simple';
update public.tree_templates set geometry = '{"aspect":0.813,"area":[[4.9,79.7],[17.3,52.2],[23.9,41.4],[30.5,31.4],[39.6,18.6],[59.4,18.6],[67.7,28.0],[74.3,36.7],[86.7,60.2],[94.1,80.4],[94.1,82.4],[88.3,88.5],[86.7,89.8],[81.7,91.1],[33.8,91.1],[23.9,90.5],[17.3,89.8],[7.4,85.8],[4.9,81.1]],"slots":[[50.3,28.8],[26.4,44.7],[74.0,44.7],[19.6,59.9],[50.2,59.9],[80.7,59.9],[14.3,73.7],[49.6,73.7],[84.9,73.7],[16.3,86.8],[49.9,86.8],[83.5,86.8]],"lights":[[42.3,21.5],[53.0,21.5],[40.6,32.6],[52.9,32.6],[65.2,32.6],[29.1,43.7],[41.5,43.7],[54.0,43.7],[66.4,43.7],[28.0,54.9],[40.2,54.9],[52.4,54.9],[64.6,54.9],[76.9,54.9],[18.3,66.0],[30.0,66.0],[41.7,66.0],[53.5,66.0],[65.2,66.0],[76.9,66.0],[18.0,77.1],[29.3,77.1],[40.5,77.1],[51.7,77.1],[63.0,77.1],[74.2,77.1],[85.5,77.1],[19.5,88.2],[28.0,88.2],[36.5,88.2],[45.0,88.2],[53.6,88.2],[62.1,88.2],[70.6,88.2],[79.1,88.2]],"topper":[48.6,7.7]}'::jsonb where id = 'elegant';
update public.tree_templates set geometry = '{"aspect":0.867,"area":[[6.4,82.2],[7.9,78.2],[17.9,54.8],[38.7,18.2],[58.7,18.2],[76.4,50.8],[93.3,82.8],[93.3,87.5],[87.9,90.8],[82.5,92.8],[33.3,92.8],[14.8,92.2],[11.7,91.5],[10.2,90.8],[7.9,88.8],[6.4,86.8]],"slots":[[48.5,28.6],[27.4,45.0],[69.2,45.0],[20.7,60.7],[48.5,60.7],[76.3,60.7],[15.7,74.9],[49.2,74.9],[82.7,74.9],[14.3,88.3],[49.7,88.3],[85.1,88.3]],"lights":[[41.5,21.1],[51.7,21.1],[39.9,32.6],[50.6,32.6],[61.3,32.6],[29.8,44.0],[40.7,44.0],[51.6,44.0],[62.5,44.0],[28.3,55.5],[39.4,55.5],[50.4,55.5],[61.5,55.5],[72.5,55.5],[19.4,66.9],[30.3,66.9],[41.2,66.9],[52.1,66.9],[62.9,66.9],[73.8,66.9],[19.2,78.4],[30.0,78.4],[40.7,78.4],[51.5,78.4],[62.3,78.4],[73.1,78.4],[83.8,78.4],[15.5,89.8],[24.6,89.8],[33.7,89.8],[42.9,89.8],[52.0,89.8],[61.1,89.8],[70.3,89.8],[79.4,89.8]],"topper":[50.9,5.7]}'::jsonb where id = 'luxury-gold';
update public.tree_templates set geometry = '{"aspect":0.846,"area":[[4.5,82.1],[21.8,48.3],[37.4,19.2],[60.1,19.2],[77.3,49.6],[93.8,84.0],[91.4,87.4],[89.1,89.3],[83.6,92.0],[31.9,92.0],[16.3,91.3],[12.4,90.0],[8.5,88.0],[7.7,87.4]],"slots":[[48.9,29.4],[27.5,45.4],[70.8,45.4],[20.8,60.7],[49.0,60.7],[77.2,60.7],[14.9,74.5],[48.8,74.5],[82.7,74.5],[14.6,87.6],[49.5,87.6],[84.4,87.6]],"lights":[[40.9,22.1],[52.2,22.1],[39.9,33.3],[51.2,33.3],[62.6,33.3],[29.8,44.4],[41.2,44.4],[52.5,44.4],[63.9,44.4],[28.9,55.6],[40.1,55.6],[51.3,55.6],[62.6,55.6],[73.8,55.6],[19.1,66.8],[30.2,66.8],[41.2,66.8],[52.2,66.8],[63.3,66.8],[74.3,66.8],[18.2,77.9],[29.1,77.9],[40.0,77.9],[50.9,77.9],[61.8,77.9],[72.7,77.9],[83.6,77.9],[16.8,89.1],[25.8,89.1],[34.7,89.1],[43.7,89.1],[52.6,89.1],[61.6,89.1],[70.6,89.1],[79.5,89.1]],"topper":[49.1,7.7]}'::jsonb where id = 'romantic-pink';
update public.tree_templates set geometry = '{"aspect":0.864,"area":[[5.1,76.9],[8.2,67.4],[24.8,34.7],[26.4,31.9],[37.5,19.0],[39.0,18.3],[58.0,18.3],[61.9,21.0],[64.3,23.1],[76.9,38.8],[84.8,51.7],[86.4,54.4],[94.3,74.2],[94.3,81.0],[90.3,86.5],[86.4,91.3],[84.0,91.9],[45.3,91.9],[19.3,91.3],[16.1,90.6],[9.8,88.5],[5.1,85.8]],"slots":[[49.0,28.6],[24.6,44.8],[75.7,44.8],[18.0,60.3],[50.3,60.3],[82.6,60.3],[13.0,74.3],[50.1,74.3],[87.2,74.3],[14.6,87.5],[48.8,87.5],[83.0,87.5]],"lights":[[40.7,21.3],[52.4,21.3],[38.1,32.5],[51.7,32.5],[65.3,32.5],[27.3,43.8],[40.7,43.8],[54.1,43.8],[67.6,43.8],[27.1,55.1],[40.1,55.1],[53.2,55.1],[66.2,55.1],[79.2,55.1],[16.4,66.4],[28.8,66.4],[41.3,66.4],[53.7,66.4],[66.1,66.4],[78.6,66.4],[17.3,77.7],[28.9,77.7],[40.4,77.7],[52.0,77.7],[63.6,77.7],[75.1,77.7],[86.7,77.7],[17.4,89.0],[26.1,89.0],[34.9,89.0],[43.6,89.0],[52.4,89.0],[61.1,89.0],[69.9,89.0],[78.6,89.0]],"topper":[49.6,7.9]}'::jsonb where id = 'ice-crystal';
update public.tree_templates set geometry = '{"aspect":0.847,"area":[[7.2,82.9],[10.4,73.3],[13.6,64.3],[38.0,17.6],[58.2,17.6],[80.9,57.5],[88.2,71.2],[91.5,84.9],[91.5,85.6],[89.0,88.4],[84.2,91.8],[22.6,91.8],[14.5,91.1],[11.2,89.7],[7.2,87.0]],"slots":[[48.4,28.0],[28.0,44.3],[69.5,44.3],[21.2,59.9],[49.1,59.9],[76.9,59.9],[16.4,74.0],[49.5,74.0],[82.6,74.0],[14.3,87.3],[48.8,87.3],[83.4,87.3]],"lights":[[41.0,20.6],[51.3,20.6],[39.9,31.9],[50.6,31.9],[61.2,31.9],[30.3,43.3],[41.1,43.3],[52.0,43.3],[62.8,43.3],[29.3,54.7],[40.2,54.7],[51.2,54.7],[62.2,54.7],[73.1,54.7],[19.7,66.1],[30.7,66.1],[41.6,66.1],[52.5,66.1],[63.5,66.1],[74.4,66.1],[20.1,77.5],[30.5,77.5],[41.0,77.5],[51.4,77.5],[61.9,77.5],[72.4,77.5],[82.8,77.5],[16.1,88.8],[25.0,88.8],[34.0,88.8],[42.9,88.8],[51.8,88.8],[60.7,88.8],[69.6,88.8],[78.6,88.8]],"topper":[47.7,5.6]}'::jsonb where id = 'candy-festive';
update public.tree_templates set geometry = '{"aspect":0.809,"area":[[6.9,78.4],[15.4,57.8],[16.2,56.4],[40.0,18.6],[62.1,18.6],[63.8,20.7],[72.3,32.4],[93.5,64.7],[93.5,88.0],[88.4,90.8],[24.7,90.8],[14.5,89.4],[11.1,88.0],[6.9,84.6]],"slots":[[51.6,28.7],[28.2,44.6],[75.8,44.6],[20.6,59.8],[52.4,59.8],[84.2,59.8],[15.7,73.5],[51.2,73.5],[86.7,73.5],[15.9,86.5],[51.3,86.5],[86.8,86.5]],"lights":[[43.3,21.5],[54.7,21.5],[42.1,32.6],[54.3,32.6],[66.5,32.6],[30.8,43.7],[43.3,43.7],[55.7,43.7],[68.1,43.7],[29.5,54.7],[42.1,54.7],[54.7,54.7],[67.2,54.7],[79.8,54.7],[19.7,65.8],[31.9,65.8],[44.2,65.8],[56.5,65.8],[68.8,65.8],[81.0,65.8],[19.3,76.8],[30.5,76.8],[41.6,76.8],[52.8,76.8],[63.9,76.8],[75.0,76.8],[86.2,76.8],[17.6,87.9],[26.9,87.9],[36.3,87.9],[45.7,87.9],[55.1,87.9],[64.4,87.9],[73.8,87.9],[83.2,87.9]],"topper":[54.2,7.8]}'::jsonb where id = 'vintage-red';
update public.tree_templates set geometry = '{"aspect":1.008,"area":[[19.2,76.1],[22.6,64.4],[32.1,41.7],[44.4,19.1],[45.7,17.0],[64.8,17.0],[82.6,48.6],[86.0,54.8],[90.1,65.8],[94.8,81.6],[94.8,85.0],[90.1,89.8],[81.9,92.6],[44.4,92.6],[35.5,91.9],[26.0,90.5],[19.8,88.4],[19.2,87.8]],"slots":[[55.3,27.6],[35.0,44.2],[76.2,44.2],[29.5,60.1],[56.2,60.1],[82.9,60.1],[25.5,74.4],[56.2,74.4],[86.8,74.4],[25.2,88.0],[55.6,88.0],[86.0,88.0]],"lights":[[48.2,20.0],[58.2,20.0],[46.9,31.6],[57.4,31.6],[67.9,31.6],[37.2,43.2],[48.0,43.2],[58.7,43.2],[69.5,43.2],[37.0,54.8],[47.7,54.8],[58.4,54.8],[69.1,54.8],[79.9,54.8],[28.3,66.4],[38.6,66.4],[48.9,66.4],[59.2,66.4],[69.5,66.4],[79.8,66.4],[29.4,78.0],[39.1,78.0],[48.7,78.0],[58.4,78.0],[68.1,78.0],[77.7,78.0],[87.4,78.0],[28.5,89.5],[36.1,89.5],[43.7,89.5],[51.4,89.5],[59.0,89.5],[66.7,89.5],[74.3,89.5],[81.9,89.5]],"topper":[55.7,5.7]}'::jsonb where id = 'rainbow-glow';

-- ====================================================================
-- 20261209001200_placements_switchover.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0012 · Switch trees to placed decorations
--   * existing starter decorations become tree_decorations at the design's slots
--   * publish_tree places starter decorations from the design's geometry
--   * get_public_tree returns the full config document
--   * the old starter_decorations column is removed
-- =============================================================================

-- ---------- Move existing data -------------------------------------------------
insert into public.tree_decorations (tree_id, decoration_id, x, y, scale, layer, z)
select s.tree_id, s.id, s.pt[1], s.pt[2], s.default_scale, 'front', (s.ord - 1)::smallint
  from (
    select c.tree_id, x.id, x.ord, d.default_scale, d.kind,
           row_number() over (partition by c.tree_id, d.kind order by x.ord) as rn,
           case when d.kind = 'topper'
                then array[(tt.geometry->'topper'->>0)::numeric, (tt.geometry->'topper'->>1)::numeric]
                else array[
                  (tt.geometry->'slots'->((row_number() over (partition by c.tree_id, d.kind order by x.ord) - 1)
                     % jsonb_array_length(tt.geometry->'slots'))::int->>0)::numeric,
                  (tt.geometry->'slots'->((row_number() over (partition by c.tree_id, d.kind order by x.ord) - 1)
                     % jsonb_array_length(tt.geometry->'slots'))::int->>1)::numeric]
           end as pt
      from public.tree_customizations c
      join public.trees t on t.id = c.tree_id
      join public.tree_templates tt on tt.id = t.template_id
      cross join lateral unnest(c.starter_decorations) with ordinality as x(id, ord)
      join public.decorations d on d.id = x.id
  ) s
 where not (s.kind = 'topper' and s.rn > 1);

-- every existing tree starts with version 1 in its history
insert into public.tree_customization_versions (tree_id, version, config)
select c.tree_id, c.version, public.tree_config(c.tree_id) from public.tree_customizations c;

-- ---------- publish_tree: starter decorations → placements ------------------------
create or replace function public.publish_tree(
  p_request_id          uuid,
  p_username            text,
  p_display_name        text,
  p_owner_name          text,
  p_title               text,
  p_template_id         text,
  p_background_id       text,
  p_music_track_id      text,
  p_lights_enabled      boolean,
  p_starter_decorations text[],
  p_reveal_at           timestamptz
)
returns table (tree_id uuid, slug text, created boolean)
language plpgsql volatile security definer
set search_path = ''
as $$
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
  if p_reveal_at is null or p_reveal_at <= now() or p_reveal_at > now() + interval '400 days' then
    raise exception using errcode = 'P0001', message = 'INVALID_REVEAL_DATE';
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

  insert into public.trees (owner_id, template_id, title, owner_name, reveal_at, creation_request_id)
  values (v_uid, p_template_id, trim(p_title), trim(p_owner_name), p_reveal_at, p_request_id)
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
$$;

-- ---------- get_public_tree: return the config document ------------------------------
drop function public.get_public_tree(text);
create function public.get_public_tree(p_slug text)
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
         (select count(*)::int from public.wishes w where w.tree_id = t.id and w.status = 'visible'),
         greatest(1, ceil(t.wish_count::numeric / public.wishes_per_page())::int),
         c.background_id, c.music_track_id, c.lights_enabled, c.music_autoplay,
         public.tree_config(t.id), c.settings,
         coalesce(t.owner_id = (select auth.uid()), false),
         t.created_at
    from public.trees t
    join public.tree_customizations c on c.tree_id = t.id
    join public.profiles p on p.id = t.owner_id
   where t.slug = p_slug
$$;

revoke execute on function public.get_public_tree(text) from public;
grant  execute on function public.get_public_tree(text) to anon, authenticated;

-- ---------- Remove the old column ------------------------------------------------------
drop trigger validate_starter_decorations on public.tree_customizations;
drop function public.validate_starter_decorations();
alter table public.tree_customizations drop column starter_decorations;

-- ====================================================================
-- 20261209001300_public_tree_urls.sql
-- ====================================================================

-- =============================================================================
-- Public tree URLs: /tree/{username} and /tree/{username}/{tree}
--
-- resolve_public_tree(username, slug) maps a public URL to a tree:
--   * slug null  → the owner's most recently published tree
--   * slug given → that tree, only if it belongs to that username
-- Usernames match case-insensitively; the canonical (stored) username is
-- returned so the app can redirect to one canonical URL.
-- Returns no row when nothing matches (the page then shows "not found").
-- Callable by everyone, signed out included: it exposes only what the URL
-- already says (username + public tree id).
-- =============================================================================

create function public.resolve_public_tree(p_username text, p_slug text default null)
returns table (username text, slug text)
language sql stable security definer
set search_path = ''
as $$
  select p.username, t.slug
    from public.profiles p
    join public.trees t on t.owner_id = p.id
   where p.username = lower(trim(p_username))
     and (p_slug is null or t.slug = p_slug)
   order by t.created_at desc, t.id
   limit 1
$$;

revoke execute on function public.resolve_public_tree(text, text) from public;
grant execute on function public.resolve_public_tree(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Retired catalog items stay readable.
-- A design, background, decoration, music track or wish card that is retired
-- (is_active = false) must keep rendering on the trees and wishes that already
-- use it. Catalog rows are public metadata about public artwork, so everyone may
-- read every row; the pickers filter on is_active, and every write path
-- (publish_tree, save_tree_customization, create_wish) still rejects retired items.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['tree_templates','backgrounds','decorations','wish_designs','music_tracks'] loop
    execute format('drop policy "catalog: anyone reads active items" on public.%I', t);
    execute format('create policy "catalog: anyone reads the catalog" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- ====================================================================
-- 20261209001400_wish_system.sql
-- ====================================================================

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

-- ====================================================================
-- 20261209001500_music_and_sharing.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0015 · Music: playlists and listener preferences
--
-- playlists / playlist_tracks   catalog data like music_tracks: everyone reads,
--                               nobody writes from the app (edit with SQL / the
--                               dashboard). A playlist only lists tracks from the
--                               catalog, which holds only Everwish's own music.
-- profiles.music_preferences    a signed-in listener's settings (volume, mute,
--                               loop, autoplay, sound effects, crossfade), so they
--                               follow them across devices. Validated here.
-- =============================================================================

create table public.playlists (
  id           text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null check (char_length(name) between 1 and 60),
  description  text check (char_length(description) <= 200),
  is_active    boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.playlist_tracks (
  playlist_id  text not null references public.playlists (id) on update cascade on delete cascade,
  track_id     text not null references public.music_tracks (id) on update cascade on delete cascade,
  position     int not null check (position >= 0),
  primary key (playlist_id, track_id),
  constraint playlist_tracks_position_key unique (playlist_id, position)
);
create index playlist_tracks_track_idx on public.playlist_tracks (track_id);

create trigger set_updated_at before update on public.playlists
  for each row execute function public.set_updated_at();

alter table public.playlists       enable row level security;
alter table public.playlist_tracks enable row level security;
create policy "catalog: anyone reads the catalog" on public.playlists       for select to anon, authenticated using (true);
create policy "catalog: anyone reads the catalog" on public.playlist_tracks for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.playlists, public.playlist_tracks from anon, authenticated;

-- Starter playlists, built from the five catalog tracks. Rename or regroup freely.
insert into public.playlists (id, name, description, sort_order) values
  ('everwish-favourites', 'Everwish Favourites', 'Every Everwish track',             1),
  ('cozy-evening',        'Cozy Evening',        'Warm and quiet, for reading wishes', 2),
  ('magical-night',       'Magical Night',       'Sparkling and festive',             3);

insert into public.playlist_tracks (playlist_id, track_id, position) values
  ('everwish-favourites', 'everwish-theme',    0),
  ('everwish-favourites', 'winter-night',      1),
  ('everwish-favourites', 'cozy-fireplace',    2),
  ('everwish-favourites', 'magical-christmas', 3),
  ('everwish-favourites', 'soft-piano-wish',   4),
  ('cozy-evening',        'cozy-fireplace',    0),
  ('cozy-evening',        'soft-piano-wish',   1),
  ('cozy-evening',        'winter-night',      2),
  ('magical-night',       'magical-christmas', 0),
  ('magical-night',       'everwish-theme',    1),
  ('magical-night',       'winter-night',      2);

-- ---------- Listener preferences --------------------------------------------------------
create function public.is_valid_music_preferences(p jsonb)
returns boolean language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (select 1 from jsonb_object_keys(p) k
                      where k not in ('volume', 'muted', 'loop', 'autoplay', 'sfx', 'crossfade', 'updatedAt'))
     and (not p ? 'volume'    or (jsonb_typeof(p -> 'volume') = 'number' and (p ->> 'volume')::numeric between 0 and 1))
     and (not p ? 'muted'     or jsonb_typeof(p -> 'muted') = 'boolean')
     and (not p ? 'autoplay'  or jsonb_typeof(p -> 'autoplay') = 'boolean')
     and (not p ? 'sfx'       or jsonb_typeof(p -> 'sfx') = 'boolean')
     and (not p ? 'crossfade' or jsonb_typeof(p -> 'crossfade') = 'boolean')
     and (not p ? 'loop'      or p ->> 'loop' in ('off', 'all', 'one'))
     and (not p ? 'updatedAt' or (jsonb_typeof(p -> 'updatedAt') = 'number' and (p ->> 'updatedAt')::numeric >= 0))
$$;
revoke execute on function public.is_valid_music_preferences(jsonb) from public, anon;
grant  execute on function public.is_valid_music_preferences(jsonb) to authenticated;   -- used by the column check

alter table public.profiles
  add column music_preferences jsonb not null default '{}'::jsonb
    constraint profiles_music_preferences_valid check (public.is_valid_music_preferences(music_preferences));

-- Users may now also change their own music preferences (RLS: own row only).
grant update (music_preferences) on public.profiles to authenticated;

-- ====================================================================
-- 20261209001600_christmas_reveal.sql
-- ====================================================================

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

-- ====================================================================
-- 20261209001700_moderator_role.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0017 · Moderator role
-- Its own migration: a new enum value can only be used after it is committed.
--   user       everyone
--   moderator  admin dashboard: overview, wish moderation, reports, spam monitoring
--   admin      everything a moderator does, plus user and tree management
-- =============================================================================
alter type public.user_role add value if not exists 'moderator' before 'admin';

-- ====================================================================
-- 20261209001800_fans_notifications_admin.sql
-- ====================================================================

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

-- ====================================================================
-- 20261211000100_christmas_carols.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0019 · Christmas carols
--
-- Four traditional carols, arranged and synthesized by Everwish
-- (scripts/compose-music.py). The melodies are in the public domain; the
-- recordings are Everwish's own. Files are in public/audio/.
-- Also fills in the length of every track, so the track list shows durations
-- before a song loads.
-- =============================================================================

insert into public.music_tracks (id, title, mp3_path, ogg_path, duration_sec, sort_order) values
  ('jingle-bells',                  'Jingle Bells',                  '/audio/jingle_bells.mp3',                  '/audio/jingle_bells.ogg',                  120, 6),
  ('silent-night',                  'Silent Night',                  '/audio/silent_night.mp3',                  '/audio/silent_night.ogg',                  103, 7),
  ('we-wish-you-a-merry-christmas', 'We Wish You a Merry Christmas', '/audio/we_wish_you_a_merry_christmas.mp3', '/audio/we_wish_you_a_merry_christmas.ogg', 84, 8),
  ('deck-the-halls',                'Deck the Halls',                '/audio/deck_the_halls.mp3',                '/audio/deck_the_halls.ogg',                99, 9);

update public.music_tracks set duration_sec = d.sec
  from (values ('everwish-theme', 91), ('winter-night', 120), ('cozy-fireplace', 104),
               ('magical-christmas', 74), ('soft-piano-wish', 113)) as d(id, sec)
 where music_tracks.id = d.id;

insert into public.playlists (id, name, description, sort_order) values
  ('christmas-carols', 'Christmas Carols', 'Classic carols, arranged for Everwish', 4);

insert into public.playlist_tracks (playlist_id, track_id, position) values
  ('christmas-carols',    'jingle-bells',                  0),
  ('christmas-carols',    'deck-the-halls',                1),
  ('christmas-carols',    'we-wish-you-a-merry-christmas', 2),
  ('christmas-carols',    'silent-night',                  3),
  ('everwish-favourites', 'jingle-bells',                  5),
  ('everwish-favourites', 'silent-night',                  6),
  ('everwish-favourites', 'we-wish-you-a-merry-christmas', 7),
  ('everwish-favourites', 'deck-the-halls',                8),
  ('magical-night',       'jingle-bells',                  3);

-- ====================================================================
-- 20261211000200_new_backgrounds.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0020 · New backgrounds
--
-- Five new scene images replace the background catalog. Four keep the IDs of
-- the scenes they replace (the files in public/assets/backgrounds/ changed);
-- Snowy Forest, Mountain Night and Frosty Lake are removed. Trees, and saved
-- versions, that used a removed background move to the closest new one.
-- =============================================================================

create temporary table background_moves (old_id text primary key, new_id text not null) on commit drop;
insert into background_moves values
  ('snowy-forest',   'starry-forest'),
  ('mountain-night', 'snowy-cabin-night'),
  ('frosty-lake',    'aurora-sky');

update public.tree_customizations c
   set background_id = m.new_id
  from background_moves m
 where c.background_id = m.old_id;

update public.tree_customization_versions v
   set config = jsonb_set(v.config, '{backgroundId}', to_jsonb(m.new_id))
  from background_moves m
 where v.config->>'backgroundId' = m.old_id;

delete from public.backgrounds where id in (select old_id from background_moves);

update public.backgrounds b
   set name = n.name, sort_order = n.sort_order, is_active = true
  from (values
    ('aurora-sky',        'Aurora Sky',        1),
    ('cozy-fireplace',    'Cozy Fireplace',    2),
    ('snowy-cabin-night', 'Snowy Cabin Night', 3),
    ('starry-forest',     'Starry Forest',     4),
    ('winter-village',    'Winter Village',    5)
  ) as n(id, name, sort_order)
 where b.id = n.id;

-- ====================================================================
-- 20261211000300_new_tree_designs.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0021 · New tree designs
--
-- Nine new tree illustrations (public/assets/tree-designs/, cut out from the owner's
-- images) replace all 23 designs cut from the asset sheet, including the themed
-- variations. Five keep the IDs of the designs they replace; the rest are
-- removed. Trees, saved versions and wizard drafts that used a removed design
-- move to the closest new one. Placement geometry for every new design is
-- generated by scripts/compute-tree-geometry.py (at the end of this file).
-- =============================================================================

insert into public.tree_templates (id, name, category, image_path, sort_order) values
  ('fresh-pine',  'Fresh Pine',  'classic', '/assets/tree-designs/fresh-pine.png',  3),
  ('forest-pine', 'Forest Pine', 'classic', '/assets/tree-designs/forest-pine.png', 4),
  ('pink-pine',   'Pink Pine',   'classic', '/assets/tree-designs/pink-pine.png',   8);

update public.tree_templates t
   set name = n.name, category = 'classic', image_path = n.image_path, sort_order = n.sort_order, is_active = true
  from (values
    ('classic-pine',  'Classic Pine',  '/assets/tree-designs/classic-pine.png',  1),
    ('snowy-pine',    'Snowy Pine',    '/assets/tree-designs/snowy-pine.png',    2),
    ('golden-luxe',   'Golden Luxe',   '/assets/tree-designs/golden-luxe.png',   5),
    ('velvet-red',    'Velvet Red',    '/assets/tree-designs/velvet-red.png',    6),
    ('peppermint',    'Peppermint',    '/assets/tree-designs/peppermint.png',    7),
    ('lavender-glow', 'Lavender Glow', '/assets/tree-designs/lavender-glow.png', 9)
  ) as n(id, name, image_path, sort_order)
 where t.id = n.id;

create temporary table design_moves (old_id text primary key, new_id text not null) on commit drop;
insert into design_moves values
  ('emerald-frost',  'forest-pine'),
  ('mint-evergreen', 'fresh-pine'),
  ('classic-simple', 'classic-pine'),
  ('elegant',        'forest-pine'),
  ('starlit-white',  'snowy-pine'),
  ('ice-crystal',    'snowy-pine'),
  ('aurora-blue',    'snowy-pine'),
  ('royal-blue',     'snowy-pine'),
  ('cherry-blossom', 'pink-pine'),
  ('pastel-dream',   'pink-pine'),
  ('sakura-pink',    'pink-pine'),
  ('romantic-pink',  'pink-pine'),
  ('copper-glow',    'golden-luxe'),
  ('luxury-gold',    'golden-luxe'),
  ('candy-festive',  'peppermint'),
  ('vintage-red',    'velvet-red'),
  ('rainbow-glow',   'lavender-glow');

update public.trees t set template_id = m.new_id
  from design_moves m where t.template_id = m.old_id;

update public.tree_customization_versions v
   set config = jsonb_set(v.config, '{templateId}', to_jsonb(m.new_id))
  from design_moves m where v.config->>'templateId' = m.old_id;

update public.tree_drafts d
   set data = jsonb_set(d.data, '{templateId}', to_jsonb(m.new_id))
  from design_moves m where d.data->>'templateId' = m.old_id;

delete from public.tree_templates where id in (select old_id from design_moves);


update public.tree_templates set geometry = '{"aspect":0.807,"area":[[4.6,74.9],[8.1,64.9],[23.2,35.4],[28.5,27.5],[33.8,20.4],[39.1,16.9],[60.0,16.9],[64.5,20.1],[71.5,30.0],[81.0,44.6],[90.6,66.0],[94.5,76.5],[94.5,77.6],[93.9,85.0],[92.8,85.8],[87.0,89.5],[85.4,90.0],[85.1,90.1],[72.6,91.2],[25.1,91.2],[15.2,90.1],[14.0,90.0],[8.9,87.4],[6.7,86.3],[6.1,85.9],[5.4,85.3],[5.2,84.7],[4.6,75.7]],"slots":[[49.1,27.3],[23.9,43.6],[75.5,43.6],[17.1,59.3],[49.3,59.3],[81.5,59.3],[12.2,73.4],[49.3,73.4],[86.3,73.4],[14.3,86.8],[49.4,86.8],[84.6,86.8]],"lights":[[40.3,19.9],[53.3,19.9],[38.1,31.3],[51.9,31.3],[65.6,31.3],[26.6,42.7],[40.1,42.7],[53.7,42.7],[67.2,42.7],[26.2,54.1],[39.1,54.1],[52.1,54.1],[65.0,54.1],[77.9,54.1],[15.6,65.5],[28.0,65.5],[40.5,65.5],[52.9,65.5],[65.3,65.5],[77.8,65.5],[17.0,76.9],[28.7,76.9],[40.3,76.9],[52.0,76.9],[63.6,76.9],[75.2,76.9],[86.9,76.9],[16.8,88.3],[25.7,88.3],[34.6,88.3],[43.5,88.3],[52.4,88.3],[61.3,88.3],[70.2,88.3],[79.1,88.3]],"topper":[50.1,5.6]}'::jsonb where id = 'classic-pine';
update public.tree_templates set geometry = '{"aspect":0.743,"area":[[4.9,79.5],[9.1,66.2],[13.4,55.3],[25.0,32.9],[25.3,32.5],[30.5,25.6],[38.7,16.4],[59.3,16.4],[64.4,20.1],[64.9,20.4],[72.7,30.5],[78.4,38.3],[86.2,54.3],[90.5,63.5],[94.8,79.7],[94.8,80.3],[92.8,86.5],[90.9,87.5],[79.8,90.9],[76.1,91.5],[34.5,91.5],[23.3,91.2],[6.6,87.8],[6.5,87.6],[5.9,86.3],[4.9,80.2]],"slots":[[49.7,26.9],[24.4,43.4],[76.0,43.4],[18.0,59.2],[50.2,59.2],[82.4,59.2],[13.7,73.5],[50.0,73.5],[86.3,73.5],[13.1,87.0],[49.0,87.0],[85.0,87.0]],"lights":[[41.3,19.4],[53.3,19.4],[38.7,30.9],[52.5,30.9],[66.3,30.9],[27.2,42.4],[40.8,42.4],[54.3,42.4],[67.9,42.4],[26.7,54.0],[39.7,54.0],[52.6,54.0],[65.6,54.0],[78.6,54.0],[17.0,65.5],[29.3,65.5],[41.6,65.5],[53.9,65.5],[66.2,65.5],[78.5,65.5],[17.8,77.0],[29.3,77.0],[40.7,77.0],[52.2,77.0],[63.6,77.0],[75.1,77.0],[86.5,77.0],[16.5,88.5],[25.3,88.5],[34.0,88.5],[42.8,88.5],[51.6,88.5],[60.3,88.5],[69.1,88.5],[77.8,88.5]],"topper":[49.9,5.7]}'::jsonb where id = 'snowy-pine';
update public.tree_templates set geometry = '{"aspect":0.764,"area":[[4.9,77.4],[7.6,66.4],[17.5,47.2],[25.9,31.0],[31.1,24.4],[36.0,18.6],[36.4,18.2],[43.4,15.7],[56.0,15.7],[60.7,16.0],[61.3,16.1],[62.2,16.3],[62.7,16.5],[69.2,24.9],[77.0,37.2],[81.9,46.0],[91.7,66.4],[94.7,75.7],[94.7,75.9],[92.7,84.9],[83.4,88.4],[82.6,88.5],[72.4,89.2],[64.2,89.5],[30.9,89.5],[20.5,88.9],[18.4,88.7],[7.4,85.7],[6.9,85.5],[6.7,85.4],[4.9,77.6]],"slots":[[49.9,26.0],[24.8,42.3],[75.0,42.3],[18.1,57.8],[49.8,57.8],[81.5,57.8],[13.2,71.8],[49.8,71.8],[86.5,71.8],[13.5,85.1],[49.5,85.1],[85.5,85.1]],"lights":[[41.4,18.7],[53.9,18.7],[38.7,30.0],[52.3,30.0],[65.8,30.0],[27.5,41.3],[40.7,41.3],[53.9,41.3],[67.0,41.3],[27.0,52.6],[39.7,52.6],[52.4,52.6],[65.1,52.6],[77.8,52.6],[16.4,63.9],[28.7,63.9],[41.0,63.9],[53.4,63.9],[65.7,63.9],[78.0,63.9],[17.6,75.2],[29.2,75.2],[40.7,75.2],[52.3,75.2],[63.8,75.2],[75.4,75.2],[87.0,75.2],[16.7,86.6],[25.6,86.6],[34.4,86.6],[43.3,86.6],[52.1,86.6],[60.9,86.6],[69.8,86.6],[78.6,86.6]],"topper":[50.5,5.6]}'::jsonb where id = 'lavender-glow';
update public.tree_templates set geometry = '{"aspect":0.78,"area":[[4.9,80.6],[10.7,64.1],[20.4,44.1],[27.8,29.8],[34.9,20.2],[41.7,16.7],[59.5,16.7],[64.0,20.0],[76.9,39.4],[77.0,39.6],[84.0,54.9],[92.0,74.0],[94.8,81.6],[94.8,82.1],[86.2,88.1],[85.5,88.4],[74.4,90.2],[64.2,91.3],[28.1,91.3],[15.1,89.1],[14.4,88.9],[13.5,88.4],[13.4,88.4],[4.9,80.8]],"slots":[[49.3,27.2],[25.3,43.6],[74.2,43.6],[18.9,59.2],[49.4,59.2],[80.0,59.2],[14.2,73.4],[49.6,73.4],[85.0,73.4],[17.8,86.8],[49.8,86.8],[81.8,86.8]],"lights":[[41.3,19.7],[53.4,19.7],[38.7,31.1],[51.9,31.1],[65.1,31.1],[27.9,42.6],[40.8,42.6],[53.6,42.6],[66.5,42.6],[27.5,54.0],[39.8,54.0],[52.0,54.0],[64.3,54.0],[76.6,54.0],[17.5,65.5],[29.3,65.5],[41.1,65.5],[52.9,65.5],[64.7,65.5],[76.5,65.5],[18.1,76.9],[29.4,76.9],[40.7,76.9],[51.9,76.9],[63.2,76.9],[74.4,76.9],[85.7,76.9],[19.1,88.3],[27.3,88.3],[35.5,88.3],[43.8,88.3],[52.0,88.3],[60.2,88.3],[68.4,88.3],[76.6,88.3]],"topper":[49.5,5.7]}'::jsonb where id = 'peppermint';
update public.tree_templates set geometry = '{"aspect":0.74,"area":[[5.5,76.0],[13.3,59.0],[18.1,49.4],[24.6,38.2],[33.2,25.1],[37.6,19.2],[41.5,16.2],[58.6,16.2],[62.2,17.6],[62.3,17.7],[66.7,23.0],[82.0,47.7],[87.6,59.0],[91.5,67.9],[95.4,77.5],[95.4,78.1],[91.7,83.7],[90.5,84.9],[90.4,85.0],[82.8,88.8],[82.1,88.9],[79.4,89.0],[69.0,89.5],[30.4,89.5],[18.3,88.5],[10.0,84.6],[9.9,84.5],[5.5,76.3]],"slots":[[50.6,26.5],[26.6,42.6],[74.3,42.6],[19.6,58.0],[50.4,58.0],[81.2,58.0],[14.2,71.9],[50.2,71.9],[86.2,71.9],[17.3,85.1],[50.6,85.1],[83.8,85.1]],"lights":[[42.6,19.2],[54.0,19.2],[40.6,30.4],[53.0,30.4],[65.3,30.4],[29.2,41.6],[41.7,41.6],[54.1,41.6],[66.6,41.6],[28.3,52.9],[40.6,52.9],[52.9,52.9],[65.2,52.9],[77.5,52.9],[18.2,64.1],[30.1,64.1],[42.0,64.1],[53.9,64.1],[65.8,64.1],[77.7,64.1],[18.0,75.3],[29.4,75.3],[40.9,75.3],[52.4,75.3],[63.9,75.3],[75.4,75.3],[86.9,75.3],[19.9,86.6],[28.2,86.6],[36.6,86.6],[44.9,86.6],[53.2,86.6],[61.5,86.6],[69.8,86.6],[78.1,86.6]],"topper":[50.0,5.6]}'::jsonb where id = 'golden-luxe';
update public.tree_templates set geometry = '{"aspect":0.819,"area":[[5.0,82.3],[7.7,71.5],[8.9,68.5],[17.0,50.9],[21.6,42.4],[29.8,28.0],[37.4,17.0],[61.7,17.0],[73.3,33.7],[78.5,43.3],[82.6,51.3],[91.5,69.9],[94.9,82.2],[94.9,82.3],[90.5,85.6],[83.5,89.5],[82.9,89.8],[78.2,90.4],[70.2,91.3],[61.9,91.4],[25.7,91.4],[18.2,89.8],[17.4,89.5],[9.9,86.8],[5.0,82.6]],"slots":[[49.6,27.5],[25.5,43.8],[74.1,43.8],[19.0,59.4],[49.8,59.4],[80.6,59.4],[14.0,73.5],[49.9,73.5],[85.7,73.5],[16.5,86.9],[49.2,86.9],[81.9,86.9]],"lights":[[40.9,20.0],[53.3,20.0],[39.4,31.4],[52.4,31.4],[65.4,31.4],[28.1,42.8],[40.9,42.8],[53.6,42.8],[66.4,42.8],[27.5,54.2],[39.8,54.2],[52.2,54.2],[64.5,54.2],[76.9,54.2],[17.6,65.6],[29.6,65.6],[41.5,65.6],[53.4,65.6],[65.4,65.6],[77.3,65.6],[18.3,77.0],[29.6,77.0],[40.9,77.0],[52.1,77.0],[63.4,77.0],[74.7,77.0],[86.0,77.0],[20.1,88.4],[28.1,88.4],[36.2,88.4],[44.3,88.4],[52.3,88.4],[60.4,88.4],[68.5,88.4],[76.5,88.4]],"topper":[49.9,5.6]}'::jsonb where id = 'velvet-red';
update public.tree_templates set geometry = '{"aspect":0.838,"area":[[5.0,83.7],[6.0,74.0],[10.2,63.2],[24.7,35.4],[29.2,28.1],[38.9,17.0],[39.3,16.6],[39.8,16.5],[44.2,16.2],[56.7,16.2],[61.0,16.9],[61.2,17.0],[61.7,17.3],[72.0,27.9],[76.6,35.1],[89.1,62.2],[91.8,70.6],[94.9,83.5],[94.9,83.7],[94.0,84.5],[93.9,84.6],[84.9,89.3],[84.0,89.6],[72.0,91.1],[40.2,91.1],[26.3,90.9],[16.4,89.5],[15.4,89.2],[6.4,85.0],[5.8,84.7],[5.0,83.8]],"slots":[[50.6,26.7],[25.5,43.2],[75.6,43.2],[18.5,58.9],[50.0,58.9],[81.6,58.9],[13.3,73.2],[49.4,73.2],[85.5,73.2],[16.3,86.6],[49.9,86.6],[83.6,86.6]],"lights":[[42.1,19.2],[53.8,19.2],[39.8,30.7],[53.5,30.7],[67.1,30.7],[28.2,42.2],[41.3,42.2],[54.5,42.2],[67.7,42.2],[27.5,53.7],[40.1,53.7],[52.7,53.7],[65.3,53.7],[77.9,53.7],[16.9,65.2],[29.1,65.2],[41.2,65.2],[53.4,65.2],[65.5,65.2],[77.7,65.2],[17.8,76.7],[29.1,76.7],[40.4,76.7],[51.7,76.7],[63.1,76.7],[74.4,76.7],[85.7,76.7],[19.1,88.1],[27.5,88.1],[35.9,88.1],[44.3,88.1],[52.7,88.1],[61.1,88.1],[69.5,88.1],[77.9,88.1]],"topper":[50.5,5.7]}'::jsonb where id = 'fresh-pine';
update public.tree_templates set geometry = '{"aspect":0.82,"area":[[4.7,77.0],[7.7,67.4],[15.7,49.7],[19.3,42.7],[23.9,34.7],[24.2,34.3],[28.3,28.0],[35.8,18.5],[35.9,18.4],[40.4,15.5],[56.3,15.5],[58.5,15.8],[58.8,15.8],[59.1,15.9],[62.8,17.9],[63.2,18.3],[71.3,28.4],[76.0,35.0],[80.0,43.2],[84.3,51.9],[92.0,67.9],[94.6,77.1],[94.6,77.9],[90.0,85.1],[89.8,85.3],[89.1,85.8],[88.5,86.0],[76.6,88.5],[23.9,88.5],[10.0,86.2],[9.8,86.1],[9.5,86.0],[9.3,85.9],[8.6,85.0],[8.5,84.8],[4.7,77.7]],"slots":[[49.6,25.7],[24.6,41.8],[74.6,41.8],[18.3,57.1],[49.6,57.1],[80.8,57.1],[13.5,71.0],[49.7,71.0],[86.0,71.0],[14.7,84.1],[49.4,84.1],[84.1,84.1]],"lights":[[41.2,18.4],[53.2,18.4],[39.0,29.6],[52.3,29.6],[65.6,29.6],[27.3,40.8],[40.4,40.8],[53.6,40.8],[66.7,40.8],[26.9,52.0],[39.5,52.0],[52.0,52.0],[64.6,52.0],[77.1,52.0],[17.1,63.2],[29.1,63.2],[41.2,63.2],[53.3,63.2],[65.4,63.2],[77.5,63.2],[17.7,74.4],[29.1,74.4],[40.6,74.4],[52.0,74.4],[63.4,74.4],[74.9,74.4],[86.3,74.4],[15.5,85.6],[24.6,85.6],[33.8,85.6],[42.9,85.6],[52.0,85.6],[61.1,85.6],[70.3,85.6],[79.4,85.6]],"topper":[49.6,5.5]}'::jsonb where id = 'forest-pine';
update public.tree_templates set geometry = '{"aspect":0.745,"area":[[4.6,77.6],[7.7,67.9],[10.8,59.2],[19.5,41.9],[24.1,33.3],[29.0,26.6],[37.3,17.5],[40.5,16.0],[61.1,16.0],[74.4,31.9],[86.8,56.7],[94.5,75.4],[94.5,75.7],[89.8,83.3],[89.5,83.5],[77.9,87.7],[62.5,88.1],[29.7,88.1],[17.7,87.3],[10.8,84.2],[4.6,78.7]],"slots":[[49.5,26.1],[24.2,41.9],[74.6,41.9],[17.8,57.1],[49.4,57.1],[80.9,57.1],[13.7,70.8],[49.7,70.8],[85.7,70.8],[16.5,83.7],[49.5,83.7],[82.5,83.7]],"lights":[[41.4,18.9],[53.4,18.9],[38.7,29.9],[52.4,29.9],[66.1,29.9],[27.0,41.0],[40.2,41.0],[53.4,41.0],[66.7,41.0],[26.7,52.0],[39.3,52.0],[51.9,52.0],[64.6,52.0],[77.2,52.0],[16.8,63.1],[28.9,63.1],[41.0,63.1],[53.0,63.1],[65.1,63.1],[77.2,63.1],[17.8,74.1],[29.3,74.1],[40.7,74.1],[52.1,74.1],[63.6,74.1],[75.0,74.1],[86.4,74.1],[18.7,85.2],[26.9,85.2],[35.0,85.2],[43.2,85.2],[51.4,85.2],[59.5,85.2],[67.7,85.2],[75.9,85.2]],"topper":[50.5,5.5]}'::jsonb where id = 'pink-pine';

-- ====================================================================
-- 20261211000400_scene_image_paths.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0022 · Background scene paths
--
-- The background scenes moved from public/assets/backgrounds/ to
-- public/assets/scenes/ (new URLs, so no browser or image cache can show an
-- old picture). Points every background at its new file. Safe to run on a
-- database where 0020 already set these paths.
-- =============================================================================

update public.backgrounds
   set image_path = '/assets/scenes/' || id || '.jpg'
 where image_path is distinct from '/assets/scenes/' || id || '.jpg';

-- ====================================================================
-- 20261211000500_classic_pine_clean_edges.sql
-- ====================================================================

-- =============================================================================
-- Everwish 0023 · Classic Pine without the white edge
--
-- The Classic Pine cut-out kept a thin white rim from its white background
-- (visible on dark and red scenes). The cleaned picture is a new file, so no
-- browser or image cache can show the old one. Same shape, so the geometry
-- set in 0021 still fits.
-- =============================================================================

update public.tree_templates
   set image_path = '/assets/tree-designs/classic-pine-clean.png'
 where id = 'classic-pine';

-- ====================================================================
-- 20261211000600_letter_wish_cards.sql
-- ====================================================================

-- Wish cards become full letter designs (ribbon frame, North Pole letter,
-- candy-cane stationery) in place of the old corner-art cards. IDs stay the
-- same so every existing wish keeps a valid design and simply shows the new art.
update public.wish_designs d
set name = v.name, image_path = v.image_path, placeholder = v.placeholder
from (values
  ('holly',          'Ribbon Bow',   '/assets/wish-cards/ribbon-bow.jpg',   'Write something warm…'),
  ('snowflake',      'North Pole',   '/assets/wish-cards/north-pole.jpg',   'Share your Christmas wish…'),
  ('cherry-blossom', 'Candy Stripe', '/assets/wish-cards/candy-stripe.jpg', 'Write your heartfelt wish…')
) as v (id, name, image_path, placeholder)
where d.id = v.id;

-- ====================================================================
-- 20261211000700_hd_ornaments.sql
-- ====================================================================

-- HD ornaments and toppers: 4x upscales of the same artwork (holes from the
-- original sheet cut-out filled, dark keyed rims removed). New folder so
-- browsers and the image optimizer don't keep serving the cached small files.
update public.decorations
set image_path = replace(image_path, '/assets/ornaments/', '/assets/ornaments-hd/')
where image_path like '/assets/ornaments/%';

-- ====================================================================
-- 20261211000800_new_wish_email_default.sql
-- ====================================================================

-- New-wish emails default to "Right away" instead of "Off".
-- Applies to everyone who never saved a choice; anyone who picked Off keeps it.
alter table public.notification_preferences alter column new_wish_email set default 'instant';

create or replace function public.route_notification()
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
    -- No saved choice: new-wish emails go out right away, for accounts with a real email address.
    p.new_wish_in_app := true;
    p.new_wish_email := case when exists (select 1 from auth.users u
                                           where u.id = new.user_id and coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false))
                             then 'instant'::public.email_frequency else 'off'::public.email_frequency end;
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

create or replace function public.get_notification_preferences()
returns table (new_wish_in_app boolean, new_wish_email public.email_frequency, christmas_in_app boolean,
               christmas_email boolean, report_updates_in_app boolean, has_email boolean)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p.new_wish_in_app, true), coalesce(p.new_wish_email, case when coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false)
                                    then 'instant'::public.email_frequency else 'off'::public.email_frequency end),
         coalesce(p.christmas_in_app, true),
         coalesce(p.christmas_email, false), coalesce(p.report_updates_in_app, true),
         coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false)
    from auth.users u
    left join public.notification_preferences p on p.user_id = u.id
   where u.id = (select auth.uid())
$$;

create or replace function public.set_notification_preferences(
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
  values (v_uid, coalesce(p_new_wish_in_app, true), coalesce(p_new_wish_email, 'instant'), coalesce(p_christmas_in_app, true),
          coalesce(p_christmas_email, false), coalesce(p_report_updates_in_app, true))
  on conflict (user_id) do update set
    new_wish_in_app = excluded.new_wish_in_app, new_wish_email = excluded.new_wish_email,
    christmas_in_app = excluded.christmas_in_app, christmas_email = excluded.christmas_email,
    report_updates_in_app = excluded.report_updates_in_app;
  -- Emails no longer wanted are not sent.
  update public.notification_emails set status = 'skipped'
   where user_id = v_uid and status = 'pending'
     and ((type = 'new_wish' and (coalesce(p_new_wish_email, 'instant') = 'off' or frequency <> p_new_wish_email))
          or (type = 'tree_revealed' and not coalesce(p_christmas_email, false)));
end;
$$;

-- Record the migrations as applied (what `supabase db push` checks)
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
  ('20261209000100', 'foundation'),
  ('20261209000200', 'catalog'),
  ('20261209000300', 'users'),
  ('20261209000400', 'trees'),
  ('20261209000500', 'wishes'),
  ('20261209000600', 'visitors_reports'),
  ('20261209000700', 'functions'),
  ('20261209000800', 'catalog_data'),
  ('20261209000900', 'tree_wizard'),
  ('20261209001000', 'customization_engine'),
  ('20261209001100', 'tree_geometry_data'),
  ('20261209001200', 'placements_switchover'),
  ('20261209001300', 'public_tree_urls'),
  ('20261209001400', 'wish_system'),
  ('20261209001500', 'music_and_sharing'),
  ('20261209001600', 'christmas_reveal'),
  ('20261209001700', 'moderator_role'),
  ('20261209001800', 'fans_notifications_admin'),
  ('20261211000100', 'christmas_carols'),
  ('20261211000200', 'new_backgrounds'),
  ('20261211000300', 'new_tree_designs'),
  ('20261211000400', 'scene_image_paths'),
  ('20261211000500', 'classic_pine_clean_edges'),
  ('20261211000600', 'letter_wish_cards'),
  ('20261211000700', 'hd_ornaments'),
  ('20261211000800', 'new_wish_email_default')
on conflict (version) do nothing;

commit;
