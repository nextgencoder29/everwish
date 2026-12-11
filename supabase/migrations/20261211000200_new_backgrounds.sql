-- =============================================================================
-- Everwish 0020 · New backgrounds
--
-- Five new scene images replace the background catalog. Four keep the IDs of
-- the scenes they replace (the files in public/assets/backgrounds/ changed);
-- Snowy Forest, Mountain Night and Frosty Lake are removed. Trees, and saved
-- versions, that used a removed background move to the closest new one.
-- =============================================================================

create temporary table background_moves (old_id text primary key, new_id text not null) on commit drop;
insert into background_moves values
  ('snowy-forest',   'starry-forest'),
  ('mountain-night', 'snowy-cabin-night'),
  ('frosty-lake',    'aurora-sky');

update public.tree_customizations c
   set background_id = m.new_id
  from background_moves m
 where c.background_id = m.old_id;

update public.tree_customization_versions v
   set config = jsonb_set(v.config, '{backgroundId}', to_jsonb(m.new_id))
  from background_moves m
 where v.config->>'backgroundId' = m.old_id;

delete from public.backgrounds where id in (select old_id from background_moves);

update public.backgrounds b
   set name = n.name, sort_order = n.sort_order, is_active = true
  from (values
    ('aurora-sky',        'Aurora Sky',        1),
    ('cozy-fireplace',    'Cozy Fireplace',    2),
    ('snowy-cabin-night', 'Snowy Cabin Night', 3),
    ('starry-forest',     'Starry Forest',     4),
    ('winter-village',    'Winter Village',    5)
  ) as n(id, name, sort_order)
 where b.id = n.id;
