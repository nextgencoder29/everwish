# Tree creation wizard

Route: **`/create`** (registered owners only; guests and signed-out visitors are sent to sign in with `?next=/create`).
Entry points: "Create Tree" on the home page (signed in) and on `/me`.

> **Interim visuals.** No screen designs for the wizard have been delivered yet. Per the owner's instruction
> ("use the asset sheet's style"), every screen is built only from components on the asset sheet
> (`docs/design-intake/batch-01/asset-pack-overview.jpg`): gold pill buttons, gold-ring icon buttons, dark rounded
> panels, the Everwish wordmark, and the tree/ornament/background art cropped from that sheet. The crops are
> low-resolution. When the real wizard screens and full-resolution assets arrive, the screens are rebuilt to match
> them; the logic, data and tests below stay.

## The 7 steps

| # | Step | Fields | Validation |
|---|---|---|---|
| 1 | Your details | Your name (account display name), Name on your tree | 1–50 / 1–30 chars |
| 2 | Username | `@username` (prefilled from your name) | 3–20 chars `a-z 0-9 _`, not starting/ending with `_`; not reserved; **live availability check** (debounced) with suggestions when taken |
| 3 | Tree design | 23 templates in two tabs (Trees · Themed styles) | one required |
| 4 | Customize | Title (defaults to "{name}'s tree"), Lights on/off, Music (with play preview, or No music); a fixed "Opening day: Christmas Day, 25 December" (no date to pick) | title 1–40 |
| 5 | Decorate | The customization workspace (same component as the editor, `CustomizeWorkspace`): add up to 40 decorations, drag, resize, rotate, in front / behind the tree, stacking order; tree design, background, lights, snow and music tabs; undo/redo | ≥1 decoration; one background |
| 6 | Preview | Full scene + summary; each row has an edit (pencil) button that jumps to its step | — |
| 7 | Publish | Publishes, then shows the unique link with Copy / Share / Open my tree / My Trees | full re-validation client- and server-side |

- **Navigation:** Back / Next on every step (fixed bar on phones). Next validates only the current step's fields and
  focuses the first invalid one. The progress bar shows all 7 steps; completed steps are clickable.
- **Preview:** a live preview sits beside steps 3–5 on desktop; on phones a "Preview" button opens it in a modal
  (`<dialog>`). Step 6 is the full preview.
- **Save progress:** the form autosaves to the server (`tree_drafts`, one row per user) 0.9 s after each change and on
  every step change. The header shows *Saving… / Progress saved / Couldn't save progress*; "Progress saved" only shows
  when the latest values are stored. Reopening `/create` resumes at the saved step ("Welcome back…", with *Start over*).
  "Save & exit" saves and goes to My Trees.
- **Motion:** step transitions use Motion; they are disabled when the OS asks for reduced motion.

## Publishing and the public URL

`publish_tree(...)` (Postgres function, `20261209000900_tree_wizard.sql`) does everything in one transaction:

1. Requires a registered account, locks the profile row, re-checks the username (format, reserved, taken).
2. Checks the 10-tree limit, the template/background/music/decoration IDs.
3. Saves the username + display name, creates the tree with a **random 8-character slug** (no look-alike characters),
   saves the customization (background, music, lights, starter decorations) and deletes the draft.
   The wizard then stores step 5's full layout with `save_tree_customization` (version 2), the
   same call and checks as the editor's Save. If that save fails the tree is still live with the
   starter layout, and the success screen says so.

The public link is **`{NEXT_PUBLIC_SITE_URL}/tree/{username}/{slug}`** (see [PUBLIC_TREE_PAGE.md](PUBLIC_TREE_PAGE.md)).
The page renders the saved configuration for anyone (no account needed). The older short form `/t/{slug}` keeps
working and redirects there. Note: if changing usernames is ever added, `/tree/{old-name}/…` links would stop
working (only `/t/{slug}` is independent of the username), so that feature would need old-name redirects.

**Idempotent:** each wizard session has a `requestId`; publishing twice (double-click, retry after a network error)
returns the same tree instead of creating a second one.

Errors come back as codes and are mapped to a message and the step to fix (e.g. a username taken in the meantime
returns the user to step 2).

## Code map

| Piece | File |
|---|---|
| Schema, step definitions, helpers | `src/features/trees/wizard-schema.ts` |
| Server actions (check username, save/discard draft, publish) | `src/features/trees/wizard-actions.ts` |
| Catalog (cached) | `src/features/trees/catalog.ts` |
| Wizard UI | `src/features/trees/components/wizard/` (`create-tree-wizard.tsx`, `wizard-progress.tsx`, `pickers.tsx`) |
| Tree preview (shared renderer) | `TreeCanvas` in `src/features/trees/components/tree/` (see [CUSTOMIZATION_ENGINE.md](CUSTOMIZATION_ENGINE.md)) |
| Shared UI (sheet components) | `src/components/ui/` (`button.tsx`, `panel.tsx`, `text-field.tsx`) |
| Page | `src/app/create/page.tsx` |
| Database | `supabase/migrations/20261209000900_tree_wizard.sql` |
| Asset crops | `scripts/extract-sheet-assets.py` → `public/assets/` |

## Database additions (migration `…0900_tree_wizard`)

- `profiles.username`: unique, format-checked, reserved names blocked (`is_reserved_username`).
- `tree_drafts`: `user_id` PK, `step` 1–7, `data` jsonb ≤ 16 KB. RLS: a registered user manages only their own draft.
- The step 5 layout is kept in the draft as `values.customConfig` (validated with `treeConfigSchema`), so a reload or "Save & exit" restores every placement. Going back to steps 3 or 4 keeps it in step (a new tree design re-fits the decorations, as in the editor).
- Starter decorations (≤ 8, each decoration of the layout once) are still sent to `publish_tree` as a fallback and placed as rows in `tree_decorations` when the tree is published: ornaments on the design's default slots, one topper on its tip. (The original `starter_decorations` column was replaced by placements in migration `…1200`.)
- `trees.creation_request_id`: unique per owner (idempotent publishing).
- `check_username(text)` and `publish_tree(...)`: signed-in users only (anon execute revoked).
- `get_public_tree` now also returns `owner_username` and the tree's full `config` (see the customization engine doc).

## Tests

| Suite | File | Covers |
|---|---|---|
| Unit | `tests/unit/wizard-schema.test.ts` | every field rule, username format, draft schema, date helpers, username suggestions |
| DB (pgTAP) | `supabase/tests/tree_wizard.test.sql` | username rules, drafts RLS, guest blocks, every publish validation, saved config, idempotency, tree limit, anon function allowlist |
| Integration | `tests/integration/tree-wizard.test.ts` | the same functions over the real REST API as owner / other user / guest / signed-out |
| E2E (browser) | `tests/e2e/create-tree.e2e.test.mjs` | the full 7-step flow: validation errors, taken/reserved username + suggestions, save → reload → resume, back navigation, 8-ornament cap, mobile preview modal, step-6 edit links, double-click publish (one tree), DB contents, public URL as a guest, My Trees; Start over; username stolen before publish → back to step 2 |

Set `E2E_SCREENSHOTS=<folder>` to save a screenshot of every step during the e2e run.

## Known limitations

- Interim, low-resolution artwork cropped from the asset sheet; screens will be rebuilt from the real designs.
- Ornament names are placeholders (the sheet has no labels for them).
- Starter decorations are shown in 8 fixed positions on the tree; wish ornaments placed by friends come with the
  Wishes module.
