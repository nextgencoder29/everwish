-- A red heart, as an ornament and as a tree topper. The artwork is the existing
-- heart, recoloured red (public/assets/ornaments-hd/heart-red.png, 2x the HD size).
-- The original heart becomes "Pink Heart" so the two are easy to tell apart.

update public.decorations set sort_order = sort_order + 2 where sort_order > 17;
update public.decorations set name = 'Pink Heart' where id = 'heart';

insert into public.decorations (id, name, category, image_path, sort_order, kind, default_scale) values
  ('heart-red',        'Red Heart', 'heart', '/assets/ornaments-hd/heart-red.png', 18, 'ornament', 1),
  ('heart-red-topper', 'Red Heart', 'heart', '/assets/ornaments-hd/heart-red.png', 19, 'topper',   1.3)
on conflict (id) do nothing;
