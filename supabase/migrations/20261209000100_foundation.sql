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
