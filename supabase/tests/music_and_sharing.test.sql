-- =============================================================================
-- Music (pgTAP): the playlist catalog (public read, no app writes) and listener
-- preferences (own row only, validated by the database).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('60000000-0000-0000-0000-00000000000a', 'listener@test.dev', false, 'authenticated', 'authenticated'),
  ('60000000-0000-0000-0000-00000000000b', 'other@test.dev',    false, 'authenticated', 'authenticated');

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

-- ---------- Playlists ----------------------------------------------------------------------
select ok((select count(*) from public.playlists where is_active) >= 4, 'four playlists are seeded');
select is((select array_agg(track_id order by position) from public.playlist_tracks where playlist_id = 'christmas-carols'),
          array['jingle-bells', 'deck-the-halls', 'we-wish-you-a-merry-christmas', 'silent-night'], 'the carols playlist');
select ok(not exists (select 1 from public.music_tracks where duration_sec is null), 'every track has a length');
select is((select array_agg(track_id order by position) from public.playlist_tracks where playlist_id = 'cozy-evening'),
          array['cozy-fireplace', 'soft-piano-wish', 'winter-night'], 'a playlist lists its tracks in order');
select ok(not exists (select 1 from public.playlist_tracks pt left join public.music_tracks m on m.id = pt.track_id where m.id is null),
          'playlists only hold catalog tracks');
select ok((select count(*) from public.playlist_tracks where playlist_id = 'everwish-favourites')
          = (select count(*) from public.music_tracks where is_active), 'the favourites playlist holds every active track');
select throws_ok($$ insert into public.playlist_tracks values ('cozy-evening', 'everwish-theme', 0) $$, '23505', null,
                 'positions are unique within a playlist');
select throws_ok($$ insert into public.playlist_tracks values ('cozy-evening', 'not-a-track', 9) $$, '23503', null,
                 'a playlist cannot reference music outside the catalog');

set local role anon;
select ok((select count(*) from public.playlists) >= 3, 'visitors can read playlists');
select ok((select count(*) from public.playlist_tracks) >= 20, 'visitors can read playlist tracks');
select throws_ok($$ insert into public.playlists (id, name) values ('mine', 'Mine') $$, '42501', null, 'visitors cannot add playlists');
reset role;
select pg_temp.act_as('60000000-0000-0000-0000-00000000000a');
select throws_ok($$ delete from public.playlist_tracks $$, '42501', null, 'signed-in users cannot change playlists');
select throws_ok($$ update public.playlists set name = 'x' $$, '42501', null, 'signed-in users cannot rename playlists');
reset role;

-- ---------- Preference validation -----------------------------------------------------------
select ok(public.is_valid_music_preferences('{}'), 'empty preferences are valid');
select ok(public.is_valid_music_preferences('{"volume":0.4,"muted":false,"loop":"one","autoplay":true,"sfx":false,"crossfade":true,"updatedAt":1765000000000}'),
          'a full set is valid');
select ok(not public.is_valid_music_preferences('{"volume":1.5}'), 'volume above 1 is rejected');
select ok(not public.is_valid_music_preferences('{"volume":"loud"}'), 'volume must be a number');
select ok(not public.is_valid_music_preferences('{"loop":"shuffle"}'), 'unknown loop modes are rejected');
select ok(not public.is_valid_music_preferences('{"muted":"yes"}'), 'flags must be booleans');
select ok(not public.is_valid_music_preferences('{"theme":"dark"}'), 'unknown keys are rejected');
select ok(not public.is_valid_music_preferences('[]'), 'must be an object');
select ok(not public.is_valid_music_preferences('{"updatedAt":-1}'), 'updatedAt cannot be negative');
select is((select music_preferences from public.profiles where id = '60000000-0000-0000-0000-00000000000a'), '{}'::jsonb,
          'new profiles start with no saved preferences');

-- ---------- Own row only --------------------------------------------------------------------
select pg_temp.act_as('60000000-0000-0000-0000-00000000000a');
select lives_ok($$ update public.profiles set music_preferences = '{"volume":0.3,"loop":"off","updatedAt":5}'
                   where id = '60000000-0000-0000-0000-00000000000a' $$, 'listeners save their own preferences');
select is((select music_preferences ->> 'loop' from public.profiles where id = '60000000-0000-0000-0000-00000000000a'), 'off',
          'and read them back');
select throws_ok($$ update public.profiles set music_preferences = '{"volume":7}' where id = '60000000-0000-0000-0000-00000000000a' $$,
                 '23514', null, 'invalid preferences are refused');
update public.profiles set music_preferences = '{"volume":0}' where id = '60000000-0000-0000-0000-00000000000b';
reset role;
select is((select music_preferences from public.profiles where id = '60000000-0000-0000-0000-00000000000b'), '{}'::jsonb,
          'nobody can change someone else''s preferences');
set local role anon;
select throws_ok($$ update public.profiles set music_preferences = '{}' $$, '42501', null, 'visitors cannot write preferences');
reset role;

select * from finish();
rollback;
