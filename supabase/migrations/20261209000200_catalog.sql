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
