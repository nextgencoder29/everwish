-- =============================================================================
-- Public tree page: URL resolution, retired catalog items, public surface (pgTAP)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, is_anonymous, aud, role) values
  ('40000000-0000-0000-0000-00000000000a', 'pia@test.dev', false, 'authenticated', 'authenticated'),
  ('40000000-0000-0000-0000-00000000000b', 'raf@test.dev', false, 'authenticated', 'authenticated'),
  ('40000000-0000-0000-0000-00000000000c', 'nou@test.dev', false, 'authenticated', 'authenticated');
update public.profiles set username = 'pia_tree' where id = '40000000-0000-0000-0000-00000000000a';
update public.profiles set username = 'raf_tree' where id = '40000000-0000-0000-0000-00000000000b';
-- user c has no username (and no tree)

insert into public.trees (owner_id, slug, template_id, title, owner_name, created_at) values
  ('40000000-0000-0000-0000-00000000000a', 'piaOlder', 'classic-pine', 'Old tree', 'Pia', now() - interval '2 days'),
  ('40000000-0000-0000-0000-00000000000a', 'piaNewer', 'golden-luxe', 'New tree', 'Pia', now() - interval '1 day'),
  ('40000000-0000-0000-0000-00000000000b', 'rafTreeX', 'classic-pine', 'Raf tree', 'Raf', now());

-- ---------- /tree/{username}[/{tree}] ------------------------------------------------
set local role anon;
select results_eq($$ select username, slug from public.resolve_public_tree('pia_tree') $$,
                  $$ values ('pia_tree', 'piaNewer') $$, '/tree/{username} → the most recent tree');
select results_eq($$ select username, slug from public.resolve_public_tree('pia_tree', 'piaOlder') $$,
                  $$ values ('pia_tree', 'piaOlder') $$, '/tree/{username}/{tree} → that exact tree');
select results_eq($$ select username from public.resolve_public_tree('  PIA_Tree ') $$,
                  $$ values ('pia_tree') $$, 'usernames match case-insensitively; canonical spelling returned');
select is_empty($$ select * from public.resolve_public_tree('pia_tree', 'rafTreeX') $$, 'a tree under someone else''s username is not found');
select is_empty($$ select * from public.resolve_public_tree('nobody_here') $$, 'unknown username');
select is_empty($$ select * from public.resolve_public_tree('pia_tree', 'nope') $$, 'unknown tree');
select is_empty($$ select * from public.resolve_public_tree('') $$, 'empty username');
select is_empty($$ select * from public.resolve_public_tree(null) $$, 'null username');

-- each tree keeps its own configuration
select results_eq($$ select config->>'templateId' from public.get_public_tree('piaOlder') $$, $$ values ('classic-pine') $$, 'older tree renders its own design');
select results_eq($$ select config->>'templateId' from public.get_public_tree('piaNewer') $$, $$ values ('golden-luxe') $$, 'newer tree renders its own design');

-- ---------- What signed-out visitors can never get ------------------------------------
select ok(position('message' in pg_get_function_result('public.get_tree_wishes(text, integer)'::regprocedure)) = 0,
          'the wish list never carries message text');
select ok(position('email' in pg_get_function_result('public.get_public_tree(text)'::regprocedure)) = 0,
          'the public tree never carries an email');
select throws_ok($$ select * from public.wish_contents $$, '42501', null, 'wish messages are not readable directly');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'profiles (emails, settings) are not readable by visitors');
reset role;

-- ---------- Retired catalog items keep rendering ---------------------------------------
update public.decorations set is_active = false where id = 'bell';
update public.tree_templates set is_active = false where id = 'classic-pine';
set local role anon;
select isnt_empty($$ select 1 from public.decorations where id = 'bell' $$, 'retired decorations stay readable (existing trees and wishes use them)');
select isnt_empty($$ select 1 from public.tree_templates where id = 'classic-pine' $$, 'retired designs stay readable');
select results_eq($$ select is_active from public.decorations where id = 'bell' $$, $$ values (false) $$, 'and are marked retired, so pickers hide them');
reset role;

-- …but cannot be chosen for anything new
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"40000000-0000-0000-0000-00000000000c","role":"authenticated","is_anonymous":false}', true);
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'nou_tree', 'Nou', 'Nou', 'Nou''s tree', 'snowy-pine',
                   'aurora-sky', null, true, '{bell}') $$,
                 'P0001', 'INVALID_DECORATION', 'retired decorations cannot be added');
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'nou_tree', 'Nou', 'Nou', 'Nou''s tree', 'classic-pine',
                   'aurora-sky', null, true, '{}') $$,
                 'P0001', 'INVALID_TEMPLATE', 'retired designs cannot be chosen');
reset role;
select throws_ok($$ select * from public.submit_wish('40000000-0000-0000-0000-00000000000c', 'rafTreeX', 'hi', 'bell', 'holly', 'secret') $$,
                 'P0001', 'INVALID_DECORATION', 'retired decorations cannot be used for wishes');

select * from finish();
rollback;
