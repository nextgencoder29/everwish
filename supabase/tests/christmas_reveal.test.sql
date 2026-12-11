-- =============================================================================
-- One universal reveal (pgTAP): every wish opens on the first 25 December on or
-- after it was written, all at once, for good; sender identities and messages
-- stay sealed to the owner until then. Decided on the server's (app) clock.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.set_clock(p_at timestamptz) returns void language sql security definer
  as $$ update public.app_clock set "offset" = p_at - now() $$;
create function pg_temp.xmas(p_year int) returns timestamptz language sql security definer
  as $$ select public.reveal_day_start(p_year) $$;
create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.visitor() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- ---------- The rule ------------------------------------------------------------------------
select is(public.wish_unlock_at('2026-03-01 10:00+00'), '2026-12-25 00:00+00'::timestamptz, 'spring wish → this Christmas');
select is(public.wish_unlock_at('2026-12-24 23:59:59+00'), '2026-12-25 00:00+00'::timestamptz, 'Christmas Eve wish → a moment later');
select is(public.wish_unlock_at('2026-12-25 18:00+00'), '2026-12-25 18:00+00'::timestamptz, 'written on Christmas Day → open straight away');
select is(public.wish_unlock_at('2026-12-26 00:00+00'), '2027-12-25 00:00+00'::timestamptz, 'Boxing Day wish → next Christmas');
select is(public.wish_unlock_at('2027-01-03 08:00+00'), '2027-12-25 00:00+00'::timestamptz, 'January wish → next Christmas');
select is(public.wish_unlock_at('2028-02-29 12:00+00'), '2028-12-25 00:00+00'::timestamptz, 'leap day is fine');

select pg_temp.set_clock('2026-07-01 12:00+00');
select is(public.next_reveal_at(), '2026-12-25 00:00+00'::timestamptz, 'in July the next reveal is this 25 December');
select ok(not public.is_reveal_day(), 'July is not the reveal day');
select pg_temp.set_clock('2026-12-25 09:00+00');
select is(public.next_reveal_at(), '2026-12-25 00:00+00'::timestamptz, 'on Christmas Day the reveal is today');
select ok(public.is_reveal_day(), 'Christmas Day is the reveal day');
select pg_temp.set_clock('2026-12-27 09:00+00');
select is(public.next_reveal_at(), '2027-12-25 00:00+00'::timestamptz, 'after Christmas the next reveal is next year');
select ok(not public.is_reveal_day(), 'and it is no longer the reveal day');

-- ---------- The clock belongs to the server -------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.app_clock', 'select'), 'signed-in users cannot read the clock');
select ok(not has_table_privilege('authenticated', 'public.app_clock', 'update'), 'or change it');
select ok(not has_table_privilege('anon', 'public.app_clock', 'update'), 'visitors cannot change it');
select ok(not has_function_privilege('anon', 'public.wish_is_unlocked(timestamptz)', 'execute'), 'the reveal helpers are internal');
select hasnt_column('public', 'trees', 'reveal_at', 'trees carry no custom reveal date');
select ok(not exists (select 1 from pg_proc where proname = 'publish_tree'
                        and pg_get_function_identity_arguments(oid) ilike '%reveal%'), 'publishing takes no reveal date');

-- ---------- A tree through the year ---------------------------------------------------------
insert into auth.users (id, email, is_anonymous, aud, role) values
  ('70000000-0000-0000-0000-00000000000a', 'owner@xmas.dev', false, 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000b', 'leo@xmas.dev',   false, 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000c', 'mia@xmas.dev',   false, 'authenticated', 'authenticated');
insert into public.trees (owner_id, slug, template_id, title, owner_name)
values ('70000000-0000-0000-0000-00000000000a', 'xmasTreeA', 'classic-pine', 'Noel''s tree', 'Noel');

-- 10 March 2026: Leo signs a public wish, Mia sends a secret one.
select pg_temp.set_clock('2026-03-10 12:00+00');
select lives_ok($$ select * from public.submit_wish('70000000-0000-0000-0000-00000000000b', 'xmasTreeA', 'Happy spring and merry Christmas!',
                     'bauble-red', 'holly', 'signed', 'Leo', '{kind}', true) $$, 'wishes can be written in March');
select lives_ok($$ select * from public.submit_wish('70000000-0000-0000-0000-00000000000c', 'xmasTreeA', 'Guess who loves you',
                     'star-gold', 'snowflake', 'secret') $$, 'a secret wish');
create temp table xw as select w.id, w.identity_mode from public.wishes w join public.trees t on t.id = w.tree_id where t.slug = 'xmasTreeA';
grant select on xw to anon, authenticated;
select is((select count(*)::int from xw), 2, 'both stored');
select is((select bool_and(created_at = '2026-03-10 12:00+00') from public.wishes where id in (select id from xw)), true,
          'wishes are dated by the server clock');
select is((select count(*)::int from public.notifications where tree_id = (select tree_id from public.wishes where id = (select id from xw limit 1))
             and payload ? 'display_name'), 0, 'new-wish notifications do not name the sender');

-- Before Christmas (the owner)
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select results_eq($$ select wish_count, sealed_count, opened_count, is_reveal_day, next_reveal_at from public.get_public_tree('xmasTreeA') $$,
                  $$ values (2, 2, 0, false, '2026-12-25 00:00+00'::timestamptz) $$, 'the owner sees the count, all sealed');
select is((select count(*)::int from public.get_tree_ornaments('xmasTreeA')), 2, 'every wish hangs on the tree straight away');
select is((select bool_and(not is_unlocked) from public.get_tree_ornaments('xmasTreeA')), true, 'as sealed ornaments');
select is((select count(display_name)::int from public.get_tree_wishes('xmasTreeA')), 0, 'no sender names on the tree');
select results_eq($$ select can_read, locked_reason, message, display_name, signature
                      from public.read_wish((select id from xw where identity_mode = 'signed')) $$,
                  $$ values (false, 'NOT_REVEALED', null::text, null::text, null::text) $$, 'the owner cannot open a wish before Christmas');
select is((select count(*)::int from public.get_top_fans('xmasTreeA')), 0, 'top fans name nobody yet');
select is((select count(*)::int from public.fan_stats), 0, 'the owner cannot read fan statistics');
select throws_ok($$ select display_name from public.wishes $$, '42501', null, 'or sender names from the table');
select throws_ok($$ select traits from public.wishes $$, '42501', null, 'or traits');
select is((select count(*)::int from public.wishes), 2, 'but still sees the wishes'' metadata');
reset role;

-- The writer can always read their own wish, and take it back until it opens.
select pg_temp.act_as('70000000-0000-0000-0000-00000000000b');
select results_eq($$ select can_read, display_name from public.read_wish((select id from xw where identity_mode = 'signed')) $$,
                  $$ values (true, 'Leo') $$, 'Leo reads his own wish any time');
select is((select reveal_at from public.get_my_wishes() limit 1), '2026-12-25 00:00+00'::timestamptz, 'and sees when it opens');
reset role;

-- Christmas Eve, one second before midnight UTC: still sealed.
select pg_temp.set_clock('2026-12-24 23:59:59+00');
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select is((select can_read from public.read_wish((select id from xw where identity_mode = 'signed'))), false, 'still sealed on Christmas Eve');
reset role;

-- 25 December: everything opens at once.
select pg_temp.set_clock('2026-12-25 00:00+00');
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select results_eq($$ select sealed_count, opened_count, is_reveal_day from public.get_public_tree('xmasTreeA') $$,
                  $$ values (0, 2, true) $$, 'at midnight on 25 December all wishes open together');
select results_eq($$ select can_read, message, display_name from public.read_wish((select id from xw where identity_mode = 'signed')) $$,
                  $$ values (true, 'Happy spring and merry Christmas!', 'Leo') $$, 'the owner opens Leo''s wish and sees his name');
select results_eq($$ select can_read, message, display_name from public.read_wish((select id from xw where identity_mode = 'secret')) $$,
                  $$ values (true, 'Guess who loves you', null::text) $$, 'a secret wish opens but its writer stays secret');
select results_eq($$ select display_name, wish_count from public.get_top_fans('xmasTreeA') $$, $$ values ('Leo', 1) $$, 'top fans appear');
reset role;
select pg_temp.visitor();
select is((select message from public.read_wish((select id from xw where identity_mode = 'signed'))), 'Happy spring and merry Christmas!',
          'a public wish can be read by visitors once open');
select is((select can_read from public.read_wish((select id from xw where identity_mode = 'secret'))), false, 'a private one cannot');
reset role;
select pg_temp.act_as('70000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.delete_my_wish((select id from xw where identity_mode = 'signed')) $$, 'P0001', 'WISH_LOCKED',
                 'an opened wish can no longer be taken back');
reset role;

-- 25 December, evening: a late wish opens straight away.
select pg_temp.set_clock('2026-12-25 20:00+00');
select lives_ok($$ select * from public.submit_wish('70000000-0000-0000-0000-00000000000c', 'xmasTreeA', 'Late but merry!',
                     'heart', 'holly', 'signed', 'Mia') $$, 'wishes can be written on Christmas Day');
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select is((select sealed_count from public.get_public_tree('xmasTreeA')), 0, 'a Christmas Day wish is open at once');
reset role;

-- 2 January 2027: the year goes on.
select pg_temp.set_clock('2027-01-02 10:00+00');
select lives_ok($$ select * from public.submit_wish('70000000-0000-0000-0000-00000000000b', 'xmasTreeA', 'Happy new year, see you at Christmas',
                     'bell', 'holly', 'signed', 'Leo') $$, 'wishes can be written after Christmas');
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select results_eq($$ select wish_count, sealed_count, opened_count, next_reveal_at from public.get_public_tree('xmasTreeA') $$,
                  $$ values (4, 1, 3, '2027-12-25 00:00+00'::timestamptz) $$, 'last year''s wishes stay open; the new one waits for next Christmas');
select results_eq($$ select can_read, locked_reason, display_name, reveal_at
                      from public.read_wish((select w.id from public.wishes w where w.decoration_id = 'bell')) $$,
                  $$ values (false, 'NOT_REVEALED', null::text, '2027-12-25 00:00+00'::timestamptz) $$, 'its message and sender are sealed until then');
select is((select can_read from public.read_wish((select id from xw where identity_mode = 'signed'))), true, 'opened wishes stay readable');
select results_eq($$ select display_name, wish_count from public.get_top_fans('xmasTreeA') order by display_name $$,
                  $$ values ('Leo', 1), ('Mia', 1) $$, 'top fans count opened wishes only');
select is((select count(*)::int from public.get_owner_wishes('xmasTreeA', null, 'sealed')), 1, 'the owner can filter sealed wishes');
select is((select display_name from public.get_owner_wishes('xmasTreeA', null, 'sealed')), null, 'still without the name');
select is((select count(*)::int from public.get_owner_wishes('xmasTreeA', 'see you')), 0, 'or its text in search');
reset role;

-- 25 December 2027: the next reveal.
select pg_temp.set_clock('2027-12-25 06:00+00');
select pg_temp.act_as('70000000-0000-0000-0000-00000000000a');
select results_eq($$ select sealed_count, opened_count, is_reveal_day from public.get_public_tree('xmasTreeA') $$,
                  $$ values (0, 4, true) $$, 'next Christmas the rest opens');
select is((select message from public.read_wish((select w.id from public.wishes w where w.decoration_id = 'bell'))),
          'Happy new year, see you at Christmas', 'and can be read');
reset role;

select * from finish();
rollback;
