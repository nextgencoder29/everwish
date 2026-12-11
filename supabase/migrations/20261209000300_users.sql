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
