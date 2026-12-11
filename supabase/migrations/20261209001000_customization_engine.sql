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
