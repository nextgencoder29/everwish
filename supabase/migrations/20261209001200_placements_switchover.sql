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
