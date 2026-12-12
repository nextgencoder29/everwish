# Wish system

Visitors leave wishes on a friend's tree; the tree's owner reads and manages them.

> **Interim design.** No screen designs exist yet for leaving a wish or for the owner's
> wish manager, so both are built from the asset sheet's components (panels, gold and
> outline buttons, ornament tiles, the cream wish card with its corner art). They will be
> rebuilt to match the screens once those arrive (design inventory, open item 10).

## Visitors: leave a wish

`/tree/{username}/{tree}/wish` ("Leave a Wish" on the tree page). No account needed.

| Step | What happens |
|---|---|
| 1 · From | sender name (1–40), or **Send anonymously**: the name is then not saved at all |
| 2 · Your wish | message (1–2000), with a counter; optional "Let everyone read it once it opens on Christmas Day" |
| 3 · Card & ornament | one of the wish cards (holly, snowflake, cherry blossom) and the ornament the wish hangs as |
| 4 · Preview | the card exactly as the owner will get it, plus ornament, sender, who can read it, and when; each with an edit shortcut |
| Send | "Hang my wish" → the ornament drops on its thread, swings, sparkles; the tree's new counter; **See it on the tree** (jumps to the wish, highlighted) or **Write another wish** |

- Each step validates before moving on; a live card preview sits beside the form on desktop.
- The text is kept in the tab (sessionStorage) so a reload doesn't lose it; it's cleared after sending.
- On send, a visitor without an account gets an anonymous **guest session** (started by the
  browser, so Supabase's per-address sign-in limits apply to the visitor, not the server).
  That is how the writer can always reopen their own wish ("yours").
- Other states: the owner sees "This is your tree" (owners can't wish on their own tree)
  with a link to their wishes; a closed tree shows "Wishes are closed".
- Animations honour the device's reduced-motion setting.

## Owner: the wish manager

`/t/{tree}/wishes`, linked from the tree page ("Manage wishes" and "Wishes"), and from My Trees.

- Every wish with its **sender** (or **Anonymous**), **date and time**, ornament, and badges
  (Pinned, Hidden, Public once opened).
- Messages **and sender names** follow the Christmas reveal ([CHRISTMAS_REVEAL.md](CHRISTMAS_REVEAL.md)): before a wish's 25 December the owner sees only that it arrived and when ("A sealed wish · Opens on Christmas Day, …"). From then on they can read and search
  messages. (Anonymous writers stay anonymous, also to the owner.)
- **Search** names and messages of opened wishes, as you type. Filters include **Sealed** and **Opened**.
- **Filter**: All, Visible, Hidden, Pinned, Sealed, Opened, Signed, Anonymous, each with its count.
- **Sort**: Newest first, Oldest first, Sender A–Z, Pinned first.
- **Pages** of 10. Search, filter, sort and page live in the URL.
- **Pin** (up to 12; pinned wishes come first on the public tree), **Hide / Show** (off the
  public tree and its counter, kept for the owner), **Delete** (after a confirmation; for good,
  and the sender's top-fan count drops with it). Changes show at once (optimistic), with an
  error message if the server refuses.
- The page refreshes itself every 30 s while open and when the tab regains focus, so new
  wishes arrive without a reload. The public tree page refreshes on focus too.

## What happens when a wish is sent

```
browser ── ensureGuestSession() ──▶ Supabase Auth (guest session, if not signed in)
browser ── submitWish() server action ──▶ Next.js server
   1. Zod validation of every field (same rules as the form: src/features/wishes/rules.ts)
   2. honeypot field must be empty
   3. form token: signed by the server when the page was shown; must be genuine,
      at least 2 s and at most 24 h old (src/features/wishes/form-token.ts)
   4. session required (guest or account) → author id
   5. client address → HMAC (no raw address is stored)
Next.js server ── submit_wish(...) (service role only) ──▶ Postgres
   locks the tree row, then: replay check → own tree → open → validation →
   spam → rate limits → duplicate text → insert wish + sealed contents →
   rate event → top fans → owner notification → returns page, wish #, new count
```

The wish row stores its `tree_id`; the public counter and pages are computed from the
visible wishes, so the owner's tree updates the moment the wish is saved.

### Security

| Concern | Where | Rule |
|---|---|---|
| Server-side validation | server action (Zod) and `submit_wish` | name 1–40 (signed), message 1–2000, active card and ornament, tree exists and is open |
| Only the server writes | grants | `submit_wish` is executable by `service_role` only; the old client-callable `create_wish` is removed, so no check can be skipped by calling the API directly |
| Rate limiting | `submit_wish` | 10 wishes / 10 min per writer (all trees); 30 / hour per hashed client address (`wish_rate_events`, cleaned after a day); Supabase limits guest sign-ins per address |
| Spam | form, server, `submit_wish` (`wish_spam_reason`) | more than 2 links, or one character repeated 25+ times; honeypot; form-token timing |
| Duplicate submissions | button disabled while sending; `submit_wish` | each composed wish carries a random submission key: a retry or double click returns the first result (`replayed`), never a second wish; the same text (ignoring case and spacing) by the same writer on the same tree within 24 h is refused |
| Owner authorization | server actions + database | actions require a signed-in registered account; `get_owner_wishes`, `get_owner_wish_summary`, `set_wish_pinned`, `owner_delete_wish` and `set_wish_status` check that the caller owns the tree, answering "not found" otherwise (no probing); the route is guarded by `proxy.ts` and `requireTreeOwner` |
| Privacy | database | anonymous wishes store no name; messages stay sealed by the reveal rule; client addresses are stored only as HMACs |

**Client address.** Taken from the first `x-forwarded-for` entry (else `x-real-ip`), as set
by the hosting proxy (Vercel sets it). Behind a host that doesn't set it, the per-address
limit is skipped and the per-writer limit still applies.

### Error messages

Database codes map to visitor-facing copy in `submitError` (`rules.ts`), and the composer
jumps to the step with the field to fix: `DUPLICATE_WISH`, `SPAM_DETECTED`, `RATE_LIMITED`,
`TREE_CLOSED`, `OWN_TREE`, `INVALID_*`, `FORM_EXPIRED` …

## Database (migration `20261209001400_wish_system.sql`)

- `wishes.pinned_at`, `wish_contents.submission_key` (unique per author), `wish_rate_events`.
- `submit_wish(author, slug, message, decoration, design, mode, signature, traits, public, hints, submission_key, client_hash)`
  → `(wish_id, page, wish_number, wish_count, replayed)`.
- Public pages are **dense**: `get_tree_wishes` and `get_public_tree.total_pages` count
  visible wishes only, pinned first (latest pin first), then in writing order.
  `trees.wish_count` remains the position allocator only.
- Owner: `get_owner_wishes(slug, search, filter, sort, page, per_page)`, `get_owner_wish_summary`,
  `set_wish_pinned`, `owner_delete_wish`; hide/show uses the existing `set_wish_status`.

## Code map

| Path | What |
|---|---|
| `src/features/wishes/rules.ts` | shared Zod schemas, spam rule, error copy |
| `src/features/wishes/form-token.ts` | form token, client address hash (server only) |
| `src/features/wishes/submit-wish-action.ts` | the server action that writes a wish |
| `src/features/wishes/owner-query.ts` | owner view in the URL (search, filter, sort, page) |
| `src/features/wishes/owner-wishes.ts` | owner list + summary loaders |
| `src/features/wishes/owner-actions.ts` | pin, hide/show, delete server actions |
| `src/features/wishes/components/wish-composer.tsx` | the 4-step composer |
| `src/features/wishes/components/wish-success.tsx` | the celebration |
| `src/features/wishes/components/wish-paper.tsx` | the wish card, shared with the tree page's dialog |
| `src/features/wishes/components/owner-wish-*.tsx` | owner toolbar and rows |
| `src/app/tree/[username]/[slug]/wish/page.tsx` | Leave a Wish route |
| `src/app/t/[slug]/wishes/page.tsx` | owner wish manager route |
| `src/components/ui/step-progress.tsx` | reusable step progress bar |

## Tests

| Suite | File | Covers |
|---|---|---|
| Unit | `tests/unit/wishes.test.ts`, `tests/unit/wish-form-token.test.ts` | form rules and spam (same as SQL), server input, error mapping, owner URL parsing/building, pagination links; token genuine / too fast / expired / forged / other tree; address hashing |
| DB (pgTAP) | `supabase/tests/wish_system.test.sql` | server-only writes, saved with its tree, counter, notifications, top fans; replay vs other author; duplicate text; every validation error; spam; per-address rate limit; dense pages and pins; owner summary, filters, search (names; messages only after reveal; literal wildcards), sorts, pages; strangers refused on every owner action; pin limit; unhide; delete updates fan stats |
| Integration | `tests/integration/database-api.test.ts` | over real REST: nobody but the server can write; the server writes a guest's wish; stable error codes |
| E2E | `tests/e2e/wishes.e2e.test.mjs` | **visitor to owner**: signed-out visitor writes a signed wish step by step (each step's validation, spam), preview, send, celebration, sees it on the tree and reads it; anonymous wish on a phone, duplicate refused, write another; honeypot bot refused, owner's own tree, closed tree; owner sees names/Anonymous/times, sealed then revealed messages, search, filter, sort, read, pin (first on the tree), hide (off the tree, counter drops), show, delete with confirm, pages; strangers and signed-out visitors kept out of the manager |

## Known limitations

- Interim design (see the top).
- "Let them guess" (guess-who wishes with hints) exists in the database but the composer
  offers only signed and anonymous, as specified.
- No CAPTCHA: Supabase supports one for guest sign-ins, but it needs a provider account
  (hCaptcha or Turnstile) and keys from you.
- New wishes reach an open page by its refresh (on focus, every 30 s in the manager), not
  instantly: live updates would need Supabase Realtime, which isn't set up.
- The owner isn't emailed about new wishes; a notification row is stored for a future inbox.
