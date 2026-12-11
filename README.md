# Everwish

An interactive digital wish-tree platform. Someone creates a tree and shares its
link; friends hang wishes on it as ornaments; every wish opens on Christmas Day.

Stack: Next.js 16 (App Router, Cache Components) · React 19 · TypeScript ·
Tailwind CSS v4 · Motion · Supabase (Postgres, Auth) · React Hook Form + Zod.
Hosting: Vercel (app) + Supabase (database and auth).

- [What's in it](#whats-in-it)
- [Installation](#installation)
- [Local development](#local-development)
- [Tests](#tests)
- [Deployment (Vercel + Supabase)](#deployment-vercel--supabase)
- [Known limitations](#known-limitations)
- [Documentation](#documentation)

---

## What's in it

| Area | Where |
|---|---|
| Accounts: email sign-up with confirmation, login, logout, password reset, Google | `/sign-up`, `/sign-in`, `/forgot-password`, `/me` |
| Tree creation wizard (7 steps, saved as you go) | `/create` |
| Tree editor: designs, backgrounds, decorations, lights, music, history | `/t/{slug}/edit` |
| Public tree page: wishes, counter, music player, sharing, Top Fans | `/tree/{username}/{slug}` |
| Wishes from guests (no account) or signed-in people, signed or anonymous | `/tree/{username}/{slug}/wish` |
| The owner's wish manager: search, filter, sort, pin, hide, delete | `/t/{slug}/wishes` |
| Tree settings: Top Fans visibility, accepting wishes | `/t/{slug}/settings` |
| Notifications: bell, inbox, preferences, optional email | `/me/notifications`, `/me/settings` |
| Moderation: reports, wishes, users, trees, spam, audit log (role-based) | `/admin` |
| Link previews and shareable images | `/tree/{username}/{slug}/image` |

Permissions are enforced in the database (Row Level Security and checked
functions), then again on the server; nothing the browser sends is trusted.

---

## Installation

**Requirements**
- Node.js 22 (`engines` in `package.json`) and npm.
- Docker, for the local Supabase stack.
- The Supabase CLI. It runs through `npx supabase`, so there's nothing to install globally.

```bash
git clone <your-repo-url> everwish && cd everwish
npm install
cp .env.example .env.local
```

## Local development

1. **Start Supabase.** The first run downloads the Docker images.

   ```bash
   npm run db:start        # Postgres, Auth, REST API, and Mailpit (email catcher)
   npx supabase status     # prints the local URL and keys
   ```

2. **Fill in `.env.local`** with the values `supabase status` printed:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   SUPABASE_SECRET_KEY=sb_secret_…
   ```

   The optional variables (emails, scheduled jobs) are described in `.env.example`.
   The app runs without them.

3. **Run the app**

   ```bash
   npm run dev             # http://localhost:3000
   ```

   - Confirmation and reset emails arrive in Mailpit at <http://127.0.0.1:54324>.
   - Google sign-in needs OAuth credentials in `supabase/.env`; copy `supabase/.env.example` to start.

4. **Make yourself an admin** (optional). Sign up, confirm your email, then run:

   ```bash
   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
     -c "update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');"
   ```

**Database changes:**
- Migrations live in `supabase/migrations/` and run in filename order.
- `npm run db:reset` rebuilds the local database from them.
- `npm run db:types` regenerates `src/types/database.ts` after a schema change.

**Music files:** five original tracks and four Christmas carols (public-domain
melodies in Everwish's own arrangements), all made in code by
`scripts/compose-music.py` (no samples, no third-party music or recordings), are in
`public/audio/`. To use your own recordings instead, replace the files and keep
the names listed in [docs/MUSIC_AND_SHARING.md](docs/MUSIC_AND_SHARING.md).

| Script | What it does |
|---|---|
| `npm run dev` · `build` · `start` | Next.js |
| `npm run lint` · `typecheck` | ESLint · TypeScript |
| `npm run db:start` · `db:reset` · `db:types` | Local Supabase · rebuild from migrations · regenerate types |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Database tests (pgTAP) |
| `npm run test:integration` | API and auth tests against local Supabase |
| `npm run test:e2e` | Browser tests (Playwright) against the production build |

---

## Tests

All suites run against the local Supabase stack (`npm run db:start` first).

```bash
npm run test:db
npm test
npm run test:integration
npm run build && npm run test:e2e
```

The browser tests start `next start` on port 3000 and stop it afterwards. Notable files:

| File | What it covers |
|---|---|
| `tests/e2e/journeys.e2e.test.mjs` | One story through the real UI: register (email confirmation) → logout and login → create, customize and publish a tree → open the shared link on a phone → guest and anonymous wishes → notifications → wish management → music → Top Fans → report and admin moderation |
| `tests/e2e/site-audit.e2e.test.mjs` | Every page, as a visitor, an owner and an admin, at phone, tablet and desktop sizes. Checks for JavaScript and console errors, failed requests, broken images, sideways scrolling, security headers and page timings. API status codes, and that no internals leak. Set `E2E_AUDIT_REPORT=report.json` for the full numbers. |
| the other `tests/e2e/*.e2e.test.mjs` | Each feature in depth: auth, wizard, editor, public page, wishes, music and sharing, Christmas reveal, fans, notifications and admin |

The public tree test plays the real files from `public/audio/`. The music player
and journeys tests serve short generated tones instead, so they can control
track lengths and missing files.

---

## Deployment (Vercel + Supabase)

### 1. Create the Supabase project

1. Create a project at <https://supabase.com/dashboard>, then apply the migrations:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push              # applies supabase/migrations, including catalog data
   ```

   **No terminal?** Open `supabase/setup/everwish-database-setup.sql` (on GitHub: open the file,
   then **Copy raw file**), and in the dashboard go to **SQL Editor → New query**, paste, and **Run**.
   It's every migration in one transaction, and it records them as applied so a later
   `supabase db push` only runs newer ones. Regenerate it after adding a migration with
   `python3 scripts/build-setup-sql.py`.

2. Configure **Authentication** in the dashboard:
   - **URL Configuration:**
     - Site URL: `https://<your-domain>`.
     - Redirect URLs: `https://<your-domain>/**`.
     - If you use preview deployments, also add `https://*-<your-team>.vercel.app/**`.
   - **Sign In / Providers:**
     - Email on, with **Confirm email** on.
     - **Anonymous sign-ins** on: guests need it to leave wishes without an account.
     - Google is optional. Set the client ID and secret, and in Google Cloud add the redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
   - **Email Templates (optional):** Supabase's default emails work as they are: their links come back through `/auth/callback`. They must be opened in the same browser the person signed up in (in another browser, the app explains this, and the email is still confirmed). Editing templates requires custom SMTP. Once that's set, paste `supabase/templates/confirmation.html` (subject "Confirm your Everwish account") and `supabase/templates/recovery.html` (subject "Reset your Everwish password"): their links work in any browser.
   - **Before launch:**
     - Set a custom SMTP provider; the built-in sender allows only a few emails an hour.
     - Turn on leaked-password protection.
     - Consider captcha on sign-up and anonymous sign-in.
   - **Password policy:** a minimum of 8 characters with letters and digits, to match the app's forms.

3. Copy from **Project Settings → API Keys**: the project URL, the publishable key and the secret key.

### 2. Deploy to Vercel

1. Import the Git repository in Vercel. The framework (Next.js), build command and output are detected.

2. Add these **environment variables** for Production (and Preview, pointing at a separate Supabase project if you have one):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `NEXT_PUBLIC_SITE_URL` | `https://<your-domain>` (no trailing slash) |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…`, marked **Sensitive** |
   | `CRON_SECRET` | 32+ random characters (`openssl rand -hex 32`), Sensitive |
   | `RESEND_API_KEY`, `EMAIL_FROM` or `SMTP_USER`, `SMTP_PASSWORD` | optional: notification emails through Resend, or free through Gmail |

   A missing or malformed required variable stops the app at startup with a clear error.

3. **Deploy**, then add your domain under Project → Domains, and make sure
   `NEXT_PUBLIC_SITE_URL` and the Supabase Site URL match it.

4. **Scheduled jobs.** `vercel.json` declares two schedules for notification
   emails and Christmas Day alerts:
   - `notifications-instant`: every 15 minutes, calls `POST /api/jobs/notifications`.
   - `notifications-daily`: at 08:00 UTC, calls `POST /api/jobs/notifications/daily`.

   Vercel sends `Authorization: Bearer $CRON_SECRET`, and the routes refuse any call without it.

   To run a job by hand:

   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/jobs/notifications
   ```

5. **Music.** The nine tracks in `public/audio/` deploy with the site. Replace them
   with your own recordings at any time (same file names) and redeploy.

### 3. After the first deploy

- [ ] Sign up on the live site, confirm the email, and sign in.
- [ ] Make yourself an admin. In the Supabase SQL editor, run:
  ```sql
  update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
  ```
- [ ] Create and publish a tree, open its link in a private window, and leave a wish.
- [ ] Check that a link preview shows the tree picture (paste the link into a chat).
- [ ] In Vercel → Project → Schedules, check that both schedules ran.

### Security notes

- **Headers on every response** (`next.config.ts`):
  - `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'`;
  - `nosniff`;
  - a strict Referrer-Policy;
  - Permissions-Policy;
  - HSTS.

  `X-Powered-By` is off.
- **Secret key:** `SUPABASE_SECRET_KEY` is read only by server-only modules (`import "server-only"`). It never reaches the browser.
- **Wish rate limits:** they use the client address from `x-forwarded-for`. Vercel sets that header itself, so visitors can't spoof it. Behind another proxy, make sure the proxy overwrites it.
- **Sign-in redirects:** `?next=` only accepts paths on this site.

---

## Known limitations

- **Home page:** `/` is a functional placeholder until its design is delivered.
- **Music:** the included tracks are simple synthesized pieces (piano, bells, music box, pads), not studio recordings. Replace them with your own for a richer sound (see *Music files* above).
- **Email:** notification emails need `RESEND_API_KEY` and `EMAIL_FROM` (Resend), or `SMTP_USER` and `SMTP_PASSWORD` (a Gmail address and App Password). Without them, in-app notifications still work, and emails stay queued (none are sent).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database & authentication](docs/DATABASE_AND_AUTH.md): migrations, schema, RLS, auth flows, environment variables
- [Tree creation wizard](docs/TREE_WIZARD.md)
- [Tree customization engine](docs/CUSTOMIZATION_ENGINE.md)
- [Public tree page](docs/PUBLIC_TREE_PAGE.md)
- [Wish system](docs/WISH_SYSTEM.md)
- [Music and sharing](docs/MUSIC_AND_SHARING.md): music file names go in `public/audio/`
- [Christmas reveal](docs/CHRISTMAS_REVEAL.md)
- [Top Fans, notifications and administration](docs/FANS_NOTIFICATIONS_ADMIN.md)
- [Design intake](docs/design-intake/design-inventory.md)
