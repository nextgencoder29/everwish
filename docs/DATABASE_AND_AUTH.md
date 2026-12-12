# Everwish: database and authentication module

Status: **implemented and tested.** 179 automated tests pass (see section 7).

---

## 1. Migrations

All SQL lives in `supabase/migrations/` and is applied in filename order.

| File | Contents |
|---|---|
| `20261209000100_foundation.sql` | Extensions, enums, shared helpers (`set_updated_at`, `generate_slug`, `default_reveal_at`, `is_guest`, `wishes_per_page` = 12) |
| `20261209000200_catalog.sql` | `tree_templates`, `backgrounds`, `decorations`, `wish_designs`, `music_tracks` |
| `20261209000300_users.sql` | `profiles` (1:1 with `auth.users`), admin role, sync triggers |
| `20261209000400_trees.sql` | `trees`, `tree_customizations` |
| `20261209000500_wishes.sql` | `wishes`, `wish_contents` (sealed), `fan_stats`, `notifications` |
| `20261209000600_visitors_reports.sql` | `visitors`, `content_reports` |
| `20261209000700_functions.sql` | API functions (RPC) and execute permissions |
| `20261209000800_catalog_data.sql` | Catalog rows taken from your asset pack sheet |

**Workflow**
- Local: `npm run db:start`, then `npm run db:reset` (re-applies every migration).
- New change: `npx supabase migration new <name>`. Never edit a migration once it has been
  applied to a shared or production database.
- Hosted: `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
- Types: `npm run db:types` regenerates `src/types/database.ts` after any schema change.

---

> Migrations `20261209001700_moderator_role.sql` and `20261209001800_fans_notifications_admin.sql` (roles, suspensions, Top Fans, notification preferences and email outbox, admin functions, audit log) are documented in [FANS_NOTIFICATIONS_ADMIN.md](FANS_NOTIFICATIONS_ADMIN.md).
>
> Migration `20261209000900_tree_wizard.sql` (usernames, drafts, publishing) is documented in [TREE_WIZARD.md](TREE_WIZARD.md).

## 2. Tables

The 12 tables you asked for map as follows, plus two additions:

| Requested | Table | Purpose |
|---|---|---|
| Users | `profiles` | App profile for each Supabase Auth user (`auth.users` holds credentials). Created automatically by a trigger. |
| Trees | `trees` | A user's tree: share slug, title, owner name, close date, slot counter (no reveal date: see CHRISTMAS_REVEAL.md) |
| Tree templates | `tree_templates` | Your 15 trees + 8 themed variations (`category` = classic / themed) |
| Tree customizations | `tree_customizations` | 1:1 with a tree: background, music, lights, autoplay, `settings` JSON for future options |
| Decorations | `decorations` | Your 24 ornaments |
| Wishes | `wishes` + `wish_contents` | `wishes` holds what anyone can see on the tree. `wish_contents` holds the message and author, sealed (see section 3) |
| Wish designs | `wish_designs` | Your 3 wish cards (holly, snowflake, cherry blossom) |
| Music tracks | `music_tracks` | Your 5 tracks (mp3 + ogg) |
| Notifications | `notifications` | e.g. "new wish on your tree" for the owner |
| Visitors | `visitors` | One row per distinct visitor per tree (a hashed random ID; no IP addresses or user agents) |
| Fan statistics | `fan_stats` | Signed wishes per writer per tree, for a "Top fans" list |
| Content reports | `content_reports` | Wish reports for moderation |
| *(added)* | `backgrounds` | Your 8 background scenes. Needed so a tree's background is a validated choice |
| *(added)* | `wish_contents` | Split from `wishes` so message text and author can be locked away |

**Every table has:**
- a primary key (UUID, or a stable text ID for catalog items);
- foreign keys with deliberate delete behaviour (deleting a tree removes its wishes,
  contents, notifications, visitors, fan stats and reports);
- CHECK constraints (lengths, formats, 2000-character messages, at most 3 traits and
  3 hints, and a signed wish must have a name while a secret wish must not);
- `created_at`, plus `updated_at` maintained by a trigger;
- indexes on every foreign key and on every pattern the app queries;
- Row Level Security.

```
auth.users 1─1 profiles 1─* trees 1─1 tree_customizations ─* backgrounds / music_tracks
                  │           │ └─* wishes 1─1 wish_contents (author → profiles)
                  │           │       ├─* notifications ─ profiles (recipient)
                  │           │       └─* content_reports ─ profiles (reporter / reviewer)
                  │           ├─* visitors     └ wishes ─* decorations / wish_designs
                  │           └─* fan_stats ─ profiles
                  └ trees ─* tree_templates
```

---

## 3. Security model (Row Level Security)

| Who | Can do |
|---|---|
| **Visitor** (no session) | Read the catalog. Open a tree **by its link** (`get_public_tree`), see ornaments (`get_tree_wishes`), trait counts and top fans, read **public** wishes after the reveal, record a visit. **Cannot list trees or read any table directly.** |
| **Guest** (anonymous session, created when they write) | All of the above, plus hang wishes, read their own wishes at any time, delete their own before the reveal, and report wishes. **Cannot own a tree.** |
| **Registered user** | All of the above, plus create, update and delete their own trees, see wish metadata, stats and visitors for their trees, read their wishes **from the reveal date**, hide or unhide wishes, manage their notifications and edit their name and avatar. |
| **Admin** (`profiles.role = 'admin'`, set only in the database) | See and resolve all reports, and permanently remove wishes. |

**Key guarantees** (each covered by tests):
- **Wish text is sealed.** `wish_contents` has RLS turned on and no read policy at all.
  The only way to read a message is `read_wish()`, which returns the text only when the
  caller is the author, or the owner once the wish has opened (its 25 December), or anyone once opened when
  the writer made the wish public.
- **Secret writers stay secret.** The author ID never leaves the database, not even to
  the tree owner. Secret wishes are also excluded from top fans, and their notifications
  carry no name.
- **Trees are private-by-link.** There is no public read access to `trees`, so they
  can't be enumerated.
- **Clients can't change system columns.** Permissions are granted per column:
  - slug, owner, counters and roles cannot be changed by users;
  - the catalog cannot be changed by users at all;
  - all writes to wishes go through functions.
- **Two wishes can't take the same slot.** `create_wish` locks the tree row, so a slot
  can never be assigned twice. It also applies a rate limit of 10 wishes per writer per
  10 minutes.

**API functions:**
- Reading trees and wishes: `get_public_tree`, `get_tree_wishes`, `get_tree_trait_counts`,
  `get_top_fans`, `read_wish`, `get_my_wishes`.
- Writing and moderation: `create_wish`, `delete_my_wish`, `set_wish_status`,
  `report_wish`.
- Visits and stats: `record_visit`, `get_tree_stats`.

Errors come back as stable codes: `AUTH_REQUIRED`, `TREE_NOT_FOUND`, `TREE_CLOSED`,
`RATE_LIMITED`, `SIGNATURE_REQUIRED`, `INVALID_DECORATION`, `INVALID_DESIGN`,
`INVALID_PAGE`, `WISH_NOT_FOUND`, `WISH_LOCKED`, `FORBIDDEN`, `ALREADY_REPORTED`,
`INVALID_VISITOR_KEY`.

---

## 4. Authentication

| Feature | How it works | Code |
|---|---|---|
| Email sign-up | `signUp` → confirmation email → link to `/auth/confirm?token_hash=…` → `verifyOtp` → signed in. Uses `token_hash` links, so they work on any device. The response is the same for an existing email, so the screen never reveals who has an account. | `features/auth/actions.ts`, `app/auth/confirm/route.ts`, `supabase/templates/confirmation.html` |
| Email login | `signInWithPassword`. Unconfirmed accounts are refused. Errors are mapped to friendly text and never show raw server messages. | `actions.ts`, `errors.ts` |
| Google login | `signInWithOAuth` (PKCE) → Google → Supabase → `/auth/callback` → `exchangeCodeForSession` | `actions.ts`, `app/auth/callback/route.ts` |
| Password reset | `/forgot-password` → the same answer whether or not the email exists → recovery email → `/auth/confirm` (type recovery) → `/reset-password` → `updateUser`. Links are single-use. | `actions.ts`, `app/(auth)/*` |
| Logout | `signOut()` clears the session cookies | `actions.ts` |
| Session persistence | HTTP cookies via `@supabase/ssr`. `src/proxy.ts` refreshes expiring tokens on every request. | `lib/supabase/*`, `proxy.ts` |
| Protected owner routes | Checked in three layers: (1) `proxy.ts` quickly redirects signed-out visitors and guests away from `/me`, `/t/*/settings` and `/t/*/edit`; (2) `requireRegisteredUser` / `requireTreeOwner` re-check on the server, and non-owners are sent to the public tree; (3) RLS in the database. | `features/auth/dal.ts`, `routes.ts` |
| Public guest access | Trees open by link with no session. `ensureGuestSession()` creates an anonymous session only when a guest writes something. | `app/t/[slug]`, `features/auth/guest.ts` |
| Safe redirects | `?next=` only accepts same-site paths, so `//evil.com`, `/\t/evil.com` (browsers drop tabs and newlines) and similar are rejected | `lib/safe-redirect.ts` |

**Password policy:** at least 8 characters, with letters and digits. It's enforced by
Supabase Auth and mirrored in the Zod schemas, so users see errors before submitting.

---

## 5. Environment variables

**App** (`.env.local` for local, Vercel project settings for production; see `.env.example`):

| Variable | Scope | Example (local) | Where to find it |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | `http://127.0.0.1:54321` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | `sb_publishable_…` | Supabase → Project Settings → API Keys |
| `NEXT_PUBLIC_SITE_URL` | public | `http://localhost:3000` | Your domain; used to build email and OAuth return links |
| `SUPABASE_SECRET_KEY` | **server only** | `sb_secret_…` | Supabase → API Keys. Bypasses RLS; never expose it |
| `JOBS_SECRET` | server only, optional | 32+ random characters | Bearer secret for `/api/jobs/notifications` (and `/daily`), for any scheduler |
| `CRON_SECRET` | server only, optional | 32+ random characters | Same, for Vercel's scheduler (`vercel.json` → `schedules`), which sends it automatically |
| `RESEND_API_KEY` | server only, optional | `re_…` | Resend dashboard. Unset: no emails are sent |
| `EMAIL_FROM` | server only, optional | `Everwish <hello@example.com>` | A sender on a domain verified with Resend; optional with Gmail |
| `SMTP_USER`, `SMTP_PASSWORD` | server only, optional | `you@gmail.com`, App Password | Free alternative to Resend: sends through Gmail |

These are validated at startup (`src/lib/env.ts`, `src/lib/env.server.ts`), so a
missing or invalid value fails immediately.

**Supabase CLI** (`supabase/.env`, local only; see `supabase/.env.example`):

| Variable | Purpose |
|---|---|
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` | Google OAuth client secret |

**Hosted Supabase settings** (Dashboard → Authentication):
- **URL configuration.** Site URL is `https://<your-domain>`. Redirect URLs are
  `https://<your-domain>/**`, plus your Vercel preview pattern if you use preview
  deployments.
- **Sign-in methods.**
  - Turn on Email, with "Confirm email" enabled.
  - Turn on Anonymous sign-ins.
  - Turn on Google, with your client ID and secret.
  - In Google Cloud Console, add the authorized redirect URI
    `https://<project-ref>.supabase.co/auth/v1/callback`.
- **Email templates.** Copy the confirmation and recovery templates from
  `supabase/templates/`. They use `{{ .TokenHash }}` links pointing at `/auth/confirm`.
- **Recommended before launch:**
  - Captcha (Cloudflare Turnstile) on sign-up and anonymous sign-in.
  - A custom SMTP provider. The built-in email service is heavily rate-limited.
  - Leaked-password protection.

---

## 6. Running it locally

```bash
npm install
cp .env.example .env.local                  # local values are shown by `supabase status`
cp supabase/.env.example supabase/.env      # Google OAuth credentials (optional locally)
npm run db:start                            # Postgres, Auth, REST, Mailpit (emails at http://127.0.0.1:54324)
npm run dev
```

---

## 7. Tests

| Suite | Command | Count | Covers |
|---|---|---|---|
| Database (pgTAP) | `npm run test:db` | 498 | Schema, constraints, catalog, every RLS rule per role, reveal/privacy rules, pagination, closing, rate limits, notifications, moderation, reports, visitors, cascades |
| Unit (Vitest) | `npm test` | 136 | Redirect safety, Zod schemas, route rules, error mapping, and the pure logic of every feature |
| Integration (Vitest → real local Supabase) | `npm run test:integration` | 51 | Sign-up + email confirmation, login, wrong password, unconfirmed login, password policy, session refresh and global sign-out, password reset + single-use links, Google OAuth redirect, guest sessions, REST permissions for every role |
| End-to-end (Playwright → production build) | `npm run build && npm run test:e2e` | 68 | All 14 user journeys in one continuous story, every feature in depth, and a site audit of every page at phone, tablet and desktop sizes |

---

## 8. Known limitations and follow-ups

1. **Duplicate-email check at the API level.** The app always shows the same "check
   your email" screen, but Supabase's own sign-up API answers `user_already_exists` to a
   direct request. Adding a captcha in production limits automated probing.
2. **Guest → account upgrade.** A guest who later signs up currently starts a new
   account, so wishes they wrote as a guest stay with the guest session. Keeping them
   (via `linkIdentity` / `updateUser`) is planned for the Wishes module.
3. **Placeholder auth screens.** The sign-in, sign-up, reset and account screens are
   functional placeholders. They'll be rebuilt from your designs, and the logic will
   not change.
4. **Reveal rule.** Decided: every wish opens on Christmas Day (25 December, UTC)
   after it was written; no per-tree dates. See [CHRISTMAS_REVEAL.md](CHRISTMAS_REVEAL.md).
5. **Sandbox-only setup.** Running the local Supabase stack inside this cloud sandbox
   needed two workarounds: images pulled from Docker Hub, and trusting the sandbox
   proxy's certificate for Google. Neither is part of the project, and neither is
   needed on a normal machine.
