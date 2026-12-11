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
