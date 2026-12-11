-- =============================================================================
-- Customization engine: placements, save (validation + optimistic locking),
-- history / restore, and the access surface (pgTAP)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', false)::text, true);
end $$;
create function tests.reset_actor() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- A slot of a design (guaranteed inside its placement area) as a placement
create function tests.at_slot(p_template text, p_slot int, p_decoration text, p_extra jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('decorationId', p_decoration,
                            'x', g->'slots'->p_slot->0, 'y', g->'slots'->p_slot->1,
                            'scale', 1, 'rotation', 0, 'layer', 'front', 'z', p_slot) || p_extra
    from (select geometry g from public.tree_templates where id = p_template) t
$$;
create function tests.cfg(p_patch jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object(
    'templateId', 'classic-pine', 'backgroundId', 'aurora-sky', 'musicTrackId', null,
    'lightsEnabled', true, 'lightStyle', 'warm', 'snowfall', false,
    'decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red'),
                                     tests.at_slot('classic-pine', 1, 'bauble-gold'))) || p_patch
$$;
create function tests.save(p_version int, p_config jsonb) returns int language sql as $$
  select version from public.save_tree_customization('custTree', p_version, p_config)
$$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, is_anonymous, aud, role, raw_user_meta_data) values
  ('30000000-0000-0000-0000-00000000000a', 'cara@test.dev', false, 'authenticated', 'authenticated', '{}'),
  ('30000000-0000-0000-0000-00000000000b', 'dan@test.dev',  false, 'authenticated', 'authenticated', '{}');

select tests.act_as('30000000-0000-0000-0000-00000000000a');
select lives_ok($$ select * from public.publish_tree(gen_random_uuid(), 'cara_tree', 'Cara', 'Cara', 'Cara''s tree', 'classic-pine',
                   'aurora-sky', null, true, '{bauble-red,star-gold,star-silver}') $$, 'publish');
select tests.reset_actor();
update public.trees set slug = 'custTree' where owner_id = '30000000-0000-0000-0000-00000000000a';

-- ---------- Published starter layout ---------------------------------------------
select results_eq(
  $$ select decoration_id from public.tree_decorations d join public.trees t on t.id = d.tree_id where t.slug = 'custTree' order by z $$,
  $$ values ('bauble-red'), ('star-gold') $$, 'publish places ornaments + one topper (the second topper is dropped)');
select ok((select public.point_in_area(d.x, d.y, tt.geometry->'area')
             from public.tree_decorations d join public.trees t on t.id = d.tree_id
             join public.tree_templates tt on tt.id = t.template_id
            where t.slug = 'custTree' and d.decoration_id = 'bauble-red'), 'starter ornament hangs inside the tree');

-- ---------- Every design has usable geometry -----------------------------------------
select is((select count(*)::int from public.tree_templates where is_active and not public.is_valid_tree_geometry(geometry)), 0,
          'every active design has valid geometry');
select is((select count(*)::int from public.tree_templates t, jsonb_array_elements(t.geometry->'slots') s
            where t.is_active and not public.point_in_area((s->>0)::numeric, (s->>1)::numeric, t.geometry->'area', 0)), 0,
          'every default slot lies inside its design''s placement area');
select throws_ok($$ update public.tree_templates set geometry = '{"aspect":1}' where id = 'classic-pine' $$,
                 '23514', null, 'malformed geometry is rejected by the catalog');

-- ---------- Read / save as the owner --------------------------------------------------
select tests.act_as('30000000-0000-0000-0000-00000000000a');
select results_eq($$ select version, config->>'templateId', jsonb_array_length(config->'decorations') from public.get_tree_customization('custTree') $$,
                  $$ values (1, 'classic-pine', 2) $$, 'owner loads the current configuration');

select is(tests.save(1, tests.cfg('{"lightStyle":"icy","snowfall":true}')), 2, 'save bumps the version');
select results_eq($$ select light_style, snowfall from public.tree_customizations c join public.trees t on t.id = c.tree_id where t.slug = 'custTree' $$,
                  $$ values ('icy', true) $$, 'options saved');
select throws_ok($$ select tests.save(1, tests.cfg()) $$, 'P0001', 'VERSION_CONFLICT', 'stale editor is rejected');

-- Switching design: placements must be valid for the new design's area.
select is(tests.save(2, tests.cfg(jsonb_build_object('templateId', 'golden-luxe', 'backgroundId', 'starry-forest',
            'decorations', jsonb_build_array(
              tests.at_slot('golden-luxe', 0, 'bauble-red', '{"layer":"back","z":0,"scale":1.5,"rotation":-30}'),
              tests.at_slot('golden-luxe', 2, 'bauble-gold'),
              jsonb_build_object('decorationId', 'star-gold', 'x', 50, 'y', 2, 'scale', 1.3, 'rotation', 0, 'layer', 'front', 'z', 5))))),
          3, 'save with a different design, layers and a topper');
select results_eq($$ select template_id from public.trees where slug = 'custTree' $$, $$ values ('golden-luxe') $$, 'tree design updated');
select results_eq($$ select config->'decorations'->0->>'decorationId', config->'decorations'->0->>'layer',
                            (config->'decorations'->0->>'scale')::numeric, (config->'decorations'->0->>'rotation')::int
                       from public.get_tree_customization('custTree') $$,
                  $$ values ('bauble-red', 'back', 1.5, -30) $$, 'config lists back-layer decorations first, with scale and rotation');
select results_eq($$ select config->>'backgroundId', config->'musicTrackId' from public.get_public_tree('custTree') $$,
                  $$ values ('starry-forest', 'null'::jsonb) $$, 'public page sees the saved configuration');

-- ---------- Validation ---------------------------------------------------------------
select throws_ok($$ select tests.save(3, tests.cfg('{"templateId":"nope"}')) $$,         'P0001', 'INVALID_TEMPLATE',   'unknown design');
select throws_ok($$ select tests.save(3, tests.cfg('{"backgroundId":"nope"}')) $$,       'P0001', 'INVALID_BACKGROUND', 'unknown background');
select throws_ok($$ select tests.save(3, tests.cfg('{"musicTrackId":"nope"}')) $$,       'P0001', 'INVALID_MUSIC',      'unknown music');
select throws_ok($$ select tests.save(3, tests.cfg('{"musicTrackId":5}')) $$,            'P0001', 'INVALID_MUSIC',      'music must be a string or null');
select throws_ok($$ select tests.save(3, tests.cfg('{"lightStyle":"disco"}')) $$,        'P0001', 'INVALID_OPTIONS',    'unknown light style');
select throws_ok($$ select tests.save(3, tests.cfg('{"snowfall":"yes"}')) $$,            'P0001', 'INVALID_OPTIONS',    'snowfall must be boolean');
select throws_ok($$ select tests.save(3, tests.cfg('{"decorations":{}}')) $$,            'P0001', 'INVALID_CONFIG',     'decorations must be a list');
select throws_ok($$ select tests.save(3, '[]') $$,                                       'P0001', 'INVALID_CONFIG',     'config must be an object');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations',
                     (select jsonb_agg(tests.at_slot('classic-pine', 0, 'bauble-red')) from generate_series(1, 41))))) $$,
                 'P0001', 'TOO_MANY_DECORATIONS', 'max 40 decorations');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'nope'))))) $$,
                 'P0001', 'INVALID_DECORATION', 'unknown decoration');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red', '{"scale":3}'))))) $$,
                 'P0001', 'INVALID_PLACEMENT', 'scale out of range');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red', '{"rotation":181}'))))) $$,
                 'P0001', 'INVALID_PLACEMENT', 'rotation out of range');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red', '{"layer":"middle"}'))))) $$,
                 'P0001', 'INVALID_PLACEMENT', 'unknown layer');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red', '{"x":"10"}'))))) $$,
                 'P0001', 'INVALID_PLACEMENT', 'coordinates must be numbers');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(tests.at_slot('classic-pine', 0, 'bauble-red', '{"x":1,"y":99}'))))) $$,
                 'P0001', 'PLACEMENT_OUTSIDE_TREE', 'ornaments must hang on the tree');
select throws_ok($$ select tests.save(3, tests.cfg(jsonb_build_object('decorations', jsonb_build_array(
                     tests.at_slot('classic-pine', 0, 'star-gold'), tests.at_slot('classic-pine', 1, 'star-silver'))))) $$,
                 'P0001', 'TOO_MANY_TOPPERS', 'one topper per tree');
select results_eq($$ select version from public.get_tree_customization('custTree') $$, $$ values (3) $$, 'failed saves change nothing');

-- ---------- History and restore --------------------------------------------------------
select results_eq($$ select version, template_id, decoration_count from public.get_tree_customization_history('custTree') $$,
                  $$ values (3, 'golden-luxe', 3), (2, 'classic-pine', 2), (1, 'classic-pine', 2) $$, 'history lists saved versions, newest first');
select is(public.get_tree_customization_version('custTree', 1)->>'lightStyle', 'warm', 'an old version can be loaded');
select throws_ok($$ select public.get_tree_customization_version('custTree', 99) $$, 'P0001', 'VERSION_NOT_FOUND', 'missing version');
select is(tests.save(3, public.get_tree_customization_version('custTree', 1)), 4, 'restoring = saving an old version as the new one');
select is((select config from public.get_tree_customization('custTree')) - 'version',
          public.get_tree_customization_version('custTree', 1), 'restored configuration matches the old version exactly');

select lives_ok($$ select tests.save(v, tests.cfg()) from generate_series(4, 27) v $$, 'many saves');
select results_eq($$ select count(*)::int, min(version), max(version) from public.get_tree_customization_history('custTree') $$,
                  $$ values (20, 9, 28) $$, 'history keeps the last 20 versions');
select tests.reset_actor();

-- ---------- Access surface -------------------------------------------------------------------
select tests.act_as('30000000-0000-0000-0000-00000000000b');
select throws_ok($$ select * from public.get_tree_customization('custTree') $$, 'P0001', 'TREE_NOT_FOUND', 'other users cannot open the editor');
select throws_ok($$ select tests.save(28, tests.cfg()) $$, 'P0001', 'TREE_NOT_FOUND', 'other users cannot save');
select throws_ok($$ select * from public.get_tree_customization_history('custTree') $$, 'P0001', 'TREE_NOT_FOUND', 'other users cannot read history');
select is_empty($$ select 1 from public.tree_decorations d join public.trees t on t.id = d.tree_id where t.slug = 'custTree' $$,
                'placements of other users are invisible (RLS)');
select throws_ok($$ insert into public.tree_decorations (tree_id, decoration_id, x, y) select id, 'bauble-red', 50, 50 from public.trees where slug = 'custTree' $$,
                 '42501', null, 'no direct writes to placements');
select throws_ok($$ select * from public.tree_customization_versions $$, '42501', null, 'version snapshots are sealed');
select tests.reset_actor();

select tests.act_as('30000000-0000-0000-0000-00000000000a');
select throws_ok($$ update public.tree_decorations set x = 1 $$, '42501', null, 'owners write only through save_tree_customization');
select isnt_empty($$ select 1 from public.tree_decorations d join public.trees t on t.id = d.tree_id where t.slug = 'custTree' $$,
                  'owners can read their placements');
select tests.reset_actor();

reset role;
select ok(not has_function_privilege('anon', 'public.save_tree_customization(text, integer, jsonb)', 'execute'), 'anon cannot save');
select ok(not has_function_privilege('anon', 'public.get_tree_customization(text)', 'execute'), 'anon cannot open the editor');
select ok(not has_function_privilege('authenticated', 'public.tree_config(uuid)', 'execute'), 'internal config builder is not callable');
select ok(not has_table_privilege('anon', 'public.tree_decorations', 'select'), 'anon cannot read placements table');

select * from finish();
rollback;
