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
