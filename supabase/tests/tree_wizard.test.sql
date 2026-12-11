-- =============================================================================
-- Tree creation wizard: usernames, drafts, publish_tree (pgTAP)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.act_as(p_uid uuid, p_guest boolean default false) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', p_guest)::text, true);
end $$;
create function tests.reset_actor() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, is_anonymous, aud, role, raw_user_meta_data) values
  ('10000000-0000-0000-0000-00000000000a', 'ana@test.dev', false, 'authenticated', 'authenticated', '{"display_name":"Ana"}'),
  ('10000000-0000-0000-0000-00000000000b', 'ben@test.dev', false, 'authenticated', 'authenticated', '{}'),
  ('10000000-0000-0000-0000-00000000000c', null,           true,  'authenticated', 'authenticated', '{}');

-- Reusable publish call for Ana
create function tests.publish_ana(p_request uuid, p_username text default 'ana_tree')
returns table (tree_id uuid, slug text, created boolean) language sql as $$
  select * from public.publish_tree(p_request, p_username, 'Ana Lopez', 'Ana', 'Ana''s tree', 'golden-luxe',
                                    'aurora-sky', 'winter-night', false, '{bauble-gold,star-gold}')
$$;
grant execute on function tests.publish_ana(uuid, text) to authenticated;

-- ---------- username rules -------------------------------------------------------
select tests.act_as('10000000-0000-0000-0000-00000000000a');
select results_eq($$ select available, reason from public.check_username('Ana_Tree') $$, $$ values (true, null::text) $$, 'free username is available (case-insensitive)');
select results_eq($$ select username from public.check_username('  Ana_Tree ') $$, $$ values ('ana_tree') $$, 'username is normalised');
select results_eq($$ select reason from public.check_username('ab') $$, $$ values ('USERNAME_INVALID') $$, 'too short');
select results_eq($$ select reason from public.check_username('_ana') $$, $$ values ('USERNAME_INVALID') $$, 'cannot start with _');
select results_eq($$ select reason from public.check_username('ana-tree') $$, $$ values ('USERNAME_INVALID') $$, 'only letters, digits, _');
select results_eq($$ select reason from public.check_username(repeat('a', 21)) $$, $$ values ('USERNAME_INVALID') $$, 'max 20 chars');
select results_eq($$ select reason from public.check_username('Admin') $$, $$ values ('USERNAME_RESERVED') $$, 'reserved names blocked');
select throws_ok($$ update public.profiles set username = 'sneaky' where id = auth.uid() $$, '42501', null, 'username can only be set by publish_tree');
select tests.reset_actor();

-- ---------- drafts ("save progress") ---------------------------------------------
select tests.act_as('10000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.tree_drafts (user_id, step, data) values (auth.uid(), 3, '{"ownerName":"Ana"}') $$, 'user saves a draft');
select lives_ok($$ update public.tree_drafts set step = 4 where user_id = auth.uid() $$, 'user updates their draft');
select throws_ok($$ insert into public.tree_drafts (user_id, step) values ('10000000-0000-0000-0000-00000000000b', 1) $$, '42501', null, 'cannot write someone else''s draft');
select throws_ok($$ update public.tree_drafts set step = 9 where user_id = auth.uid() $$, '23514', null, 'step must be 1..7');
select tests.reset_actor();

select tests.act_as('10000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.tree_drafts), 0, 'drafts are private');
select tests.reset_actor();

select tests.act_as('10000000-0000-0000-0000-00000000000c', true);
select throws_ok($$ insert into public.tree_drafts (user_id) values (auth.uid()) $$, '42501', null, 'guests cannot save drafts');
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'guesty', 'G', 'G', 'G', 'classic-pine', 'aurora-sky', null, true, '{}') $$,
                 'P0001', 'REGISTERED_ACCOUNT_REQUIRED', 'guests cannot publish');
select tests.reset_actor();

-- ---------- publish --------------------------------------------------------------
select tests.act_as('10000000-0000-0000-0000-00000000000a');
select hasnt_function('public', 'publish_tree', array['uuid', 'text', 'text', 'text', 'text', 'text', 'text', 'text', 'boolean', 'text[]', 'timestamp with time zone'],
                      'no custom reveal date can be set when publishing');
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'ana_tree', 'A', 'A', 'A', 'nope', 'aurora-sky', null, true, '{}') $$,
                 'P0001', 'INVALID_TEMPLATE', 'template must exist');
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'ana_tree', 'A', 'A', 'A', 'classic-pine', 'aurora-sky', null, true, '{unicorn}') $$,
                 'P0001', 'INVALID_DECORATION', 'starter decorations must exist');
select is((select count(*)::int from public.trees), 0, 'failed publishes leave nothing behind');

select results_eq($$ select created from tests.publish_ana('20000000-0000-0000-0000-000000000001') $$, $$ values (true) $$, 'publish creates the tree');
select tests.reset_actor();

create temp table t_pub as select t.slug, t.id from public.trees t where owner_id = '10000000-0000-0000-0000-00000000000a';
grant select on t_pub to authenticated;

select matches((select slug from t_pub), '^[2-9a-zA-Z]{8}$', 'public URL slug generated');
select results_eq(
  $$ select template_id, title, owner_name from public.trees where id = (select id from t_pub) $$,
  $$ values ('golden-luxe', 'Ana''s tree', 'Ana') $$, 'tree saved with chosen design');
select results_eq(
  $$ select background_id, music_track_id, lights_enabled, version from public.tree_customizations where tree_id = (select id from t_pub) $$,
  $$ values ('aurora-sky', 'winter-night', false, 1) $$, 'customization saved');
select results_eq(
  $$ select decoration_id, layer from public.tree_decorations where tree_id = (select id from t_pub) order by z $$,
  $$ values ('bauble-gold', 'front'), ('star-gold', 'front') $$, 'starter decorations placed on the tree');
select results_eq(
  $$ select d.x, d.y from public.tree_decorations d
      where d.tree_id = (select id from t_pub) and d.decoration_id = 'star-gold' $$,
  $$ select (t.geometry->'topper'->>0)::numeric(5,2), (t.geometry->'topper'->>1)::numeric(5,2) from public.tree_templates t where t.id = 'golden-luxe' $$,
  'the topper sits on the design''s topper anchor');
select results_eq($$ select username, display_name from public.profiles where id = '10000000-0000-0000-0000-00000000000a' $$,
                  $$ values ('ana_tree', 'Ana Lopez') $$, 'username and display name saved on the profile');
select is((select count(*)::int from public.tree_drafts where user_id = '10000000-0000-0000-0000-00000000000a'), 0, 'draft is cleared after publishing');

select tests.act_as('10000000-0000-0000-0000-00000000000a');
select results_eq($$ select slug, created from tests.publish_ana('20000000-0000-0000-0000-000000000001') $$,
                  $$ select slug, false from t_pub $$, 'repeating the same request returns the same tree (idempotent)');
select is((select count(*)::int from public.trees), 1, 'no duplicate tree on double submit');
select results_eq($$ select available from public.check_username('ana_tree') $$, $$ values (true) $$, 'your own username counts as available to you');
select tests.reset_actor();

select tests.act_as('10000000-0000-0000-0000-00000000000b');
select results_eq($$ select available, reason from public.check_username('ANA_TREE') $$, $$ values (false, 'USERNAME_TAKEN') $$, 'taken usernames are reported');
select throws_ok($$ select * from public.publish_tree(gen_random_uuid(), 'ana_tree', 'Ben', 'Ben', 'Ben''s tree', 'classic-pine', 'aurora-sky', null, true, '{}') $$,
                 'P0001', 'USERNAME_TAKEN', 'publish refuses a taken username');
select results_eq($$ select owner_username, array(select jsonb_array_elements(config->'decorations')->>'decorationId'), is_owner
                     from public.get_public_tree((select slug from t_pub)) $$,
                  $$ values ('ana_tree', '{bauble-gold,star-gold}'::text[], false) $$, 'public tree exposes username and its saved configuration');
select tests.reset_actor();

-- tree limit
update public.trees set creation_request_id = null where owner_id = '10000000-0000-0000-0000-00000000000a';
insert into public.trees (owner_id, template_id, title, owner_name)
  select '10000000-0000-0000-0000-00000000000a', 'classic-pine', 'extra ' || g, 'Ana' from generate_series(1, 9) g;
select tests.act_as('10000000-0000-0000-0000-00000000000a');
select throws_ok($$ select * from tests.publish_ana(gen_random_uuid()) $$, 'P0001', 'TREE_LIMIT_REACHED', 'max 10 trees per account');
select tests.reset_actor();

-- ── Function surface for signed-out visitors ───────────────────────────────
reset role;
select ok(not has_function_privilege('anon', 'public.check_username(text)', 'execute'), 'anon cannot probe usernames');
select ok(not has_function_privilege('anon', 'public.publish_tree(uuid, text, text, text, text, text, text, text, boolean, text[])', 'execute'),
  'anon cannot call publish_tree');
select ok(has_function_privilege('authenticated', 'public.check_username(text)', 'execute'), 'signed-in users can check usernames');
-- Every public function anon may execute is on this allowlist (catches forgotten revokes in future migrations).
select is(
  array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
          and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
        order by 1),
  array(select x from unnest(array[
    'get_leaderboard', 'get_public_tree', 'get_top_fans', 'get_tree_ornaments', 'get_tree_trait_counts', 'get_tree_wishes',
    'is_guest', 'read_wish', 'record_visit', 'resolve_public_tree', 'wishes_per_page'
  ]::text[]) x order by 1),
  'anon executes only allowlisted functions');

select * from finish();
rollback;
