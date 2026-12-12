-- =============================================================================
-- Everwish database tests (pgTAP). Run with:  npx supabase test db
-- Everything runs inside one transaction and is rolled back.
-- Actors: owner (registered) · writer (registered) · guest (anonymous auth user)
--         stranger (registered) · admin · visitor (anon role, no session)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------- helpers: impersonate a role the same way PostgREST does ------------
create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.act_as(p_uid uuid, p_guest boolean default false) returns void
language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', p_guest)::text, true);
end $$;

-- The app clock (public.app_now): tests start on 1 December, before the reveal.
create function tests.set_clock(p_at timestamptz) returns void
language sql as $$ update public.app_clock set "offset" = p_at - now() $$;
create function tests.christmas() returns timestamptz
language sql security definer as $$ select public.reveal_day_start(extract(year from now())::int) $$;
select tests.set_clock(tests.christmas() - interval '24 days');

create function tests.act_as_visitor() returns void
language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- The old client-side create_wish, rebuilt on top of the server-only submit_wish so
-- the scenario below can write "as" the acting user. Returns (page, slot).
create function tests.create_wish(p_slug text, p_message text, p_decoration_id text, p_design_id text,
  p_identity_mode public.wish_identity_mode default 'signed', p_signature text default null,
  p_traits text[] default '{}', p_is_public boolean default false)
returns table (page int, slot int)
language sql security definer set search_path = '' as $$
  select s.page, (s.wish_number - 1) % public.wishes_per_page()
    from public.submit_wish(auth.uid(), p_slug, p_message, p_decoration_id, p_design_id, p_identity_mode,
                            p_signature, p_traits, p_is_public) s
$$;
grant execute on function tests.create_wish(text, text, text, text, public.wish_identity_mode, text, text[], boolean) to anon, authenticated;

create function tests.reset_actor() returns void
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------- fixtures ------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data, is_anonymous, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.dev',    '{"display_name":"Akshu"}', false, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'writer@test.dev',   '{"full_name":"Wren"}',     false, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', null,                '{}',                       true,  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.dev', '{}',                       false, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@test.dev',    '{}',                       false, 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000e';

-- =============================================================================
-- 1. Schema
-- =============================================================================
select has_table('public', t, 'table ' || t || ' exists')
  from unnest(array['profiles','trees','tree_templates','tree_customizations','decorations','wishes',
                    'wish_contents','wish_designs','backgrounds','music_tracks','notifications',
                    'visitors','fan_stats','content_reports']) as t;

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'RLS is enabled on every public table');

select is((select count(*)::int from public.tree_templates),  9, 'catalog: 9 tree designs');
select is((select count(*)::int from public.backgrounds),     5, 'catalog: 5 backgrounds');
select is((select count(*)::int from public.decorations),    26, 'catalog: 26 decorations');
select is((select count(*)::int from public.wish_designs),    3, 'catalog: 3 wish card designs');
select is((select count(*)::int from public.music_tracks),    9, 'catalog: 5 Everwish tracks + 4 carols');

-- =============================================================================
-- 2. Users / profiles
-- =============================================================================
-- (scoped to the fixture users so the suite also passes on a database with other data)
select is((select count(*)::int from public.profiles where id::text like '00000000-0000-0000-0000-00000000000_'), 5,
          'a profile is created for every auth user');
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000b'), 'Wren',
          'display name is taken from OAuth full_name metadata');
select ok((select is_anonymous from public.profiles where id = '00000000-0000-0000-0000-00000000000c'),
          'guest profile is marked anonymous');

select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.profiles), 1, 'users see only their own profile');
select lives_ok($$ update public.profiles set display_name = 'Wren B' where id = auth.uid() $$, 'user can rename self');
select throws_ok($$ update public.profiles set role = 'admin' where id = auth.uid() $$, '42501', null,
                 'user cannot make themself admin');
select tests.reset_actor();

-- guest upgrades to a permanent account (linkIdentity): same id, flag flips
update auth.users set is_anonymous = false, email = 'guest@test.dev' where id = '00000000-0000-0000-0000-00000000000c';
select ok(not (select is_anonymous from public.profiles where id = '00000000-0000-0000-0000-00000000000c'),
          'upgrading a guest updates the profile in place');
update auth.users set is_anonymous = true, email = null where id = '00000000-0000-0000-0000-00000000000c';

-- =============================================================================
-- 3. Trees
-- =============================================================================
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$
  insert into public.trees (owner_id, template_id, title, owner_name)
  values (auth.uid(), 'classic-pine', 'Akshu''s tree', 'Akshu') $$, 'registered user creates a tree');
select tests.reset_actor();

create temp table t_tree as select id, slug from public.trees where owner_id = '00000000-0000-0000-0000-00000000000a';
grant select on t_tree to anon, authenticated;

select matches((select slug from t_tree), '^[2-9a-zA-Z]{8}$', 'slug is 8 safe characters');
select is((select background_id from public.tree_customizations where tree_id = (select id from t_tree)),
          'snowy-cabin-night', 'customization row is created with defaults');
select hasnt_column('public', 'trees', 'reveal_at', 'trees have no reveal date of their own (one universal reveal: 25 December)');

select tests.act_as('00000000-0000-0000-0000-00000000000c', true);
select throws_ok($$ insert into public.trees (owner_id, template_id, title, owner_name)
                    values (auth.uid(), 'classic-pine', 'x', 'x') $$, '42501', null, 'guests cannot own trees');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ insert into public.trees (owner_id, template_id, title, owner_name)
                    values ('00000000-0000-0000-0000-00000000000a', 'classic-pine', 'x', 'x') $$, '42501', null,
                 'cannot create a tree for someone else');
select is((select count(*)::int from public.trees), 0, 'stranger cannot list other people''s trees');
update public.trees set title = 'hacked';  -- RLS: silently matches 0 rows
select is((select is_owner from public.get_public_tree((select slug from t_tree))), false, 'get_public_tree: stranger is not owner');
select tests.reset_actor();
select is((select title from public.trees where id = (select id from t_tree)), 'Akshu''s tree',
          'stranger cannot update someone else''s tree');

select tests.act_as_visitor();
select throws_ok($$ select * from public.trees $$, '42501', null, 'visitors cannot enumerate trees');
select is((select title from public.get_public_tree((select slug from t_tree))), 'Akshu''s tree',
          'visitor opens a tree by its link');
select is((select count(*)::int from public.get_public_tree('doesNotExist')), 0, 'unknown slug returns nothing');
select is((select is_owner from public.get_public_tree((select slug from t_tree))), false, 'get_public_tree: visitor is_owner is false, not null');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select ok((select is_owner from public.get_public_tree((select slug from t_tree))), 'get_public_tree: owner is owner');
select throws_ok($$ update public.trees set wish_count = 99 $$, '42501', null, 'owner cannot tamper with counters');
select throws_ok($$ update public.trees set slug = 'aaaaaaaa' $$, '42501', null, 'owner cannot change the slug');
select lives_ok($$ update public.tree_customizations set background_id = 'aurora-sky' $$, 'owner changes background');
select throws_ok($$ update public.tree_customizations set background_id = 'nope' $$, '23503', null,
                 'background must exist in catalog');
select tests.reset_actor();

-- =============================================================================
-- 4. Wishes
-- =============================================================================
select tests.act_as_visitor();
select throws_ok($$ select * from public.submit_wish(null, (select slug from t_tree), 'hi', 'bauble-red', 'holly') $$,
                 '42501', null, 'visitors cannot call the wish writer directly');
select tests.reset_actor();
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select * from public.submit_wish(auth.uid(), (select slug from t_tree), 'hi', 'bauble-red', 'holly') $$,
                 '42501', null, 'signed-in users cannot call the wish writer directly either (server only)');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000c', true);
select results_eq(
  $$ select page, slot from tests.create_wish((select slug from t_tree), 'Merry Christmas!', 'bauble-red', 'holly',
                                               'signed', 'Guesty', '{kind}', true) $$,
  $$ values (1, 0) $$, 'guest hangs a signed public wish on page 1, slot 0');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000b');
select results_eq(
  $$ select page, slot from tests.create_wish((select slug from t_tree), 'A secret note', 'star-gold', 'snowflake',
                                               'secret', 'Wren', '{fun,kind}') $$,
  $$ values (1, 1) $$, 'writer hangs a secret wish in the next slot');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), 'x', 'bauble-red', 'holly', 'signed', '  ') $$,
                 'P0001', 'SIGNATURE_REQUIRED', 'signed wishes need a name');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), 'x', 'not-real', 'holly', 'secret') $$,
                 'P0001', 'INVALID_DECORATION', 'decoration must exist');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), repeat('a', 2001), 'bauble-red', 'holly', 'secret') $$,
                 'P0001', 'INVALID_MESSAGE', 'message is limited to 2000 characters');
-- accepted, then rolled back (the sentinel error undoes it) so later counts are unchanged
select throws_ok($$ do $d$ begin
                      perform * from tests.create_wish((select slug from t_tree), left(repeat('Merry Christmas to you all. ', 80), 2000), 'bauble-red', 'holly', 'secret');
                      raise exception 'ACCEPTED';
                    end $d$ $$,
                 'P0001', 'ACCEPTED', 'a 2000-character wish is accepted');
select is((select pg_get_constraintdef(oid) from pg_constraint where conname = 'wish_contents_message_check'),
          'CHECK (((char_length(TRIM(BOTH FROM message)) >= 1) AND (char_length(TRIM(BOTH FROM message)) <= 2000)))',
          'the stored message is capped at 2000 characters too');
select throws_ok($$ select * from tests.create_wish('missing1', 'x', 'bauble-red', 'holly', 'secret') $$,
                 'P0001', 'TREE_NOT_FOUND', 'unknown tree');
select throws_ok($$ insert into public.wishes (tree_id, position, decoration_id, design_id, display_name)
                    values ((select id from t_tree), 50, 'bauble-red', 'holly', 'x') $$,
                 '42501', null, 'wishes cannot be inserted directly');
select throws_ok($$ select * from public.wish_contents $$, '42501', null, 'sealed contents table is not readable');
select tests.reset_actor();

create temp table t_wish as
  select w.id, w.identity_mode, c.author_id from public.wishes w join public.wish_contents c on c.wish_id = w.id
  where w.tree_id = (select id from t_tree);
grant select on t_wish to anon, authenticated;

select is((select display_name from public.wishes w join t_wish t using (id) where t.identity_mode = 'secret'), null,
          'secret wish stores no display name');

-- Tree page listing (metadata only)
select tests.act_as_visitor();
select is((select count(*)::int from public.get_tree_wishes((select slug from t_tree), 1)), 2, 'visitor sees 2 ornaments on page 1');
select is((select array_agg(display_name order by slot)::text from public.get_tree_wishes((select slug from t_tree), 1)),
          '{NULL,NULL}', 'before Christmas the ornaments carry no sender names');
select is((select count(*)::int from public.get_tree_wishes((select slug from t_tree), 2)), 0, 'page 2 is empty');
select throws_ok($$ select * from public.get_tree_wishes((select slug from t_tree), 0) $$, 'P0001', 'INVALID_PAGE', 'page must be ≥ 1');
select results_eq($$ select trait, wish_count from public.get_tree_trait_counts((select slug from t_tree)) $$,
                  $$ values ('kind', 2), ('fun', 1) $$, 'trait counts for category tabs');
select is((select count(*)::int from public.get_top_fans((select slug from t_tree))), 0,
          'before Christmas top fans name nobody (sender names are sealed)');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000c', true);
select is((select bool_or(is_mine) from public.get_tree_wishes((select slug from t_tree), 1) where slot = 0), true,
          'guest sees which ornament is theirs');
select tests.reset_actor();

-- ---------- Reading rules BEFORE the reveal -----------------------------------
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select message from public.read_wish((select id from t_wish where identity_mode = 'secret'))), 'A secret note',
          'author can always read their own wish');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select results_eq($$ select can_read, locked_reason, message from public.read_wish((select id from t_wish where identity_mode = 'signed')) $$,
                  $$ values (false, 'NOT_REVEALED', null::text) $$, 'owner cannot read before the reveal date');
select is((select display_name from public.read_wish((select id from t_wish where identity_mode = 'signed'))), null,
          'owner cannot see who signed a wish before Christmas');
select is((select reveal_at from public.read_wish((select id from t_wish where identity_mode = 'signed'))), tests.christmas(),
          'the wish says it opens on 25 December');
select throws_ok($$ select display_name from public.wishes $$, '42501', null, 'owner cannot read sender names from the table');
select is((select count(*)::int from public.wishes), 2, 'owner sees wish metadata on their tree');
select tests.reset_actor();

select tests.act_as_visitor();
select results_eq($$ select can_read, locked_reason from public.read_wish((select id from t_wish where identity_mode = 'signed')) $$,
                  $$ values (false, 'NOT_REVEALED') $$, 'visitor cannot read before the reveal');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.wishes), 1, 'writer sees only their own wish metadata');
select is((select count(*)::int from public.get_my_wishes()), 1, 'get_my_wishes lists the writer''s wishes');
select tests.reset_actor();

-- ---------- Reading rules AFTER the reveal ------------------------------------
select tests.set_clock(tests.christmas() + interval '1 hour');

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select results_eq($$ select can_read, message from public.read_wish((select id from t_wish where identity_mode = 'secret')) $$,
                  $$ values (true, 'A secret note') $$, 'owner reads wishes after the reveal');
select is((select display_name from public.read_wish((select id from t_wish where identity_mode = 'secret'))), null,
          'owner still cannot see who wrote a secret wish');
select is((select display_name from public.read_wish((select id from t_wish where identity_mode = 'signed'))), 'Guesty',
          'on Christmas Day the owner sees who signed');
select results_eq($$ select display_name, wish_count from public.get_top_fans((select slug from t_tree)) $$,
                  $$ values ('Guesty', 1) $$, 'top fans counts opened signed wishes only');
select tests.reset_actor();

select tests.act_as_visitor();
select is((select message from public.read_wish((select id from t_wish where identity_mode = 'signed'))), 'Merry Christmas!',
          'visitor reads a PUBLIC wish after the reveal');
select results_eq($$ select can_read, locked_reason, message from public.read_wish((select id from t_wish where identity_mode = 'secret')) $$,
                  $$ values (false, 'PRIVATE', null::text) $$, 'visitor cannot read a private wish, even after the reveal');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.delete_my_wish((select id from t_wish where identity_mode = 'secret')) $$,
                 'P0001', 'WISH_LOCKED', 'wishes cannot be deleted after the reveal');
select tests.reset_actor();

select tests.set_clock(tests.christmas() - interval '24 days');

-- ---------- Pagination, closing, rate limits ------------------------------------
update public.trees set wish_count = 12 where id = (select id from t_tree);  -- positions jump ahead
select tests.act_as('00000000-0000-0000-0000-00000000000d');
select results_eq($$ select page, slot from tests.create_wish((select slug from t_tree), 'page two!', 'bell', 'holly', 'secret') $$,
                  $$ values (1, 2) $$, 'pages are dense: the next wish follows the visible ones, whatever its position');
select tests.reset_actor();
select is((select total_pages from public.get_public_tree((select slug from t_tree))), 1, 'total_pages counts visible wishes');

update public.trees set accepting_wishes = false where id = (select id from t_tree);
select tests.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), 'late', 'bell', 'holly', 'secret') $$,
                 'P0001', 'TREE_CLOSED', 'closed trees reject wishes');
select tests.reset_actor();
update public.trees set accepting_wishes = true, closes_at = now() + interval '1 second' where id = (select id from t_tree);
update public.trees set closes_at = clock_timestamp() - interval '1 second', created_at = now() - interval '1 day'
 where id = (select id from t_tree);
select tests.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), 'late', 'bell', 'holly', 'secret') $$,
                 'P0001', 'TREE_CLOSED', 'trees past closes_at reject wishes');
select tests.reset_actor();
update public.trees set closes_at = null where id = (select id from t_tree);

select tests.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok($$ select tests.create_wish((select slug from t_tree), 'spam ' || g, 'bell', 'holly', 'secret') from generate_series(1, 9) g $$,
                'up to 10 wishes per 10 minutes');
select throws_ok($$ select * from tests.create_wish((select slug from t_tree), 'one too many', 'bell', 'holly', 'secret') $$,
                 'P0001', 'RATE_LIMITED', '11th wish within 10 minutes is rate limited');
select tests.reset_actor();

-- ---------- Notifications -------------------------------------------------------
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-00000000000a'), 12,
          'owner is notified of every new wish');
select is((select payload ->> 'display_name' from public.notifications
            where wish_id = (select id from t_wish where identity_mode = 'secret')), null,
          'notification for a secret wish carries no name');
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ update public.notifications set read_at = now() $$, 'owner marks notifications read');
select throws_ok($$ update public.notifications set type = 'system' $$, '42501', null, 'notification type is immutable');
select tests.reset_actor();
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.notifications), 0, 'users cannot see others'' notifications');
select tests.reset_actor();

-- ---------- Moderation ----------------------------------------------------------
select tests.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.set_wish_status((select id from t_wish where identity_mode = 'signed'), 'hidden') $$,
                 'P0001', 'FORBIDDEN', 'strangers cannot hide wishes');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_wish_status((select id from t_wish where identity_mode = 'signed'), 'hidden') $$,
                'owner hides a wish');
select throws_ok($$ select public.set_wish_status((select id from t_wish where identity_mode = 'signed'), 'removed') $$,
                 'P0001', 'FORBIDDEN', 'owners cannot permanently remove (admin only)');
select tests.reset_actor();

select tests.act_as_visitor();
select is((select count(*)::int from public.get_tree_wishes((select slug from t_tree), 1)), 11, 'hidden wish disappears from the tree');
select throws_ok($$ select * from public.read_wish((select id from t_wish where identity_mode = 'signed')) $$,
                 'P0001', 'WISH_NOT_FOUND', 'hidden wish cannot be opened by visitors');
select tests.reset_actor();

-- ---------- Reports -------------------------------------------------------------
select tests.act_as('00000000-0000-0000-0000-00000000000c', true);
select lives_ok($$ select public.report_wish((select id from t_wish where identity_mode = 'secret'), 'spam', 'test') $$,
                'guest reports a wish');
select throws_ok($$ select public.report_wish((select id from t_wish where identity_mode = 'secret'), 'spam') $$,
                 'P0001', 'ALREADY_REPORTED', 'one report per person per wish');
select is((select count(*)::int from public.content_reports), 1, 'reporter sees their own report');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.content_reports), 0, 'tree owner cannot see who reported');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000e');
select is((select count(*)::int from public.content_reports where reporter_id::text like '00000000-0000-0000-0000-%'), 1, 'admin sees all reports (this test''s one)');
select lives_ok($$ update public.content_reports set status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now() $$,
                'admin resolves a report');
select lives_ok($$ select public.set_wish_status((select id from t_wish where identity_mode = 'secret'), 'removed') $$,
                'admin removes a wish');
select tests.reset_actor();

-- ---------- Visitors & stats ------------------------------------------------------
select tests.act_as_visitor();
select lives_ok($$ select public.record_visit((select slug from t_tree), 'browser-key-1234567890') $$, 'visit recorded');
select lives_ok($$ select public.record_visit((select slug from t_tree), 'browser-key-1234567890') $$, 'repeat visit recorded');
select throws_ok($$ select public.record_visit((select slug from t_tree), 'short') $$, 'P0001', 'INVALID_VISITOR_KEY',
                 'visitor key must be a random id');
select throws_ok($$ select * from public.visitors $$, '42501', null, 'visitors table is not readable by visitors');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.record_visit((select slug from t_tree), 'owner-browser-123456789') $$, 'owner visit ignored');
select results_eq($$ select unique_visitors, total_visits from public.get_tree_stats((select slug from t_tree)) $$,
                  $$ values (1, 1) $$, 'one unique visitor; repeat within 30 min not double-counted; owner excluded');
select tests.reset_actor();

select tests.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select * from public.get_tree_stats((select slug from t_tree)) $$, 'P0001', 'FORBIDDEN', 'stats are owner-only');
select tests.reset_actor();

-- ---------- Author deletes before reveal; cascade on tree delete -----------------
select tests.act_as('00000000-0000-0000-0000-00000000000c', true);
select lives_ok($$ select public.delete_my_wish((select id from t_wish where identity_mode = 'signed')) $$,
                'author deletes own wish before the reveal');
select tests.reset_actor();
select is((select count(*)::int from public.fan_stats where fan_id = '00000000-0000-0000-0000-00000000000c'), 0,
          'fan stats are decremented when a signed wish is deleted');

select tests.act_as('00000000-0000-0000-0000-00000000000d');
delete from public.trees where id = (select id from t_tree);
select tests.reset_actor();
select is((select count(*)::int from public.trees where id = (select id from t_tree)), 1, 'nobody but the owner can delete a tree');

select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ delete from public.trees where id = (select id from t_tree) $$, 'owner deletes their tree');
select tests.reset_actor();
select is((select count(*)::int from public.wishes where id in (select id from t_wish)), 0, 'deleting a tree removes its wishes');
select is((select count(*)::int from public.wish_contents where wish_id in (select id from t_wish)), 0, 'and their sealed contents');

-- ---------- Catalog is read-only to clients ------------------------------------------
select tests.act_as_visitor();
select ok((select count(*) from public.decorations) = 26, 'visitors can read the catalog');
select throws_ok($$ insert into public.decorations (id, name, category, image_path) values ('x', 'x', 'other', '/assets/x.png') $$,
                 '42501', null, 'catalog cannot be modified by clients');
select tests.reset_actor();

select * from finish();
rollback;
