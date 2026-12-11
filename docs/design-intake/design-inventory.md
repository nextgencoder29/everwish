# Everwish: design and asset inventory

Running record of everything received. Updated with each batch. No code yet.

---

## Batch 01: "Complete Asset Pack" overview sheet

Source: `batch-01/asset-pack-overview.jpg` (1536 × 1024, a single composite preview)

**Type:** asset catalogue, not an app screen. It defines the visual language and the asset
library that the screens will use.

### Asset library

| Group | Count | Items (names as written on the sheet) | Stated formats |
|---|---|---|---|
| Trees ("12 Unique Trees") | 15 shown | Classic Pine, Snowy Pine, Laverder Glow, Cherry Blossom, Peppermint, Golden Luxs, Velset Red, Emerald Frost, Aurora Blue, Pastal Dreamt, Copper Glow, Starlit White, Mint Evergreen, Sakura Pink, Royal Blue | PNG/SVG, transparent |
| Tree variations ("Themed Styles") | 8 | Classic (Simple), Elegant, Luxury Gold, Romantic Pink, Ice Crystal, Candy Festive, Vintage Red, Rainbow Glow | PNG/SVG, transparent |
| Ornaments | 24, unnamed | Baubles: red, gold, silver, rose-gold, blue, green, frosted silver, blush, red-white swirl, red, gold, pink. Then white snowflake, gold snowflake, gold star, silver star, heart, bell, pinecone, red gift, white-gold gift, candy cane, stocking, gingerbread man | PNG/SVG |
| Backgrounds | 5 | Aurora Sky, Cozy Fireplace, Snowy Cabin Night, Starry Forest, Winter Village (delivered as separate images, 1672 × 941; replaced the 8 sheet scenes in migration 0020) | JPG |
| Buttons, labelled | 8 | Create Tree, Save My Tree (primary gold); My Trees, Wishes, Lights, Preview, Share (outline); Decorate (primary gold) | PNG/SVG |
| Buttons, icon-only | 8 | back ←, forward →, refresh/undo, redo, heart, star, edit (pencil), delete (trash) | PNG/SVG |
| Wish cards | 3 | Holly ("Dear Akshuu…"), Snowflake ("Dear Friend…"), Cherry blossom ("Dear Loved One…") | PNG/SVG |
| Logo | 4 | Primary lockup (tree mark over wordmark), compact lockup, app icon on dark, app icon on light | PNG, SVG, AI (sheet says "MPS", probably EPS) |
| UI icons | 16 | home, tree, gift, heart, star, bell, music, settings, user, users, search, download, upload, lock, unlock, info | PNG/SVG |
| Music | 5 | everwish_theme, winter_night, cozy_fireplace, magical_christmas, soft_piano_wish | MP3/OGG, royalty-free |

### 1. Purpose
The brand and component sheet. Every screen will draw on these assets.

### 2. Layout of the sheet (for reference only)
A top bar holds the logo, a "Complete Asset Pack" pill and category links. Below it are
dark rounded panels laid out in three rows, each with a gold line icon and a title.

### 3. Components it implies
- **Tree picker item**: tree illustration with its name underneath.
- **Ornament tile**: square, dark background, ornament centred.
- **Background thumbnail**: 16:9, rounded, name underneath.
- **Primary button**: gold pill with dark text and a leading icon.
- **Secondary button**: dark pill with a thin gold/grey outline, light text and a leading icon.
- **Icon button**: circle with a gold outline and a gold glyph.
- **Wish card**: cream paper with ruled lines and a themed corner ornament. Text reads
  "Dear {name}," → a placeholder (e.g. "Write something warm…") → "Need a start? Tap one."
  → "From, Your name" and a `0/1000` counter.
- **Audio row**: play circle, file name, waveform.
- **Panel**: near-black card with a hairline border, rounded about 12px.

### 4. Typography (from the image; exact fonts to be confirmed)
- **Logo wordmark:** a high-contrast serif in gold.
- **Headings, labels and buttons:** a condensed humanist sans (DIN- or Barlow-Condensed-like).
- **Wish card body:** a small sans (the card text may change once the full-size files arrive).

### 5. Colour palette (sampled from the image, approximate)
| Role | Hex |
|---|---|
| Page / panel background | `#00070F` – `#010A13` (deep navy-black) |
| Gold, light (logo highlight) | `#F9E192` |
| Gold, main (logo, primary button) | `#F2D27C` / `#FED072` |
| Gold, deep (button shading) | `#F8B74E` |
| Gold, muted (line icons, outlines) | `#8A7C51` |
| Primary button text | `#432A0B` (dark brown) |
| Heading text | `#FDFDFE` |
| Secondary text | `#D3D4D7` |
| Wish card paper | `#F7F8F3` |

### 6. Backgrounds and illustrations
Painterly, glowing night-winter scenes. Trees and ornaments are glossy 3D-style
illustrations with soft glow. Every tree has a star topper.

### 7. Buttons and interactions shown
Create Tree, Save My Tree, Decorate, My Trees, Wishes, Lights, Preview, Share, plus
back, forward, undo, redo, like (heart), favourite (star), edit and delete.
These point to features: a tree editor (decorate, lights, undo/redo, preview, save),
a "My Trees" list, a wishes view, sharing, and editing or deleting.

### 8. Animations
None can be read from a static image. The glow on the stars, lights and logo sparkle
suggests twinkle or shimmer effects. Waiting for your specs.

### 9. Navigation
Not applicable to this sheet. The map below fills in as screens arrive.

### 10. Responsive behaviour
Not applicable to this sheet. The backgrounds are 1920 × 1080 (landscape), so cropping
rules for portrait phones need to be defined.

---

## Screen inventory

| # | Screen | Batch | Status |
|---|---|---|---|
| — | none received yet | — | — |

## Navigation map (provisional, from button labels only, to be replaced by your screens)

```
Landing ──Create Tree──▶ Tree editor ──Save My Tree──▶ My Tree (owner view) ──Share──▶ share link
                         (Decorate, Lights,              │
                          Preview, undo/redo)            ├─ Wishes (list / read)
                                                         └─ My Trees (list)
Shared link ──▶ Tree (visitor view) ──leave a wish──▶ Wish card ──▶ ornament on tree
```

---

## Open items for the owner

1. **Original files needed.** On this sheet each asset is only about 60–110 px and
   flattened onto the background, so it can't be used in the app. Please send the
   individual PNG/SVG, JPG and MP3/OGG files.
2. **Tree count.** The panel says "12 Unique Trees" but shows 15. Which is correct?
3. **Tree vs variation.** Are the 8 "variations" decorated versions that users pick
   separately, or a different layer such as a lights/decor overlay on a base tree?
4. **Asset names.** Should these be kept as written or corrected: "Laverder Glow",
   "Velset Red", "Pastal Dreamt", "Golden Luxs", and "MPS" in the file formats list?
5. **Ornament names.** The 24 ornaments have no labels. Please supply names or IDs.
6. **Wish card themes.** Is each card tied to a tree theme, or can the writer choose any?
   The "Akshuu" on the holly card is taken to be placeholder text for the owner's name.
7. **Fonts.** Please give the font names or files for the wordmark, the UI text and the
   wish card text.
8. **Wizard screens.** The tree creation wizard (`/create`) is currently built in the asset
   sheet's style with interim crops (owner's choice). Please send the wizard screen designs
   (all 7 steps and the "tree is live" screen) so they can be rebuilt to match.
   See [TREE_WIZARD.md](../TREE_WIZARD.md).
9. **Public tree page screens.** `/tree/{username}` is currently built in the asset sheet's
   style (owner's choice). Please send the public-tree screen designs (phone and desktop,
   plus the wish card opened, empty and sealed states) so it can be rebuilt to match.
   See [PUBLIC_TREE_PAGE.md](../PUBLIC_TREE_PAGE.md).
10. **Wish screens.** Leaving a wish (4 steps + the "your wish is on the tree" celebration)
    and the owner's wish manager (`/t/{tree}/wishes`) are built in the asset sheet's style
    (interim). Please send their screen designs so they can be rebuilt to match.
    See [WISH_SYSTEM.md](../WISH_SYSTEM.md).
11. **Music files and player/share screens.** No MP3/OGG files have been received yet;
    please add them to `public/audio/` with the names in
    [MUSIC_AND_SHARING.md](../MUSIC_AND_SHARING.md). The music player, share panel,
    QR dialog and tree images are built in the asset sheet's style (interim); please
    send their screen designs if they exist.
