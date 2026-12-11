-- =============================================================================
-- Everwish 0008 · Catalog data (from the "Complete Asset Pack" sheet, batch 01)
-- Display names are copied exactly as written on the sheet; spellings are pending
-- owner confirmation (see docs/design-intake/design-inventory.md, open items).
-- Ornament names are descriptive placeholders until the owner supplies names.
-- image paths point at files that will be added under /public when the original
-- asset files are delivered.
-- =============================================================================

insert into public.tree_templates (id, name, category, image_path, sort_order) values
  ('classic-pine',    'Classic Pine',    'classic', '/assets/trees/classic-pine.png',     1),
  ('snowy-pine',      'Snowy Pine',      'classic', '/assets/trees/snowy-pine.png',       2),
  ('lavender-glow',   'Laverder Glow',   'classic', '/assets/trees/lavender-glow.png',    3),
  ('cherry-blossom',  'Cherry Blossom',  'classic', '/assets/trees/cherry-blossom.png',   4),
  ('peppermint',      'Peppermint',      'classic', '/assets/trees/peppermint.png',       5),
  ('golden-luxe',     'Golden Luxs',     'classic', '/assets/trees/golden-luxe.png',      6),
  ('velvet-red',      'Velset Red',      'classic', '/assets/trees/velvet-red.png',       7),
  ('emerald-frost',   'Emerald Frost',   'classic', '/assets/trees/emerald-frost.png',    8),
  ('aurora-blue',     'Aurora Blue',     'classic', '/assets/trees/aurora-blue.png',      9),
  ('pastel-dream',    'Pastal Dreamt',   'classic', '/assets/trees/pastel-dream.png',    10),
  ('copper-glow',     'Copper Glow',     'classic', '/assets/trees/copper-glow.png',     11),
  ('starlit-white',   'Starlit White',   'classic', '/assets/trees/starlit-white.png',   12),
  ('mint-evergreen',  'Mint Evergreen',  'classic', '/assets/trees/mint-evergreen.png',  13),
  ('sakura-pink',     'Sakura Pink',     'classic', '/assets/trees/sakura-pink.png',     14),
  ('royal-blue',      'Royal Blue',      'classic', '/assets/trees/royal-blue.png',      15),
  ('classic-simple',  'Classic (Simple)','themed',  '/assets/variations/classic-simple.png', 101),
  ('elegant',         'Elegant',         'themed',  '/assets/variations/elegant.png',        102),
  ('luxury-gold',     'Luxury Gold',     'themed',  '/assets/variations/luxury-gold.png',    103),
  ('romantic-pink',   'Romantic Pink',   'themed',  '/assets/variations/romantic-pink.png',  104),
  ('ice-crystal',     'Ice Crystal',     'themed',  '/assets/variations/ice-crystal.png',    105),
  ('candy-festive',   'Candy Festive',   'themed',  '/assets/variations/candy-festive.png',  106),
  ('vintage-red',     'Vintage Red',     'themed',  '/assets/variations/vintage-red.png',    107),
  ('rainbow-glow',    'Rainbow Glow',    'themed',  '/assets/variations/rainbow-glow.png',   108);

insert into public.backgrounds (id, name, image_path, sort_order) values
  ('snowy-cabin-night', 'Snowy Cabin Night', '/assets/backgrounds/snowy-cabin-night.jpg', 1),
  ('snowy-forest',      'Snowy Forest',      '/assets/backgrounds/snowy-forest.jpg',      2),
  ('mountain-night',    'Mountain Night',    '/assets/backgrounds/mountain-night.jpg',    3),
  ('aurora-sky',        'Aurora Sky',        '/assets/backgrounds/aurora-sky.jpg',        4),
  ('cozy-fireplace',    'Cozy Fireplace',    '/assets/backgrounds/cozy-fireplace.jpg',    5),
  ('winter-village',    'Winter Village',    '/assets/backgrounds/winter-village.jpg',    6),
  ('frosty-lake',       'Frosty Lake',       '/assets/backgrounds/frosty-lake.jpg',       7),
  ('starry-forest',     'Starry Forest',     '/assets/backgrounds/starry-forest.jpg',     8);

insert into public.decorations (id, name, category, image_path, sort_order) values
  ('bauble-red',           'Red Bauble',            'bauble',    '/assets/ornaments/bauble-red.png',           1),
  ('bauble-gold',          'Gold Bauble',           'bauble',    '/assets/ornaments/bauble-gold.png',          2),
  ('bauble-silver',        'Silver Bauble',         'bauble',    '/assets/ornaments/bauble-silver.png',        3),
  ('bauble-rose-gold',     'Rose Gold Bauble',      'bauble',    '/assets/ornaments/bauble-rose-gold.png',     4),
  ('bauble-blue',          'Blue Bauble',           'bauble',    '/assets/ornaments/bauble-blue.png',          5),
  ('bauble-green',         'Green Bauble',          'bauble',    '/assets/ornaments/bauble-green.png',         6),
  ('bauble-frosted',       'Frosted Bauble',        'bauble',    '/assets/ornaments/bauble-frosted.png',       7),
  ('bauble-blush',         'Blush Bauble',          'bauble',    '/assets/ornaments/bauble-blush.png',         8),
  ('bauble-candy-swirl',   'Candy Swirl Bauble',    'bauble',    '/assets/ornaments/bauble-candy-swirl.png',   9),
  ('bauble-ruby',          'Ruby Bauble',           'bauble',    '/assets/ornaments/bauble-ruby.png',         10),
  ('bauble-amber',         'Amber Bauble',          'bauble',    '/assets/ornaments/bauble-amber.png',        11),
  ('bauble-pink',          'Pink Bauble',           'bauble',    '/assets/ornaments/bauble-pink.png',         12),
  ('snowflake-white',      'White Snowflake',       'snowflake', '/assets/ornaments/snowflake-white.png',     13),
  ('snowflake-gold',       'Gold Snowflake',        'snowflake', '/assets/ornaments/snowflake-gold.png',      14),
  ('star-gold',            'Gold Star',             'star',      '/assets/ornaments/star-gold.png',           15),
  ('star-silver',          'Silver Star',           'star',      '/assets/ornaments/star-silver.png',         16),
  ('heart',                'Heart',                 'heart',     '/assets/ornaments/heart.png',               17),
  ('bell',                 'Bell',                  'bell',      '/assets/ornaments/bell.png',                18),
  ('pinecone',             'Pinecone',              'nature',    '/assets/ornaments/pinecone.png',            19),
  ('gift-red',             'Red Gift',              'gift',      '/assets/ornaments/gift-red.png',            20),
  ('gift-white',           'White Gift',            'gift',      '/assets/ornaments/gift-white.png',          21),
  ('candy-cane',           'Candy Cane',            'treat',     '/assets/ornaments/candy-cane.png',          22),
  ('stocking',             'Stocking',              'other',     '/assets/ornaments/stocking.png',            23),
  ('gingerbread',          'Gingerbread',           'treat',     '/assets/ornaments/gingerbread.png',         24);

insert into public.wish_designs (id, name, image_path, placeholder, sort_order) values
  ('holly',          'Holly',          '/assets/wish-cards/holly.png',          'Write something warm…',     1),
  ('snowflake',      'Snowflake',      '/assets/wish-cards/snowflake.png',      'Share your wish…',          2),
  ('cherry-blossom', 'Cherry Blossom', '/assets/wish-cards/cherry-blossom.png', 'Write your heartfelt wish…', 3);

insert into public.music_tracks (id, title, mp3_path, ogg_path, sort_order) values
  ('everwish-theme',     'Everwish Theme',     '/audio/everwish_theme.mp3',     '/audio/everwish_theme.ogg',     1),
  ('winter-night',       'Winter Night',       '/audio/winter_night.mp3',       '/audio/winter_night.ogg',       2),
  ('cozy-fireplace',     'Cozy Fireplace',     '/audio/cozy_fireplace.mp3',     '/audio/cozy_fireplace.ogg',     3),
  ('magical-christmas',  'Magical Christmas',  '/audio/magical_christmas.mp3',  '/audio/magical_christmas.ogg',  4),
  ('soft-piano-wish',    'Soft Piano Wish',    '/audio/soft_piano_wish.mp3',    '/audio/soft_piano_wish.ogg',    5);
