# Everwish: technical architecture (v0.1, for review)

Status: **v0.2. The database and authentication module is implemented**
(see `DATABASE_AND_AUTH.md`).

**Changes since v0.1, made during the database/auth module at your request:**
- The asset catalog now lives in database tables (`tree_templates`, `backgrounds`,
  `decorations`, `wish_designs`, `music_tracks`) instead of code, so data is validated
  with foreign keys.
- Owning a tree requires a registered account. Guests (anonymous sessions) can browse
  and leave wishes.
- Trees are read through database functions only (private-by-link). Wish text is read
  only through `read_wish()`.
- Owner pages are `/me`, `/t/[slug]/settings` and `/t/[slug]/edit`.

Scope note: the app screens have not been received yet. Only the asset pack sheet has
(see `design-intake/design-inventory.md`). Page routes and the component hierarchy below
are therefore **provisional**. They come from the product brief, the asset sheet and the
reference site's flows, and will be re-mapped 1:1 to your screens when they arrive. The
data model, security model, APIs and infrastructure do not depend on the screens.

---

## 0. Stack (as requested, with current versions)

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16, App Router, React 19, TypeScript (strict) | Server Components by default; Client Components only where there is interaction |
| Styling | Tailwind CSS v4 | Design tokens (colours, fonts, radii, shadows) taken from your designs into `@theme` in `globals.css` |
| Motion | Framer Motion (now published as `motion`, imported from `motion/react`) | Same API; this is the current package name |
| Icons | Lucide React | **Only where your designs have no custom icon.** Your 16 UI icons and button glyphs always take priority |
| Forms | React Hook Form + Zod 4 (`@hookform/resolvers`) | The same Zod schemas validate on the client and on the server |
| Audio | HTML5 Audio API in a single app-wide `AudioProvider` | |
| Backend | Supabase: Postgres, Auth, Storage | Accessed via `@supabase/ssr` (cookie sessions) |
| Server APIs | Next.js Route Handlers (`/api/v1/*`) and server-only data-access modules | |
| Hosting | Vercel (app) + Supabase (database, auth, storage) | |
| Testing | Vitest (units, schemas, services), Supabase `pgTAP` (database security rules), Playwright (end-to-end) | Covers "test every module" |

---

## 1. System architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>Client Components]
    AP[AudioProvider<br/>HTML5 Audio]
    SBJS[supabase-js<br/>auth only]
  end

  subgraph Vercel["Vercel (Next.js 16)"]
    PX[proxy.ts<br/>session refresh]
    RSC[Server Components<br/>pages & layouts]
    API[Route Handlers<br/>/api/v1/*]
    SVC[Domain services<br/>server-only]
    DAL[Data access layer<br/>Supabase server client]
    STATIC[(Static assets CDN<br/>/public/assets, /public/audio)]
  end

  subgraph Supabase
    AUTH[Supabase Auth<br/>anonymous + Google + email]
    PG[(Postgres<br/>tables + RLS + RPC functions)]
    ST[(Storage<br/>user uploads only)]
  end

  UI -- fetch JSON --> API
  UI -- images/audio --> STATIC
  AP -- streams --> STATIC
  SBJS -- sign in / link identity --> AUTH
  PX -- refresh cookie --> AUTH
  RSC --> SVC
  API --> SVC
  SVC --> DAL
  DAL -- user JWT, RLS applies --> PG
  DAL -- signed URLs --> ST
  AUTH --- PG
```

**Principles**
1. **The database is the security boundary.** Every table has Row Level Security (RLS).
   Wish message text is never readable by a direct table query. It is only returned by
   a Postgres function that applies the reveal and privacy rules. A bug in the UI or API
   therefore cannot leak a sealed wish.
2. **One source of truth per concern.**
   - Asset catalog: in code.
   - Validation: Zod.
   - Permissions: Postgres.
   - Design tokens: your designs, as Tailwind `@theme`.
3. **Thin route handlers, fat services.** A handler parses input with Zod, calls a domain
   service and maps the result to HTTP. The services hold the business rules and are
   unit-tested.
4. **Static brand assets go on the CDN, not into the database.** Supabase Storage is
   reserved for user-generated files.

---

## 2. Frontend folder structure

```
everwish/
├─ docs/                         # architecture, design intake, decisions (ADRs)
├─ public/
│  ├─ assets/
│  │  ├─ trees/                  # your 12/15 tree PNG/SVGs: <id>.png / .svg
│  │  ├─ variations/             # 8 themed variations
│  │  ├─ ornaments/              # 24 ornaments
│  │  ├─ backgrounds/            # 8 scenes (original + generated portrait crops)
│  │  ├─ wish-cards/             # 3 card themes (paper + corner art)
│  │  ├─ buttons/                # only if buttons ship as images (see decision D3)
│  │  ├─ icons/                  # your 16 UI icons (SVG)
│  │  └─ brand/                  # logo lockups, app icons, favicon, OG base
│  └─ audio/                     # 5 tracks, .mp3 + .ogg
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx              # fonts, AudioProvider, Toaster, metadata
│  │  ├─ globals.css             # Tailwind v4 + @theme design tokens
│  │  ├─ (marketing)/
│  │  │  ├─ page.tsx             # landing
│  │  │  └─ how-it-works/ about/ terms/ privacy/
│  │  ├─ (app)/
│  │  │  ├─ create/page.tsx      # create-tree wizard
│  │  │  ├─ t/[slug]/
│  │  │  │  ├─ page.tsx          # tree page (owner or visitor mode)
│  │  │  │  ├─ wish/page.tsx     # write-a-wish flow
│  │  │  │  ├─ edit/page.tsx     # decorate / customise (owner)
│  │  │  │  ├─ settings/page.tsx # reveal date, close wishes, delete (owner)
│  │  │  │  └─ opengraph-image.tsx  # share preview image
│  │  │  └─ me/
│  │  │     ├─ page.tsx          # My Trees
│  │  │     └─ wishes/page.tsx   # wishes I've written
│  │  ├─ (auth)/
│  │  │  ├─ sign-in/page.tsx
│  │  │  └─ auth/callback/route.ts   # OAuth / magic-link code exchange
│  │  └─ api/v1/...              # Route Handlers (section 6)
│  ├─ features/                  # feature modules: UI + logic per domain
│  │  ├─ trees/
│  │  │  ├─ components/          # TreeScene, TreeCanvas, OrnamentSlot, TreePager…
│  │  │  ├─ schemas.ts           # Zod: CreateTree, UpdateTree
│  │  │  ├─ service.ts           # server-only business rules
│  │  │  ├─ queries.ts           # server-only data access
│  │  │  └─ hooks.ts             # client hooks (useTreePage…)
│  │  ├─ wishes/                 # WishComposer, WishCard, WishReader, ReportDialog…
│  │  ├─ auth/                   # SignInPanel, useSession, ensureAnonymousSession
│  │  ├─ audio/                  # AudioProvider, MusicToggle, useAudio
│  │  └─ share/                  # ShareSheet, copy-link, native share
│  ├─ components/
│  │  ├─ ui/                     # shared primitives built from your designs:
│  │  │                          # Button, IconButton, Panel, Modal, Sheet, Stepper,
│  │  │                          # Pill, Tabs, TextArea, CharCounter, Toast
│  │  ├─ brand/                  # Logo, AppIcon
│  │  └─ layout/                 # TopBar, Menu, Footer, PageShell
│  ├─ catalog/                   # typed asset catalog (single source of truth)
│  │  ├─ trees.ts  variations.ts  ornaments.ts  backgrounds.ts
│  │  ├─ wish-cards.ts  music.ts  icons.ts
│  │  └─ index.ts                # exports catalog + Zod enums of valid IDs
│  ├─ lib/
│  │  ├─ supabase/
│  │  │  ├─ client.ts            # browser client (auth calls only)
│  │  │  ├─ server.ts            # server client bound to request cookies
│  │  │  └─ admin.ts             # secret-key client, server-only, used rarely
│  │  ├─ env.ts                  # Zod-validated environment variables
│  │  ├─ http.ts                 # apiHandler(): parse → service → JSON + error mapping
│  │  ├─ errors.ts               # AppError types → HTTP status codes
│  │  ├─ rate-limit.ts
│  │  └─ utils.ts                # cn(), date helpers
│  ├─ types/
│  │  └─ database.ts             # generated by `supabase gen types`
│  └─ proxy.ts                   # Next.js 16 "proxy" (formerly middleware): refreshes the session
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/                # versioned SQL; never edited after merge
│  ├─ seed.sql                   # local demo data
│  └─ tests/                     # pgTAP tests for RLS and RPC functions
├─ tests/
│  ├─ unit/                      # Vitest
│  └─ e2e/                       # Playwright
└─ scripts/
   └─ process-assets.ts          # resize, compress and portrait-crop assets (section 8)
```

**Why feature modules.** Each feature owns its components, schemas, service and queries,
so adding something later (gifts, advent calendar and so on) means adding a folder, not
touching every layer. `components/ui` holds only design-system primitives with no
business logic.

---

## 3. Backend architecture

```
Request ─▶ proxy.ts (refresh session cookie)
        ─▶ Route Handler  (src/app/api/v1/**/route.ts)
             1. parse & validate input   ← Zod schema (shared with the form)
             2. get the current user     ← supabase.auth.getUser()
             3. call domain service       ← src/features/*/service.ts
        ─▶ Service: business rules (tree open? one tree per year? …)
        ─▶ Data access: Supabase server client using the USER'S JWT
             • reads  → tables/views (RLS filters rows)
             • writes → Postgres RPC functions (atomic, rules enforced in SQL)
        ◀─ typed result → JSON response { data } | { error: { code, message } }
```

- **User-scoped by default.** The server client carries the caller's session, so RLS
  always applies. The secret-key admin client is used only for moderation and
  account-merge tasks, never for normal reads.
- **Atomic operations live in SQL functions** (`create_wish`, `read_wish`,
  `create_tree`). This prevents races, for example two people taking the same ornament
  slot at the same moment.
- **Server Components** call the same `queries.ts` functions directly for the first
  render. No HTTP round-trip is needed, and pages render fast and work well with SEO
  and share previews.
- **Client mutations** (posting a wish, editing a tree) go through Route Handlers. The
  forms use React Hook Form with the shared Zod resolver.
- **Errors:** one `AppError` type with a code such as `TREE_CLOSED`, `NOT_REVEALED`,
  `RATE_LIMITED`, `FORBIDDEN` or `VALIDATION`, mapped to HTTP status codes and to
  messages your designs provide.
- **Abuse protection:**
  - per-user and per-tree rate limits, checked inside `create_wish`;
  - a captcha (Cloudflare Turnstile, natively supported by Supabase Auth) on anonymous
    sign-in;
  - message length capped at 1000 characters, matching the "0/1000" counter on your cards;
  - a report flow.

---

## 4. Database architecture

### Entity overview

```mermaid
erDiagram
  auth_users ||--|| profiles : has
  profiles ||--o{ trees : owns
  trees ||--o{ wishes : receives
  wishes ||--|| wish_contents : "sealed content"
  profiles ||--o{ wish_contents : writes
  wishes ||--o{ reports : "reported in"
```

### Tables (key columns)

**`profiles`**: one row per auth user, created by a trigger.
`id uuid PK → auth.users`, `display_name text`, `is_anonymous bool`,
`locale text`, `created_at`.

**`trees`**
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| slug | text unique | 8-character share code (Base58, no lookalike characters), used in `/t/{slug}` |
| owner_id | uuid → profiles | |
| title | text (≤ 30) | e.g. "Akshuu's tree" |
| owner_name | text (≤ 30) | shown as "Dear {owner_name}," |
| tree_style_id | text | catalog ID, e.g. `classic-pine` |
| variation_id | text null | catalog ID (see decision D2) |
| background_id | text | catalog ID |
| music_track_id | text null | catalog ID; null means no music |
| reveal_at | timestamptz | when wishes unlock (decision D1) |
| closes_at | timestamptz null | after this, no new wishes |
| accepting_wishes | bool | owner can stop new wishes early |
| wish_count | int | maintained by `create_wish`; drives page and slot allocation |
| created_at, updated_at | timestamptz | |

**`wishes`**: public metadata only. Safe to show on the tree before the reveal.
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| tree_id | uuid → trees | |
| position | int | 0-based; page = position / 12, slot = position % 12 |
| ornament_id | text | catalog ID |
| card_theme_id | text | catalog ID |
| display_name | text null | null when the writer is anonymous; rendered as "Anonymous" |
| identity_mode | enum `signed \| secret \| guess` | |
| traits | text[] | e.g. `{kind,fun}`, used by the category tabs |
| is_public | bool | writer allows public reading after the reveal |
| status | enum `visible \| hidden \| removed` | moderation |
| created_at | timestamptz | |
| | | `unique(tree_id, position)` |

**`wish_contents`**: sealed. RLS is on **with no SELECT policies at all**, so it can only
be read through `read_wish()`.
`wish_id PK → wishes`, `author_id uuid → profiles`, `message text (≤1000)`,
`signature text`, `hints jsonb` (for "let them guess").

Keeping `author_id` here, rather than on `wishes`, means an anonymous writer's identity
can never be read from the public table, not even by the tree owner.

**`reports`**: `id`, `wish_id`, `reporter_id`, `reason`, `details`, `status`,
`created_at`. Insert only; read by admins only.

### Asset catalog: in code, not in tables
Tree styles, ornaments, backgrounds, cards and music are **typed constants in
`src/catalog/`**. Each entry holds its id, name, file paths and metadata, such as the
portrait focal point for a background or a `pro` flag. The database stores only the IDs,
and Zod rejects any ID not in the catalog. Assets and their metadata are versioned
together in git, and there is nothing to keep in sync. If the catalog ever needs to
become admin-editable, it can move into tables without changing the API.

### Functions (RPC) and policies

| Function | Rule enforced |
|---|---|
| `create_tree(...)` | caller is signed in (anonymous allowed); one-tree-per-year limit if adopted; generates a unique slug |
| `create_wish(slug, ...)` | tree is accepting wishes and not closed; rate limit; locks the tree row → `position = wish_count++`; inserts `wishes` + `wish_contents` in one transaction |
| `read_wish(wish_id)` | returns the message **only if** the caller is the author **or** (the caller is the owner **and** `now() ≥ reveal_at`) **or** (`is_public` **and** `now() ≥ reveal_at`). Never returns `author_id`. Returns a typed `NOT_REVEALED` / `PRIVATE` reason otherwise |
| `get_tree_page(slug, page, trait?)` | ornament metadata for one page, total pages and per-trait counts |

| Table | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| trees | anyone (public by link) | owner only (update or delete own) |
| wishes | anyone, where `status = 'visible'` | via `create_wish` only; owner may hide; author may delete own before the reveal |
| wish_contents | **nobody** (function only) | via `create_wish` only |
| reports | admins | any signed-in user (insert) |
| profiles | self | self |

Every rule above gets a pgTAP test. For example: a visitor can't read a private wish
after the reveal, the owner can't read before the reveal, and the owner can't see who
wrote an anonymous wish.

---

## 5. Authentication flow

The goal matches the reference experience: **nobody is forced to sign up to create a
tree or leave a wish**, yet ownership is still secure and can be kept across devices.

1. **First write action.** Clicking "Create Tree" or "Hang my wish" calls
   `supabase.auth.signInAnonymously()` behind a captcha. This gives a real `auth.uid()`
   stored in an HTTP-only cookie, so RLS works the same way for every user.
2. **Owners keep their tree.** "Save my tree / sign in" calls
   `linkIdentity({ provider: 'google' })`, or sends an email magic link. The anonymous
   user is **upgraded in place**: the same `uid`, and every tree and wish stays attached.
3. **Returning on a new device.** The user signs in with Google or email, and
   `/auth/callback` exchanges the code for a session cookie.
4. **Edge case.** If someone already has an account and signs into it from an anonymous
   session, a server-side merge moves the anonymous user's trees and wishes to the
   account. It uses the admin client and a one-time token proving ownership of the
   anonymous session.

```mermaid
sequenceDiagram
  participant U as User
  participant B as Browser
  participant N as Next.js
  participant A as Supabase Auth
  participant D as Postgres
  U->>B: Create Tree
  B->>A: signInAnonymously(captcha)
  A-->>B: session (cookie)
  B->>N: POST /api/v1/trees (cookie)
  N->>D: rpc create_tree (user JWT → RLS)
  D-->>N: tree {slug}
  N-->>B: 201 {slug} → /t/{slug}
  U->>B: "Keep my tree" → Google
  B->>A: linkIdentity(google)
  A-->>N: /auth/callback?code=…
  N->>A: exchangeCodeForSession
  N-->>B: same uid, now permanent
```

`proxy.ts` refreshes expiring sessions on every request. Server code always verifies
the user with `getUser()` or `getClaims()`, never trusting unverified cookie data.
Owner-only pages (`/t/[slug]/edit`, `/settings`, `/me`) check ownership on the server.
A visitor who opens the edit page sees the visitor view or is redirected.

---

## 6. API endpoints (`/api/v1`)

All endpoints:
- return JSON, either `{ data }` or `{ error: { code, message } }`;
- validate input with Zod;
- identify the caller from the session cookie.

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/trees` | signed-in (anonymous ok) | Create a tree → `{ slug }` |
| GET | `/trees/{slug}` | anyone | Tree info: title, owner name, style, background, music, reveal/close dates, `isOwner` |
| PATCH | `/trees/{slug}` | owner | Update name, style, variation, background, music, `closes_at`, `accepting_wishes` |
| DELETE | `/trees/{slug}` | owner | Delete the tree and its wishes |
| GET | `/trees/{slug}/wishes?page=&trait=` | anyone | One page of ornaments (no messages), total pages, trait counts |
| POST | `/trees/{slug}/wishes` | signed-in (anonymous ok) | Hang a wish → `{ id, page, slot }` |
| GET | `/wishes/{id}` | per `read_wish` rules | Message content, or `{ locked: 'NOT_REVEALED' \| 'PRIVATE', revealAt }` |
| PATCH | `/wishes/{id}` | author, before the reveal | Edit own wish |
| DELETE | `/wishes/{id}` | author before the reveal / owner (hide) | Remove or hide a wish |
| POST | `/wishes/{id}/report` | signed-in | Report a wish |
| GET | `/me` | signed-in | Profile + `isAnonymous` |
| GET | `/me/trees` | signed-in | My Trees list |
| GET | `/me/wishes` | signed-in | Wishes I've written, across trees |
| POST | `/me/merge` | signed-in | Merge an anonymous session into the account (section 5, step 4) |
| GET | `/health` | public | Uptime check (app + DB) |

Non-JSON routes:
- `GET /auth/callback`: OAuth and magic-link code exchange.
- `GET /t/{slug}/opengraph-image`: generated share image showing the tree, name and
  wish count. This is what appears when the link is pasted into WhatsApp or Instagram.

The asset catalog needs no endpoint: it ships with the frontend bundle.

---

## 7. Component hierarchy (provisional, will be mapped 1:1 to your screens)

```
RootLayout
├─ AudioProvider                     (one <audio> element, survives page navigation)
├─ Toaster
└─ PageShell
   ├─ TopBar ─ Logo · MusicToggle · MenuButton → Menu (Sheet)
   └─ <page>

LandingPage
└─ Hero (Logo, Create Tree [Button.primary]) · HowItWorks · Footer

CreateTreeWizard  (/create, Stepper)
├─ Step: NameStep            (TextField + CharCounter, RHF + Zod)
├─ Step: TreeStylePicker     (grid of TreeTile ← catalog.trees)
├─ Step: VariationPicker     (← catalog.variations)          [if D2 keeps it]
├─ Step: BackgroundPicker    (BackgroundThumb ← catalog.backgrounds)
├─ Step: MusicPicker         (TrackRow with preview ← catalog.music)
└─ LivePreview               (TreeScene)

TreePage  (/t/[slug])
├─ TreeHeader       (title, "N wishes · Page x of y", TraitTabs)
├─ TreeScene
│  ├─ SceneBackground   (next/image, focal-point crop)
│  ├─ TreeIllustration  (style + variation)
│  └─ OrnamentLayer
│     └─ OrnamentSlot ×12   (Ornament + name tag; tap → WishReader)
├─ TreePager        (IconButton ← / →, swipe)
├─ ActionBar
│  ├─ visitor: Leave a wish [primary] · Create my tree
│  └─ owner:   Share · Decorate · Wishes · Settings
├─ WishReader (Modal)  → WishCard (read-only) | LockedNotice | ReportDialog
└─ ShareSheet (Sheet)  → copy link · native share · QR (optional)

WishComposer  (/t/[slug]/wish, Stepper)
├─ Step 1: WishCard (editable: "Dear {owner}", TextArea, StarterPrompts,
│          signature, CharCounter 0/1000) · IdentityModePicker
├─ Step 2: OrnamentPicker (← catalog.ornaments) · CardThemePicker · TraitPicker
└─ Step 3: Review → Hang my wish → success animation → back to tree with ornament highlighted

MyTreesPage (/me) → TreeListItem ×n · WishesIWrote
TreeEditor (/t/[slug]/edit) → TreeScene (live) + pickers + Undo/Redo + Preview + Save
```

**Shared UI primitives** (`components/ui`, styled only from your tokens):
- `Button` with variants `primary-gold` and `outline`, plus `IconButton` (the gold ring).
  These map to the buttons on your sheet.
- `Panel`, `Modal`, `Sheet`, `Stepper`, `Tabs`, `Pill`, `TextArea`, `CharCounter`, `Toast`.

**Animations** (Framer Motion, final specs pending your designs):
- ornament drop-in when a wish is hung;
- star and light twinkle on the tree;
- page-slide between tree pages;
- modal and sheet spring transitions;
- step transitions in the wizards.

All of them respect `prefers-reduced-motion`.

---

## 8. Asset management strategy

1. **Intake.** Your original files go in `assets-src/` (git LFS if large) with your
   names preserved. A mapping file assigns each one a stable ID in kebab-case, e.g.
   `velvet-red`. IDs never change, while display names can.
2. **Processing script** (`scripts/process-assets.ts`, using `sharp`). This only
   optimises your files. It never alters the artwork.
   - **Trees, ornaments and cards:** keep SVG where provided; otherwise export
     transparent WebP/PNG at 1x and 2x.
   - **Backgrounds:** keep the 1920×1080 original. Also create a portrait version for
     phones, cropped around a focal point you approve per background.
   - **Audio:** keep MP3 + OGG, normalised loudness at 128 kbps.
3. **Delivery.**
   - Files are served from `/public` via the Vercel CDN, with immutable caching and
     hashed paths.
   - Images go through `next/image`: AVIF/WebP, `sizes`, blur placeholders for
     backgrounds, and priority loading for the visible tree.
4. **Catalog.** `src/catalog/*.ts` is the only place components look up assets. No
   component hard-codes a file path. This keeps the rule "never replace my
   illustrations" enforceable: every visual comes from your files via the catalog.
5. **Audio behaviour.**
   - Browsers block autoplay, so music starts on the first user tap, with a clear
     toggle as in the reference site.
   - Files use `preload="none"` until needed, with a fade-in/out via a Web Audio gain
     node.
   - Mute is remembered in `localStorage`, and the track is paused when the tab is
     hidden.
   - The track is chosen per tree.
6. **Supabase Storage** is used only for user-generated files, if any are added later
   (avatars, custom backgrounds). Those buckets have RLS and are served via signed or
   public URLs.

---

## 9. Deployment architecture

```
GitHub repo
  ├─ PR → Vercel Preview deployment ──▶ Supabase "staging" project (or Supabase branch)
  │        CI: typecheck · lint · Vitest · pgTAP · Playwright against the preview
  └─ main → Vercel Production ──▶ Supabase "production" project
             DB migrations applied by CI (`supabase db push`) before the deploy is promoted
```

- **Regions:** Supabase is placed nearest the main audience, and Vercel Functions run in
  the matching region to keep app↔DB latency low. Static assets are global on the CDN.
- **Environment variables**, validated at boot by `lib/env.ts`:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SECRET_KEY` (server-only, never sent to the browser)
  - `NEXT_PUBLIC_SITE_URL`
  - `TURNSTILE_SECRET_KEY`

  Supabase can be connected through the Vercel Marketplace integration, which fills
  these in automatically.
- **Auth configuration:** Google OAuth client, site URL and redirect URLs per
  environment; anonymous sign-ins enabled; captcha enabled.
- **Observability:** Vercel logs and analytics, Supabase logs, and an error tracker
  (optional).
- **Local development:** `supabase start` (local Postgres and Auth in Docker) and
  `next dev`, with seed data for a demo tree.

---

## 10. How the modules communicate (summary)

| From → To | Mechanism | Contract |
|---|---|---|
| Form (RHF) → Route Handler | `fetch` JSON | Shared Zod schema (`features/*/schemas.ts`) |
| Route Handler → Service | function call | Typed input/output, throws `AppError` |
| Server Component → Service/Queries | function call | Same functions as the API; no HTTP hop |
| Service → Postgres | supabase-js with the user's JWT | Generated `database.ts` types; RLS + RPC enforce rules |
| Browser → Supabase Auth | supabase-js (auth only) | Session in HTTP-only cookie, refreshed by `proxy.ts` |
| Any component → assets | `catalog` lookup | Asset IDs; paths never hard-coded |
| Any component → music | `useAudio()` context | `play(trackId) / toggle() / muted` |
| Tree page ↔ wish flow | URL (`/t/{slug}/wish`) + router refresh | After success, return to the tree and highlight the new ornament |

---

## 11. Decisions needed before implementation

| # | Decision | My recommendation |
|---|---|---|
| D1 | **Reveal rule:** a fixed date (e.g. Dec 25), an owner-chosen date, or instant reading? | **Decided:** one universal day, 25 December every year; each wish opens on the first 25 Dec after it was written ([CHRISTMAS_REVEAL.md](CHRISTMAS_REVEAL.md)) |
| D2 | **Tree vs variation:** are the 8 variations separate choices or overlays on a base tree? | Waiting for your screens |
| D3 | **Buttons:** ship your button PNGs as images, or rebuild them in CSS to match pixel-for-pixel using your icon SVGs? | CSS rebuild, visually identical, so text, hover/press/disabled states, translation and sharpness all work. **Only with your permission.** |
| D4 | **Lucide:** use it only for icons your designs don't cover? | Yes; your icons always win |
| D5 | **Ornaments per page** (reference uses 12) | Taken from your tree screen layout |
| D6 | **Sign-in options:** Google only, or Google + email magic link? | Both |
| D7 | **Out of scope for v1:** paid "Pro"/shine ornaments, gifts, top fans, advent calendar, multiple languages? | Out of v1; the architecture leaves room for each as a new feature module |

---

## 12. Proposed build order (each module tested before the next)

1. **Scaffold:** tokens from your designs, fonts, catalog, UI primitives (visual check
   against Figma).
2. **Supabase:** schema, RLS and RPC functions, plus pgTAP tests.
3. **Auth:** anonymous sign-in, link identity, callback, proxy.
4. **Create-tree wizard** and tree page (owner and visitor).
5. **Wish composer** and wish reader (reveal and privacy rules, end-to-end).
6. **Share:** OG image and share sheet.
7. **My Trees,** settings, editor.
8. **Audio,** animations polish, accessibility, performance.
9. **Deployment pipeline** and production hardening.
