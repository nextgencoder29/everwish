-- Wish cards become full letter designs (ribbon frame, North Pole letter,
-- candy-cane stationery) in place of the old corner-art cards. IDs stay the
-- same so every existing wish keeps a valid design and simply shows the new art.
update public.wish_designs d
set name = v.name, image_path = v.image_path, placeholder = v.placeholder
from (values
  ('holly',          'Ribbon Bow',   '/assets/wish-cards/ribbon-bow.jpg',   'Write something warm…'),
  ('snowflake',      'North Pole',   '/assets/wish-cards/north-pole.jpg',   'Share your Christmas wish…'),
  ('cherry-blossom', 'Candy Stripe', '/assets/wish-cards/candy-stripe.jpg', 'Write your heartfelt wish…')
) as v (id, name, image_path, placeholder)
where d.id = v.id;
