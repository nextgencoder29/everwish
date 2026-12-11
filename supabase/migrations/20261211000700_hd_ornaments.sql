-- HD ornaments and toppers: 4x upscales of the same artwork (holes from the
-- original sheet cut-out filled, dark keyed rims removed). New folder so
-- browsers and the image optimizer don't keep serving the cached small files.
update public.decorations
set image_path = replace(image_path, '/assets/ornaments/', '/assets/ornaments-hd/')
where image_path like '/assets/ornaments/%';
