-- =============================================================================
-- Everwish 0023 · Classic Pine without the white edge
--
-- The Classic Pine cut-out kept a thin white rim from its white background
-- (visible on dark and red scenes). The cleaned picture is a new file, so no
-- browser or image cache can show the old one. Same shape, so the geometry
-- set in 0021 still fits.
-- =============================================================================

update public.tree_templates
   set image_path = '/assets/tree-designs/classic-pine-clean.png'
 where id = 'classic-pine';
