-- =============================================================================
-- The wish system (pgTAP): server-only writes, validation, rate limits, spam,
-- duplicates, dense pages with pins, and every owner action + its authorization.
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('50000000-0000-0000-0000-00000000000a', 'owner@test.dev',  false, 'authenticated', 'authenticated'),
  ('50000000-0000-0000-0000-00000000000b', 'fan@test.dev',    false, 'authenticated', 'authenticated'),
  ('50000000-0000-0000-0000-00000000000c', null,              true,  'authenticated', 'authenticated'),
  ('50000000-0000-0000-0000-00000000000d', 'other@test.dev',  false, 'authenticated', 'authenticated');
insert into public.trees (owner_id, slug, template_id, title, owner_name) values
  ('50000000-0000-0000-0000-00000000000a', 'wishTreeA', 'classic-pine', 'Ivy''s tree', 'Ivy'),
  ('50000000-0000-0000-0000-00000000000d', 'otherTr2',  'classic-pine', 'Other tree', 'Oto');

-- The app clock: 1 December, before the reveal on 25 December.
create function pg_temp.set_clock(p_at timestamptz) returns void language sql as $$ update public.app_clock set "offset" = p_at - now() $$;
create function pg_temp.christmas() returns timestamptz language sql security definer as $$ select public.reveal_day_start(extract(year from now())::int) $$;
select pg_temp.set_clock(pg_temp.christmas() - interval '24 days');

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

-- ---------- Only the server can write ---------------------------------------------------
select ok(not has_function_privilege('anon', 'public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)', 'execute'),
          'visitors cannot call submit_wish');
select ok(not has_function_privilege('authenticated', 'public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)', 'execute'),
          'signed-in users cannot call submit_wish (they go through the server)');
select ok(has_function_privilege('service_role', 'public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)', 'execute'),
          'the server can');
select ok(not exists (select 1 from pg_proc where proname = 'create_wish' and pronamespace = 'public'::regnamespace),
          'the old client-callable create_wish is gone');
select ok(not has_table_privilege('authenticated', 'public.wish_rate_events', 'select'), 'rate events are private');

-- ---------- A wish is saved with its tree, counter updates ------------------------------
select results_eq(
  $$ select page, wish_number, wish_count, replayed from public.submit_wish('50000000-0000-0000-0000-00000000000b', 'wishTreeA',
       '  Merry Christmas, Ivy!  ', 'bauble-red', 'holly', 'signed', ' Leo ', '{}', true, '[]',
       '11111111-1111-1111-1111-111111111111', repeat('a', 64)) $$,
  $$ values (1, 1, 1, false) $$, 'first wish: page 1, wish #1, counter 1');
select results_eq(
  $$ select t.slug, w.display_name, c.message, c.signature, w.is_public
       from public.wishes w join public.trees t on t.id = w.tree_id join public.wish_contents c on c.wish_id = w.id
      where t.slug = 'wishTreeA' $$,
  $$ values ('wishTreeA', 'Leo', 'Merry Christmas, Ivy!', 'Leo', true) $$, 'saved with its tree id, trimmed');
select is((select wish_count from public.get_public_tree('wishTreeA')), 1, 'the tree''s public counter includes it');
select is((select count(*)::int from public.notifications where user_id = '50000000-0000-0000-0000-00000000000a'), 1, 'owner notified');
select is((select wish_count from public.fan_stats where fan_id = '50000000-0000-0000-0000-00000000000b'), 1, 'top fans updated');

-- ---------- Duplicate submissions ----------------------------------------------------
select results_eq(
  $$ select wish_number, wish_count, replayed from public.submit_wish('50000000-0000-0000-0000-00000000000b', 'wishTreeA',
       'Merry Christmas, Ivy!', 'bauble-red', 'holly', 'signed', 'Leo', '{}', true, '[]', '11111111-1111-1111-1111-111111111111') $$,
  $$ values (1, 1, true) $$, 'same submission key: the first result comes back, nothing new is written');
select is((select count(*)::int from public.wishes w join public.trees t on t.id = w.tree_id where t.slug = 'wishTreeA'), 1, 'still one wish');
select throws_ok(
  $$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000b', 'wishTreeA', E'merry   CHRISTMAS,\nivy!', 'bell', 'snowflake', 'secret') $$,
  'P0001', 'DUPLICATE_WISH', 'the same text again on the same tree (ignoring case and spacing) is refused');
select lives_ok(
  $$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000b', 'otherTr2', 'Merry Christmas, Ivy!', 'bell', 'snowflake', 'secret') $$,
  'the same text on another tree is fine');
select results_eq(
  $$ select wish_number, replayed from public.submit_wish('50000000-0000-0000-0000-00000000000d', 'wishTreeA', 'hello', 'bell', 'holly',
       'signed', 'D', '{}', false, '[]', '11111111-1111-1111-1111-111111111111') $$,
  $$ values (2, false) $$, 'a submission key only replays for its own author: someone else using it writes a new wish');

-- ---------- Validation -----------------------------------------------------------------
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000a', 'wishTreeA', 'hi', 'bell', 'holly', 'secret') $$,
                 'P0001', 'OWN_TREE', 'owners cannot write wishes on their own tree');
select throws_ok($$ select * from public.submit_wish(gen_random_uuid(), 'wishTreeA', 'hi', 'bell', 'holly', 'secret') $$,
                 'P0001', 'AUTH_REQUIRED', 'the author must be a real account (guest or registered)');
select throws_ok($$ select * from public.submit_wish(null, 'wishTreeA', 'hi', 'bell', 'holly', 'secret') $$,
                 'P0001', 'AUTH_REQUIRED', 'no author, no wish');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'nopeTree', 'hi', 'bell', 'holly', 'secret') $$,
                 'P0001', 'TREE_NOT_FOUND', 'unknown tree');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', '   ', 'bell', 'holly', 'secret') $$,
                 'P0001', 'INVALID_MESSAGE', 'an empty message is refused');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', repeat('ab ', 334), 'bell', 'holly', 'secret') $$,
                 'P0001', 'INVALID_MESSAGE', 'more than 1000 characters is refused');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'hi', 'bell', 'holly', 'signed', '  ') $$,
                 'P0001', 'SIGNATURE_REQUIRED', 'a signed wish needs a name');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'hi', 'bell', 'holly', 'signed', repeat('n', 41)) $$,
                 'P0001', 'INVALID_NAME', 'names are at most 40 characters');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'hi', 'nope', 'holly', 'secret') $$,
                 'P0001', 'INVALID_DECORATION', 'unknown ornament');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'hi', 'bell', 'nope', 'secret') $$,
                 'P0001', 'INVALID_DESIGN', 'unknown card');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'hi', 'bell', 'holly', 'secret', null, '{}', false, '[]', null, '1.2.3.4') $$,
                 'P0001', 'INVALID_CLIENT', 'client addresses arrive hashed, never raw');

-- ---------- Spam -----------------------------------------------------------------------
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA',
                   'buy at https://a.example and http://b.example and www.c.example', 'bell', 'holly', 'secret') $$,
                 'P0001', 'SPAM_DETECTED', 'more than two links is spam');
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA', 'yay' || repeat('!', 25), 'bell', 'holly', 'secret') $$,
                 'P0001', 'SPAM_DETECTED', 'one character repeated 25 times is spam');
select lives_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000c', 'wishTreeA',
                   'Our photos: https://a.example and https://b.example !!!', 'bell', 'holly', 'secret') $$,
                'two links and a few exclamation marks are fine; anonymous guests can write');

-- ---------- Rate limit per client address ------------------------------------------------
insert into public.wish_rate_events (client_hash) select repeat('b', 64) from generate_series(1, 30);
select throws_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000d', 'wishTreeA', 'one more', 'bell', 'holly', 'secret',
                   null, '{}', false, '[]', null, repeat('b', 64)) $$,
                 'P0001', 'RATE_LIMITED', '30 wishes an hour from one address, then wait');
update public.wish_rate_events set created_at = now() - interval '2 hours' where client_hash = repeat('b', 64);
select lives_ok($$ select * from public.submit_wish('50000000-0000-0000-0000-00000000000d', 'wishTreeA', 'one more', 'bell', 'holly', 'secret',
                   null, '{}', false, '[]', null, repeat('b', 64)) $$, 'the limit is a sliding hour');
select is((select count(*)::int from public.wish_rate_events where client_hash = repeat('b', 64)), 31, 'each wish from an address is counted');

-- ---------- Dense pages and pins ---------------------------------------------------------
-- wishTreeA now has 4 wishes (Leo, D, guest, D "one more"); add 9 more → 13
select lives_ok($$ select public.submit_wish('50000000-0000-0000-0000-00000000000d', 'wishTreeA', 'note ' || g, 'bell', 'holly', 'secret') from generate_series(1, 7) g $$, 'd writes 7 more');
select lives_ok($$ select public.submit_wish('50000000-0000-0000-0000-00000000000b', 'wishTreeA', 'again ' || g, 'heart', 'holly', 'signed', 'Leo') from generate_series(1, 2) g $$, 'Leo writes 2 more');
select is((select total_pages from public.get_public_tree('wishTreeA')), 2, '13 visible wishes = 2 pages');
select is((select count(*)::int from public.get_tree_wishes('wishTreeA', 2)), 1, 'page 2 holds the 13th');

create temp table w1 as
  select w.id, w.position, w.display_name, w.identity_mode, c.message from public.wishes w
    join public.wish_contents c on c.wish_id = w.id join public.trees t on t.id = w.tree_id where t.slug = 'wishTreeA';
grant select on w1 to authenticated;

select pg_temp.act_as('50000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_wish_status((select id from w1 where position = 0), 'hidden') $$, 'owner hides the first wish');
select lives_ok($$ select public.set_wish_pinned((select id from w1 order by position desc limit 1), true) $$, 'owner pins the newest');
reset role;
select is((select total_pages from public.get_public_tree('wishTreeA')), 1, 'a hidden wish leaves no hole: back to 1 page');
select is((select wish_count from public.get_public_tree('wishTreeA')), 12, 'and the counter drops');
select is((select count(*)::int from public.get_tree_wishes('wishTreeA', 2)), 0, 'page 2 is gone');
select results_eq($$ select id, is_pinned, slot from public.get_tree_wishes('wishTreeA', 1) limit 1 $$,
                  $$ select (select id from w1 order by position desc limit 1), true, 0 $$, 'the pinned wish comes first');

-- ---------- Owner list: filters, search, sort, pages ----------------------------------------
select pg_temp.act_as('50000000-0000-0000-0000-00000000000a');
select results_eq($$ select total, visible, hidden, pinned, signed, anonymous, sealed, opened, is_reveal_day, next_reveal_at = pg_temp.christmas()
                      from public.get_owner_wish_summary('wishTreeA') $$,
                  $$ values (13, 12, 1, 1, 4, 9, 13, 0, false, true) $$, 'summary counts: everything sealed until 25 December');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'hidden')), 1, 'filter: hidden');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'pinned')), 1, 'filter: pinned');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'signed')), 4, 'filter: signed');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'anonymous')), 9, 'filter: anonymous');
select is((select count(*)::int from public.get_owner_wishes('wishTreeA', 'LEO')), 0, 'sender names are not searchable before Christmas');
select is((select count(display_name)::int from public.get_owner_wishes('wishTreeA', null, 'all', 'newest', 1, 50)), 0, 'and not returned');
select is((select bool_and(not is_unlocked and unlock_at = pg_temp.christmas()) from public.get_owner_wishes('wishTreeA', null, 'all', 'newest', 1, 50)), true,
          'every wish says it opens on 25 December');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'sealed')), 13, 'filter: sealed');
select is((select count(*)::int from public.get_owner_wishes('wishTreeA', 'note')), 0, 'messages are not searchable before the reveal');
select is((select count(message)::int from public.get_owner_wishes('wishTreeA', null, 'all', 'newest', 1, 50)), 0, 'and not returned');
select is((select count(*)::int from public.get_owner_wishes('wishTreeA', '%')), 0, 'search wildcards are literal');
select is((select id from public.get_owner_wishes('wishTreeA', null, 'all', 'oldest') limit 1), (select id from w1 order by position limit 1), 'sort: oldest first');
select is((select message from public.get_owner_wishes('wishTreeA', null, 'all', 'newest') limit 1), null, 'sort: newest first (sealed)');
select is((select is_pinned from public.get_owner_wishes('wishTreeA', null, 'all', 'pinned') limit 1), true, 'sort: pinned first');
select results_eq($$ select count(*)::int, max(total_count) from public.get_owner_wishes('wishTreeA', null, 'all', 'newest', 3, 5) $$,
                  $$ values (3, 13) $$, 'page 3 of 5 per page: the last 3');
select throws_ok($$ select * from public.get_owner_wishes('wishTreeA', null, 'everything') $$, 'P0001', 'INVALID_FILTER', 'unknown filter');
select throws_ok($$ select * from public.get_owner_wishes('wishTreeA', null, 'all', 'random') $$, 'P0001', 'INVALID_SORT', 'unknown sort');
select throws_ok($$ select * from public.get_owner_wishes('wishTreeA', null, 'all', 'newest', 0) $$, 'P0001', 'INVALID_PAGE', 'page ≥ 1');
select throws_ok($$ select * from public.get_owner_wishes('wishTreeA', repeat('x', 101)) $$, 'P0001', 'INVALID_SEARCH', 'search ≤ 100 characters');
reset role;

select pg_temp.set_clock(pg_temp.christmas() + interval '9 hours');
select pg_temp.act_as('50000000-0000-0000-0000-00000000000a');
select results_eq($$ select sealed, opened, is_reveal_day from public.get_owner_wish_summary('wishTreeA') $$,
                  $$ values (0, 13, true) $$, 'on 25 December every wish opens at once');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', 'LEO')), 3, 'search by sender name, any case');
select is((select display_name from public.get_owner_wishes('wishTreeA', null, 'all', 'oldest') limit 1), 'Leo', 'names show');
select is((select display_name from public.get_owner_wishes('wishTreeA', null, 'all', 'name') limit 1), 'D', 'sort: sender A–Z');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', 'note')), 7, 'after the reveal, messages are searchable');
select is((select message from public.get_owner_wishes('wishTreeA', null, 'all', 'oldest') limit 1), 'Merry Christmas, Ivy!', 'and shown');
select is((select display_name from public.get_owner_wishes('wishTreeA', 'one more')), null, 'anonymous stays anonymous');
reset role;

-- ---------- Owner actions: authorization ------------------------------------------------
select pg_temp.act_as('50000000-0000-0000-0000-00000000000d');
select throws_ok($$ select * from public.get_owner_wishes('wishTreeA') $$, 'P0001', 'TREE_NOT_FOUND', 'strangers cannot list another tree''s wishes');
select throws_ok($$ select * from public.get_owner_wish_summary('wishTreeA') $$, 'P0001', 'TREE_NOT_FOUND', 'or its counts');
select throws_ok($$ select public.set_wish_pinned((select id from w1 where position = 1), true) $$, 'P0001', 'WISH_NOT_FOUND', 'or pin');
select throws_ok($$ select public.owner_delete_wish((select id from w1 where position = 1)) $$, 'P0001', 'WISH_NOT_FOUND', 'or delete');
select throws_ok($$ select public.set_wish_status((select id from w1 where position = 1), 'hidden') $$, 'P0001', 'FORBIDDEN', 'or hide');
reset role;
select ok(not has_function_privilege('anon', 'public.get_owner_wishes(text, text, text, text, int, int)', 'execute'), 'signed-out visitors cannot call owner functions');
select ok(not has_function_privilege('anon', 'public.owner_delete_wish(uuid)', 'execute'), 'nor delete');
select ok(not has_function_privilege('anon', 'public.set_wish_pinned(uuid, boolean)', 'execute'), 'nor pin');

-- ---------- Owner actions: pin limit, unhide, delete ----------------------------------------
select pg_temp.act_as('50000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_wish_pinned(id, true) from (select id from w1 order by position desc offset 1 limit 11) x $$, 'pin 11 more (12 in all)');
select throws_ok($$ select public.set_wish_pinned((select id from w1 where position = 0), true) $$, 'P0001', 'PIN_LIMIT', 'at most 12 pins');
select lives_ok($$ select public.set_wish_pinned((select id from w1 order by position desc limit 1), true) $$, 'pinning an already pinned wish is a no-op');
select lives_ok($$ select public.set_wish_pinned((select id from w1 order by position desc limit 1), false) $$, 'unpin');
select is((select max(total_count) from public.get_owner_wishes('wishTreeA', null, 'pinned')), 11, 'one pin fewer');
select lives_ok($$ select public.set_wish_status((select id from w1 where position = 0), 'visible') $$, 'unhide');
select lives_ok($$ select public.owner_delete_wish((select id from w1 where position = 0)) $$, 'owner deletes Leo''s first wish');
reset role;
select is((select count(*)::int from public.wishes where id = (select id from w1 where position = 0)), 0, 'gone for good');
select is((select f.wish_count from public.fan_stats f join public.trees t on t.id = f.tree_id
            where t.slug = 'wishTreeA' and f.fan_id = '50000000-0000-0000-0000-00000000000b'), 2, 'Leo''s top-fan count drops with it');
select is((select wish_count from public.get_public_tree('wishTreeA')), 12, 'public counter: 12');

select * from finish();
rollback;
