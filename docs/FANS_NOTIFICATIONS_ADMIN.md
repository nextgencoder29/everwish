# Top Fans, notifications and administration

Migrations: `20261209001700_moderator_role.sql` and `20261209001800_fans_notifications_admin.sql`.
Tests:
- pgTAP: `supabase/tests/fans_notifications_admin.test.sql`
- Integration: `tests/integration/fans-notifications-admin.test.ts`
- Unit: `tests/unit/fans-notifications-admin.test.ts`
- End-to-end: `tests/e2e/fans-notifications-admin.e2e.test.mjs`

## 1. Roles and permissions

| Role | Who | Can |
|---|---|---|
| visitor | no session | read public trees and Top Fans |
| guest | anonymous session | the above, plus write and report wishes. No inbox, no email settings |
| user | registered account | the above, plus own trees, the inbox and settings |
| moderator | `profiles.role = 'moderator'` | the admin overview, wishes, reports, spam and their own audit entries |
| admin | `profiles.role = 'admin'` | everything, including users, trees, roles, suspensions, deletions and the full audit log |

Every rule is checked three times:
1. **Page / API guard.** `requireStaff()` in `src/features/auth/staff.ts` reads the role from
   the database (`staff_role()`), never from the browser or the JWT. A visitor is sent to
   sign in. A signed-in person without the role gets a 404, so the admin area isn't advertised.
2. **Server action.** Every action in `src/features/admin/actions.ts` checks the role again.
3. **Database.** Every `admin_*` function is `security definer` and calls
   `require_staff('moderator' | 'admin')`. Anonymous callers can't even execute them.
   Staff have no direct table access.

A suspended account has no staff role (`staff_role()` returns null). Nobody can change their
own role, suspend themselves or delete themselves. Admins can't be suspended or deleted until
their role is changed. Every staff change is written to `admin_actions` (the audit log).

**Making the first admin.** In the Supabase SQL editor (or `psql`), run:
```sql
update public.profiles set role = 'admin'
 where id = (select id from auth.users where email = 'you@example.com');
```
After that, admins promote others from **Admin → Users**.

## 2. Top Fans

`get_leaderboard(slug, limit)` is public, and the database applies every rule:

- **A valid wish** is shown on the tree (status `visible`) and has opened (its Christmas Day
  has come). The board therefore fills up on 25 December, and sealed wishes never reveal who
  wrote what early.
- **Ranking.** Fans are ranked by number of valid signed wishes. Equal counts share a rank
  (1, 1, 3, …). A fan appears under the name they signed with most recently.
- **Anonymous contributors.** Unsigned wishes, and signed wishes by people who turned off
  "Show my name on Top Fans", add up in one **Anonymous** row (wish count plus number of
  fans). Nobody in it is named.
- **The viewer's own row** is marked "(you)".
- **Suspended accounts** don't appear.
- **Owner settings** (`/t/{slug}/settings`):
  - Visibility: Everyone, Only me, or Nobody.
  - "Count anonymous wishes": shows or hides the anonymous row.
- **Fan setting** (`/me/settings`): "Show my name on Top Fans", which applies to all trees.

## 3. Notifications

**In-app.** The bell in the top bars polls `GET /api/notifications` every minute while the
tab is visible. It shows the unread count and the five latest. The inbox at
`/me/notifications` has All / Unread, mark read or unread, delete, and older pages.

| Type | When | Says |
|---|---|---|
| `new_wish` | a wish is hung on your tree | "Someone hung a wish on …". Never who, never what |
| `tree_revealed` | Christmas morning (the job) | how many wishes opened |
| `report_update` | a report you made is handled | the outcome |
| `system` | staff closed, restored or deleted your tree | what happened and the reason |

**Preferences** (`/me/settings`, registered accounts only). Each change saves immediately.
- New wishes: in-app on/off, and email off / right away / daily summary.
- Christmas Day: in-app, and email.
- Updates on reports: in-app.

A trigger on `notifications` applies the preferences: it queues an email in
`notification_emails` and drops the in-app row if in-app is turned off. Changing an email
setting skips emails that are queued but not yet sent.

**Email (optional).** Emails are sent by a scheduled job:

```
GET or POST /api/jobs/notifications            # instant emails + Christmas alerts
GET or POST /api/jobs/notifications/daily       # daily digests (also: ?batch=daily on the first route)
Authorization: Bearer $JOBS_SECRET   (or $CRON_SECRET)
```

- On Vercel, `vercel.json` already schedules both: the instant one every 15 minutes, the
  daily one at 08:00 UTC. Vercel sends `CRON_SECRET` itself; set it in the project's
  environment variables.
- Any other scheduler works too (Supabase cron calling the URL, GitHub Actions, …) with `JOBS_SECRET`.
- The job queues the Christmas alerts (once per tree per year, idempotent), claims due emails
  with row locks (so overlapping runs never double-send), sends them, and records the result.
  Failures are retried, up to 5 attempts.
- **Provider** (`src/features/notifications/email-driver.ts`): Resend over HTTP when
  `RESEND_API_KEY` and `EMAIL_FROM` are set, otherwise SMTP (Gmail by default) when
  `SMTP_USER` and `SMTP_PASSWORD` are set.
- **Without either provider** nothing is sent, the queue keeps the emails,
  and in-app notifications work as normal.
- **Without `JOBS_SECRET` or `CRON_SECRET`** the job routes answer 401 to everyone.

| Variable | Required | Purpose |
|---|---|---|
| `JOBS_SECRET` / `CRON_SECRET` | to run the job | 32+ random characters (`openssl rand -hex 32`); `CRON_SECRET` is the one Vercel's scheduler sends |
| `RESEND_API_KEY` | to send email | Resend API key |
| `EMAIL_FROM` | with Resend | e.g. `Everwish <hello@your-domain.com>`, on a domain verified with Resend; optional with Gmail |
| `SMTP_USER` | to send with Gmail | the Gmail address that sends the emails |
| `SMTP_PASSWORD` | to send with Gmail | a Google App Password (needs 2-Step Verification); spaces are ignored |
| `SMTP_HOST`, `SMTP_PORT` | no | another SMTP server; default `smtp.gmail.com`, `465` |

## 4. Reporting

Anyone who can read an opened wish (and didn't write it) sees **Report this wish** under it.
Visitors get a guest session for this. The form asks for a reason (spam, harassment, hate,
sexual, self-harm, private information, other) plus optional details. Each person can report
a wish once. Moderators never see who reported it.

## 5. Admin dashboard (`/admin`)

| Page | Role | What |
|---|---|---|
| Overview | moderator | Total users (registered/guests), trees, wishes, open reports, suspensions, refused attempts; the last 14 days; recent staff actions |
| Reports | moderator | Queue with the reported wish, reason and details. Actions: take it, dismiss, hide wish, remove wish. The reporter is told the outcome |
| Wishes | moderator | Search and filter (reported, visible, hidden, removed). Actions: show, hide, remove. **Message text is visible only for reported wishes**; signed names only once opened or reported |
| Spam | moderator | Refused attempts by kind, the busiest sources, the most targeted trees, and two signals: bursts from one account, and the same text on 3+ trees ("Remove every copy"). Admins can suspend the account behind a burst |
| Users | admin | Search and filter (registered, guests, staff, suspended). Change role, suspend or lift, remove all their wishes, delete the account |
| Trees | admin | Search and filter (open, closed, suspended, reported). Close or reopen, suspend or restore (the owner is told, with the reason), delete |
| Audit log | moderator | Every staff action. Admins see everyone's; moderators see their own |

- **Suspended account:** can't write wishes or create trees.
- **Suspended tree:** hidden from visitors (it answers "not found"), closed to wishes, and
  still visible to its owner with a notice. Restoring a tree leaves it closed until it is
  reopened.
- **Refused attempts** are logged by the wish server action (spam, rate limit, duplicate,
  bot or forged form, expired form, suspended account). Each is stored with a keyed hash of
  the visitor's address, never the address itself; staff see a 10-character prefix.

**API:** `GET /api/admin/overview` returns the totals and the last 14 days as JSON, for staff
only (401 without a session, 403 without a staff role).

## 6. Where the code is

| Path | What |
|---|---|
| `src/features/trees/components/public/top-fans.tsx` | Top Fans board |
| `src/features/trees/settings-actions.ts`, `components/settings/` | Tree settings |
| `src/features/notifications/` | `describe.ts` (wording), `queries.ts`, `actions.ts`, `email-content.ts`, `email-driver.ts`, `job.ts`, bell, inbox and preferences components |
| `src/features/account/components/account-nav.tsx` | Account area navigation |
| `src/features/wishes/report-action.ts`, `components/report-wish.tsx` | Reporting |
| `src/features/admin/` | Queries, actions, audit wording, admin UI pieces |
| `src/features/auth/staff.ts` | `getStaffRole`, `requireStaff` |
| `src/app/admin/*`, `src/app/me/{notifications,settings}`, `src/app/api/*` | Pages and routes |
