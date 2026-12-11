# Tree customization engine

Owners decorate and restyle a published tree at `/t/{slug}/edit`. Every tree is
rendered from **its saved configuration in PostgreSQL**: nothing about a design
(shape, where ornaments may hang, light points, topper position) is hardcoded.
Adding a tree design or a decoration is a data change, not a code change.

## What owners can do

| Feature | Where |
|---|---|
| Multiple tree designs (classic and themed collections) | **Tree** tab. Switching design re-fits every decoration onto the new tree |
| Multiple backgrounds | **Background** tab |
| Different ornaments and toppers | **Decorations** tab: tap to add (next free spot on the branches), up to 40 |
| Positioning | drag on the canvas (kept on the branches; the allowed area is outlined while dragging), or arrow keys (Shift = 5×) |
| Layering | *In front* / *Behind tree*, plus Bring to front · forward · backward · Send to back (also `[` `]`) |
| Other options | size 50–200 %, rotation ±180°, duplicate, remove, remove all, light on/off and colour (warm, golden, multicolor, icy), snowfall, music |
| Preview | **Preview** shows exactly what visitors see, with no editing handles |
| Save | **Save** (or Ctrl/Cmd + S). The public page updates immediately |
| Edit existing customization | **Customize** on the public tree page or in My Trees; the editor opens on the saved configuration |
| Restore | **History** tab: the last 20 saved versions; *Load version N*, then Save. Also Undo/Redo (Ctrl/Cmd + Z, Shift + Z / Y) and **Discard changes** |
| Safety | leaving with unsaved changes asks first; saving from a stale tab is refused with *Load latest* / *Save mine anyway* |

Only toppers (e.g. the stars) sit at the tree's tip, and a tree has at most one;
adding another topper swaps it.

## Data model

```
tree_templates.geometry   per-design layout, derived from the artwork (see below)
decorations.kind          'ornament' | 'topper'      decorations.default_scale
tree_customizations       background_id, music_track_id, lights_enabled, light_style, snowfall, version
tree_decorations          one row per placed decoration:
                          decoration_id, x, y (% of the tree box), scale 0.5–2,
                          rotation ±180, layer back|front, z 0–999
tree_customization_versions  sealed snapshots (last 20 per tree) for History
```

`geometry` (all coordinates are % of the tree illustration's box):

```json
{ "aspect": 0.92,                       // width / height of the artwork
  "area":   [[50,4],[78,60],…],         // polygon where ornaments may hang
  "slots":  [[50,16],[42,36],…],        // default spots, filled top → bottom
  "lights": [[48,20],…],                // fairy-light points
  "topper": [50,2] }                    // where a topper sits
```

The configuration document the app reads and writes (`TreeConfig`):

```json
{ "templateId": "golden-luxe", "backgroundId": "aurora-sky", "musicTrackId": null,
  "lightsEnabled": true, "lightStyle": "icy", "snowfall": true,
  "decorations": [{ "decorationId": "bauble-red", "x": 41.5, "y": 52, "scale": 1.5,
                    "rotation": -30, "layer": "back", "z": 0 }] }
```

### Functions (signed-in owners only; signed-out visitors and other users get nothing)

| Function | Purpose |
|---|---|
| `get_tree_customization(slug)` | current config + `version` for the editor |
| `save_tree_customization(slug, expected_version, config)` | validates and saves atomically; returns the new version |
| `get_tree_customization_history(slug)` | saved versions, newest first |
| `get_tree_customization_version(slug, version)` | one saved version's config |
| `get_public_tree(slug)` (anon too) | the public page; now returns `config` |

`save_tree_customization` rejects with a code the UI translates:
`VERSION_CONFLICT`, `INVALID_CONFIG`, `INVALID_TEMPLATE`, `INVALID_BACKGROUND`,
`INVALID_MUSIC`, `INVALID_OPTIONS`, `TOO_MANY_DECORATIONS`, `INVALID_PLACEMENT`,
`INVALID_DECORATION`, `PLACEMENT_OUTSIDE_TREE`, `TOO_MANY_TOPPERS`, `TREE_NOT_FOUND`.
The TypeScript schema (`treeConfigSchema`) enforces the same limits in the browser;
an integration test saves an editor-built layout for **every** design to prove both agree.

Placements are written only through this function (`tree_decorations` is
read-only to its owner; snapshots are not readable at all).

## Code map

| Part | Path |
|---|---|
| Types, limits, schemas, `normalizeConfig`, `starterConfig` | `src/features/trees/engine/types.ts`, `config.ts` |
| Geometry (point-in-area, clamp, re-fit, next free spot) | `src/features/trees/engine/geometry.ts` |
| Editor state: pure reducer with undo/redo | `src/features/trees/engine/editor-state.ts` |
| Catalog lookup | `src/features/trees/engine/catalog-index.ts`, `src/features/trees/catalog.ts` |
| Reusable renderer | `src/features/trees/components/tree/`: `TreeCanvas`, `TreeIllustration`, `Ornament` / `DecorationArt`, `TreeLights`, `Snowfall` |
| Editor UI | `src/features/trees/components/editor/`: `TreeEditor`, `EditablePlacement`, `PlacementInspector` |
| Server actions | `src/features/trees/customization-actions.ts` |
| Pages | `src/app/t/[slug]/edit/page.tsx` (editor), `src/app/t/[slug]/page.tsx` (public) |
| Database | `supabase/migrations/…1000_customization_engine.sql`, `…1100_tree_geometry_data.sql`, `…1200_placements_switchover.sql` |
| Geometry generator | `scripts/compute-tree-geometry.py` |

`TreeCanvas` is the one renderer used by the wizard preview, the public page,
the editor and its preview. Layers, back to front: background → back-layer
decorations → tree → lights → front-layer decorations → snowfall. It takes
`renderPlacement` and `stageOverlay` so the editor can swap in draggable
decorations without a second renderer.

## Adding a tree design (no code)

1. Put the transparent PNG in `public/assets/trees/` (tree only, transparent background).
2. Add a migration that inserts the catalog row, for example
   `supabase/migrations/20270101000000_tree_frosted_fir.sql`:
   ```sql
   insert into public.tree_templates (id, name, category, image_path, sort_order)
   values ('frosted-fir', 'Frosted Fir', 'classic', '/assets/trees/frosted-fir.png', 30);
   ```
3. Generate its geometry from the artwork into a second migration:
   ```bash
   python3 scripts/compute-tree-geometry.py --only frosted-fir --sql supabase/migrations/20270101000100_frosted_fir_geometry.sql --preview /tmp/geo
   ```
   Check `/tmp/geo/frosted-fir.png` (area, slots, lights and topper drawn over the art).
   You can hand-edit the JSON if a design needs a tweak.
4. Apply the migrations (`npx supabase db reset` locally, `supabase db push` remotely).
   The design appears in the wizard and the editor. Run `npm run test:integration`:
   it checks that every design accepts a full layout.

Without step 3 a design still works with a generic cone shape (the column default),
but decorations will not follow its silhouette.

## Adding a decoration (no code)

1. Put the transparent PNG in `public/assets/ornaments/`.
2. Insert the row in a migration:
   ```sql
   insert into public.decorations (id, name, category, image_path, sort_order, kind, default_scale)
   values ('bauble-plum', 'Plum Bauble', 'bauble', '/assets/ornaments/bauble-plum.png', 40, 'ornament', 1);
   ```
   Use `kind = 'topper'` for things that sit on the tip; `default_scale` sets the starting size.
3. Apply the migration.

To retire a design, decoration or background, set `is_active = false`: it
disappears from the pickers and new saves can't use it, while existing trees still render.

## Tests

| Suite | File | Covers |
|---|---|---|
| Unit | `tests/unit/tree-engine.test.ts` | geometry, schema limits, normalisation, starter layout, every reducer rule (slots, toppers, clamping, layers/z, limits, design re-fit, undo/redo, restore) |
| DB (pgTAP) | `supabase/tests/customization_engine.test.sql` | geometry of every design, publish placements, every save validation, optimistic locking, history pruning to 20, restore, RLS, sealed snapshots, privileges |
| Integration | `tests/integration/customization.test.ts` | save/conflict/restore/access over REST; editor-built layouts accepted for all designs |
| E2E (browser) | `tests/e2e/customize-tree.e2e.test.mjs` | owner journey (add, drag, nudge, size, rotate, layer, undo/redo, topper, design, background, lights, snow, preview, save, DB, reload, public page as guest); history restore; discard; two-tab conflict; access control |

## Known limitations

- Artwork is the interim low-resolution crops from the asset sheet; the editor
  screens use the sheet's components and will be rebuilt from the final designs.
- Decoration names are descriptive placeholders taken from the sheet ("Red Bauble").
- No audio files yet: music can be chosen and saved, but doesn't play.
