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
