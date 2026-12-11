# Christmas reveal

Final product decision: **one universal reveal day, 25 December, every year.** There
are no per-tree or sender-chosen reveal dates. The old `trees.reveal_at` column, the
wizard's "Opening day" date picker and the `p_reveal_at` argument of `publish_tree`
have been removed.

## The rule

A wish opens on the **first 25 December (00:00 UTC) on or after the moment it was
written**, and stays open for good.

| Written | Opens |
|---|---|
| 14 March 2026 | 25 December 2026 |
| 24 December 2026, 23:59 UTC | 25 December 2026 |
| 25 December 2026 (any time) | right away (it is already Christmas Day) |
| 26 December 2026 – 24 December 2027 | 25 December 2027 |

The app keeps working all year: wishes can be written any day, and older wishes that
have opened stay readable while new ones wait for the next Christmas.

All dates use UTC, so "25 December" is the same moment for everyone and never shows
as 24 December in the Americas. The time zone lives in one SQL function
(`reveal_day_start`) if this ever needs to change.

## What each person sees

| | Before the wish opens | After it opens |
|---|---|---|
| Visitor | the ornament on the tree, the wish count | public wishes: message and sender |
| Writer | everything about their own wish, always | the same |
| Tree owner | the ornament, the total count, sealed/opened counts, when each wish arrived. **No message, no sender name, no traits.** | message, sender (or "Anonymous" / "Guess who?"), signature |

The sender's identity is sealed together with the message. This is enforced in the
database, not just the UI:

- `read_wish`, `get_tree_wishes`, `get_tree_ornaments`, `get_owner_wishes` return
  `display_name`, `message`, `signature` and `traits` only when the wish is open (or the
  caller wrote it).
- Signed-in users cannot select `wishes.display_name` or `wishes.traits` directly
  (column privileges), and `fan_stats` is readable only by the fan themself.
- Top Fans count opened wishes only, so they can't reveal names early. Unsigned ones add up in one "Anonymous" row (see [FANS_NOTIFICATIONS_ADMIN.md](FANS_NOTIFICATIONS_ADMIN.md)).
- New-wish notifications no longer carry the sender's name.
- Owner search matches opened wishes only.
- A writer can delete their own wish only while it is still sealed.

## Server time

Every check uses the database clock, through `public.app_now()`:

- `wish_unlock_at(ts)`: when a wish written at `ts` opens.
- `wish_is_unlocked(ts)`: whether it has opened (`app_now() >= wish_unlock_at(ts)`).
- `next_reveal_at()`, `is_reveal_day()`: for the page's status line and countdown.

`app_now()` is `now()` plus `app_clock.offset`. The offset exists **only for tests**
(time travel to March, Christmas Eve, Christmas Day and next January). Only the service
role can change it (RLS on, no policies, helpers not executable by app roles).
**It must stay `0` in production.** The e2e test always resets it when it finishes.

## The experience

- **Tree page, all year:** every wish hangs on the tree as its chosen ornament on a
  golden thread, gently swaying (still while hovered or focused; off with reduced
  motion). Placement (`wishOrnamentPoints` in `engine/geometry.ts`) is deterministic,
  stays inside the foliage, keeps clear of the owner's decorations, and never moves
  existing wishes when a new one arrives. Up to 120 newest wishes hang on the tree;
  every wish stays in the paged list below.
- **Status line:** "Wishes stay sealed until Christmas Day, December 25, 2026 · 16 days
  to go", "It's Christmas Day: the wishes are open!", or "Wishes opened on Christmas
  Day. New ones open on …".
- **Opening a wish** (tree ornament or tile, same dialog): the ornament wobbles, bursts
  into light and sparkles, then the card unfolds. A sealed wish shakes with a lock and
  says "This wish opens on Christmas Day, December 25, YYYY · N days to go".
- **Christmas Day for the owner:** a "Merry Christmas!" banner counts the wishes ready
  to open, with an "Open your first wish" button. Unopened wishes glow on the tree and
  their tiles say "Ready to open" (no name) until the owner opens them. Which wishes
  were opened is remembered in this browser (cosmetic only; the server decides access).
- **Owner manager (`/t/{slug}/wishes`):** "N wishes received · N opened · N sealed",
  a notice with the countdown, **Sealed** and **Opened** filters, sealed rows shown as
  "A sealed wish · Opens on Christmas Day, December 25, YYYY".
- **Composer and success screen:** "Sealed until Christmas Day, December 25, YYYY",
  or "opens right away" on Christmas Day.
- **Wizard:** step 4 shows a fixed "Opening day: Christmas Day, 25 December" in place of
  the date picker; the summary and publish step say the same.

## Files

- `supabase/migrations/20261209001600_christmas_reveal.sql`: clock, rule functions,
  recreated read functions, privileges, removal of `trees.reveal_at`.
- `src/features/wishes/reveal.ts`: wording helpers (date in UTC, countdown).
- `src/features/wishes/components/wish-opener.tsx`: shared wish dialog and opening animation.
- `src/features/trees/components/public/tree-wish-ornaments.tsx`, `christmas-reveal.tsx`.

## Tests

| Layer | File | Covers |
|---|---|---|
| pgTAP | `supabase/tests/christmas_reveal.test.sql` (55) | rule boundaries, clock privileges, a full year: March → Christmas Eve → Christmas Day → late Christmas wish → January → next Christmas; names sealed; top fans; deletes |
| Unit | `tests/unit/christmas-reveal.test.ts` | wording, countdown, ornament placement (inside, deterministic, stable, spaced), filters |
| Integration | `tests/integration/database-api.test.ts` | sealed names over the API, `get_tree_ornaments`, column privileges |
| E2E | `tests/e2e/christmas-reveal.e2e.test.mjs` | the year as visitors and the owner, opening animation, Christmas banner, permanence, next year's wishes, phone layout |
