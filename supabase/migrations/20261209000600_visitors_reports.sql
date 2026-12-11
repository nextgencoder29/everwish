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
