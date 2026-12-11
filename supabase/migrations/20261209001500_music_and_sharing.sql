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
