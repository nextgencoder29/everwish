-- =============================================================================
-- Everwish 0022 · Background scene paths
--
-- The background scenes moved from public/assets/backgrounds/ to
-- public/assets/scenes/ (new URLs, so no browser or image cache can show an
-- old picture). Points every background at its new file. Safe to run on a
-- database where 0020 already set these paths.
-- =============================================================================

update public.backgrounds
   set image_path = '/assets/scenes/' || id || '.jpg'
 where image_path is distinct from '/assets/scenes/' || id || '.jpg';
