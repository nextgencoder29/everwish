# Public tree page

Anyone with the link can open a tree without an account. Each tree loads its own
saved configuration, wishes and fans from the database on every visit.

> **Interim design.** No public-tree screen design has been delivered yet, so the page
> is built only from the asset-pack sheet's components and artwork (owner's choice),
> like the creation wizard. It will be rebuilt to match the real design when it arrives
> (see the open items in `docs/design-intake/design-inventory.md`).

## URLs

| URL | Shows |
|---|---|
| `/tree/{username}` | the owner's most recently published tree |
| `/tree/{username}/{tree}` | one specific tree: the unique, canonical link (used for sharing) |
| `/tree/{username}/{tree}?page=N` | wish page N (page 1 has no `?page`) |
| `/tree/{username}/{tree}/wish` | where **Leave a Wish** leads: the wish composer ([WISH_SYSTEM.md](WISH_SYSTEM.md)) |
| `/t/{tree}` | older short links: permanent redirect to the canonical URL, keeping `?page` |

- Usernames match case-insensitively; other spellings redirect to the stored one.
- A tree id under the wrong username, an unknown username, or a deleted tree shows **"We can't find this tree"**.
- A tree whose owner has no username yet (made before usernames existed) still opens at `/t/{tree}`.

## What's on the page

| Section | Source | Notes |
|---|---|---|
| Owner's name, @username | `get_public_tree` | |
| Customized tree + decorations | `get_public_tree.config` → `TreeCanvas` | the same renderer as the wizard and editor |
| Wish counter | `wish_count` (visible wishes) | counts up on open |
| Reveal status | server clock | "sealed until Christmas Day, December 25, YYYY · N days to go" / "It's Christmas Day" / "opened"; received wishes also hang on the tree as ornaments ([CHRISTMAS_REVEAL.md](CHRISTMAS_REVEAL.md)) |
| Leave a Wish | `is_open` | disabled ("Wishes closed") when the tree no longer accepts wishes |
| Music player | `config.musicTrackId` → `music_tracks` | Playlists, track selection, volume, mute, loop, crossfades, preferences; see [MUSIC_AND_SHARING.md](MUSIC_AND_SHARING.md) |
| Received wishes | `get_tree_wishes(slug, page)`, 12 per page | ornament + "from" only; tap to open |
| Opening a wish | `read_wish` (server action) | message only when allowed, otherwise the lock reason |
| Pagination | `total_pages` | prev/next rings, numbered pages with gaps, pending spinner |
| Sharing | canonical URL | copy link, share sheet (with the tree picture), WhatsApp, QR code, image download, link preview, Telegram, X, Facebook, email; see [MUSIC_AND_SHARING.md](MUSIC_AND_SHARING.md) |
| Top Fans | `get_leaderboard(slug, 10)` | opened, visible wishes; ties share a rank; one "Anonymous" row; owner visibility settings (see [FANS_NOTIFICATIONS_ADMIN.md](FANS_NOTIFICATIONS_ADMIN.md)) |
| Owner shortcuts | `is_owner` | Customize and My Trees, only for the signed-in owner |

## Privacy: only public information

The page only uses public database functions; the same rules apply to every visitor:

- **Wish messages** are never in the list. `read_wish` returns a message only to:
  the writer (always); the owner (once the wish opens on 25 December); anyone (once it opens,
  if the writer made the wish public). Otherwise the card shows "sealed until …" or
  "private". The lock icon on each tile follows the same rule (`canRead` in
  `src/features/trees/public-wishes.ts`).
- **Who wrote it**: signed wishes show the name the writer chose; secret ones show
  "Secret admirer" and guess-who ones "Guess who?". Their names are never sent.
  Guess-who hints are not shown on the public page at all.
- **No emails, no account ids.** Visitors can't read `profiles` or `wish_contents`;
  the tree's internal id stays on the server.
- pgTAP and the e2e test check this (no message text and no emails in the page HTML).

## States

| State | What visitors see |
|---|---|
| Loading | shaped skeletons for the whole page, and for the wish grid on every page change |
| No wishes | "No wishes yet" + "Leave the first wish" (for the owner: "share your link") |
| No fans | "No fans yet …" |
| Page past the end (`?page=9`) | "There's no page 9" + Go to the last page; invalid `?page` means page 1 |
| Wish can't be opened | message inside the card (removed, network) |
| Music file missing | "Music unavailable: the audio file hasn't been uploaded yet." |
| A section fails (wishes or fans) | that section shows "We couldn't load …" + Try again; the rest stays |
| The whole tree fails | "This tree didn't load" + Try again / Home |
| Database not answering | every server call to Supabase gives up after 10 s, so an error state shows instead of endless loading |

Animations use Motion: the sections rise in, the counter counts up, wish tiles
stagger in, the dialog scales in, the waveform moves while music plays. All of
them respect the visitor's "reduce motion" setting.

## Code map

| Part | Path |
|---|---|
| Routes | `src/app/tree/[username]/page.tsx`, `[slug]/page.tsx`, `[slug]/wish/page.tsx`, `not-found.tsx`, `error.tsx`; redirect in `src/app/t/[slug]/page.tsx` |
| URL rules | `src/features/trees/urls.ts` |
| Data (server only) | `src/features/trees/public-tree.ts` |
| Wish rules | `src/features/trees/public-wishes.ts` |
| Open a wish | `src/features/wishes/read-wish-action.ts` |
| Sections | `src/features/trees/components/public/` (`public-tree-view`, `wish-board`, `wish-grid`, `wish-pagination`, `top-fans`, `music-player`, `share-controls`, `wish-counter`, `skeletons`, `section-boundary`, `tree-route`) |
| Database | `supabase/migrations/20261209001300_public_tree_urls.sql` (`resolve_public_tree`; retired catalog items readable) |
| Wish card corners | `scripts/extract-sheet-assets.py` → `public/assets/wish-cards/` |

## Tests

| Suite | File | Covers |
|---|---|---|
| Unit | `tests/unit/public-tree.test.ts` | URL building, `?page` parsing, page windows, read rule, "from" labels, tiles |
| DB (pgTAP) | `supabase/tests/public_tree.test.sql` | latest/specific tree, case-insensitivity, wrong-owner and unknown, each tree's own config, no messages/emails, retired items readable but not choosable |
| E2E | `tests/e2e/public-tree.e2e.test.mjs` | signed-out visit (every section, privacy, open public vs private wish, pagination, odd pages, Leave a Wish); unique URLs and redirects; not-found; empty and sealed states for a visitor, the writer and the owner (before/after reveal); phone layout and copy link |

Pages count visible wishes only, pinned wishes first (see [WISH_SYSTEM.md](WISH_SYSTEM.md)),
so hidden or deleted wishes never leave an empty page. The page re-fetches its data when
the visitor returns to the tab, so new wishes and the counter appear without a reload.

## Known limitations

- No audio files have been delivered, so the player always reports the track as unavailable.
- Artwork and layout are interim (low-resolution sheet crops; no screen design yet).
- The section-level error state and loading skeletons are verified by hand (the
  whole-page error was checked by stopping the database API), not by automated tests.
- Visits are not counted yet (`record_visit` exists but isn't called).
- Links contain the username. Usernames can't be changed today; if that is added, old
  `/tree/{old-name}/…` links would need redirects (the `/t/{tree}` short links would keep working).
