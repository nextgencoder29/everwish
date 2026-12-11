/**
 * End-to-end: Top Fans (ranking, anonymous row, owner visibility settings),
 * notifications (bell, inbox, read/unread, preferences), reporting a wish, and
 * the admin dashboard with its role boundaries (visitor → sign in, user and
 * moderator → 404 where they don't belong, admin → everything).
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { SECRET, PUBLISHABLE } from "../support/local-env.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SUPABASE = "http://127.0.0.1:54321";
const PASSWORD = "snowfall2026";
const SHOTS = process.env.E2E_SCREENSHOTS;

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rest(path, { method = "GET", body, token = SECRET, key = SECRET } = {}) {
  const res = await fetch(`${SUPABASE}${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function account(name, role) {
  const email = `fans-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  if (role) await rest(`/rest/v1/profiles?id=eq.${session.user.id}`, { method: "PATCH", body: { role } });
  const rpc = async (fn, body) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", key: PUBLISHABLE, token: session.access_token, body });
  return { email, name, id: session.user.id, rpc };
}

const wish = async (fan, slug, message, { name = null, isPublic = true } = {}) =>
  (await rest("/rest/v1/rpc/submit_wish", { method: "POST", body: {
    p_author_id: fan.id, p_slug: slug, p_message: message, p_decoration_id: "bauble-gold", p_design_id: "holly",
    p_identity_mode: name ? "signed" : "secret", p_signature: name, p_is_public: isPublic,
  } }))[0].wish_id;

/** Opens a tree's wishes without moving the clock: written last year, so their 25 December has passed. */
async function revealNow(slug) {
  const [tree] = await rest(`/rest/v1/trees?slug=eq.${slug}&select=id`);
  const lastYear = new Date(Date.UTC(new Date().getUTCFullYear() - 1, 10, 1)).toISOString();
  await rest(`/rest/v1/wishes?tree_id=eq.${tree.id}`, { method: "PATCH", body: { created_at: lastYear } });
}

let browser;
before(async () => {
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
after(async () => browser?.close());

async function person(viewport = { width: 1280, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}
const shot = async (page, name, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

async function signIn(page, email, next) {
  await page.goto(`${BASE}/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${BASE}${next}`);
}

describe("Top Fans, notifications and administration", () => {
  let owner, leo, ivy, username, slug, treeUrl;

  before(async () => {
    owner = await account("Olga");
    [leo, ivy] = await Promise.all([account("Leo"), account("Ivy")]);
    username = `olga_${uid()}`.slice(0, 20);
    const [tree] = await owner.rpc("publish_tree", {
      p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Olga", p_owner_name: "Olga",
      p_title: "Olga's Tree", p_template_id: "golden-luxe", p_background_id: "aurora-sky", p_music_track_id: null,
      p_lights_enabled: true, p_starter_decorations: ["star-gold"],
    });
    slug = tree.slug;
    treeUrl = `/tree/${username}/${slug}`;
    // Leo 2 signed, Ivy 2 signed (a tie), 1 anonymous; then a fresh one that stays sealed.
    const run = uid(); // unique text: the moderation queue is shared with earlier runs
    await wish(leo, slug, `Leo one ${run}`, { name: "Leo" });
    await wish(ivy, slug, `Ivy one ${run}`, { name: "Ivy" });
    await wish(leo, slug, `Leo two ${run}`, { name: "Leo" });
    await wish(ivy, slug, `Ivy two ${run}`, { name: "Ivy" });
    await wish(ivy, slug, "From nobody in particular");
    await revealNow(slug);
    await wish(leo, slug, "Leo, sealed until Christmas", { name: "Leo" });
  });

  test("Top Fans: ties share a rank, unsigned wishes form one anonymous row, sealed wishes don't count yet", async () => {
    const { context, page, errors } = await person();
    await page.goto(`${BASE}${treeUrl}`);
    await page.getByTestId("top-fans").waitFor();
    const rows = page.getByTestId("fan-row");
    assert.deepEqual(await rows.getByTestId("fan-rank").allTextContents(), ["1", "1"]);
    assert.deepEqual((await rows.getByTestId("fan-name").allTextContents()).sort(), ["Ivy", "Leo"]);
    assert.deepEqual(await rows.getByTestId("fan-count").allTextContents(), ["2 wishes", "2 wishes"]);
    assert.match(await page.getByTestId("fan-anonymous").innerText(), /Anonymous\s*1 fan[\s\S]*1 wish/);
    assert.equal(await page.getByTestId("notification-bell").count(), 0, "visitors have no bell");
    await page.getByTestId("top-fans").scrollIntoViewIfNeeded();
    await shot(page, "f1-top-fans");
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("owner: the bell, the inbox, read/unread and preferences", async () => {
    const { context, page, errors } = await person();
    await signIn(page, owner.email, treeUrl);
    const badge = page.getByTestId("notification-badge");
    await badge.waitFor();
    assert.equal(await badge.textContent(), "6");
    await page.getByTestId("notification-bell").click();
    await page.getByTestId("notification-panel").waitFor();
    assert.equal(await page.getByTestId("bell-item").count(), 5);
    assert.match(await page.getByTestId("notification-panel").innerText(), /A new wish arrived/);
    assert.doesNotMatch(await page.getByTestId("notification-panel").innerText(), /Leo|Ivy/, "alerts never name the sender");
    await shot(page, "f2-bell");

    await page.getByTestId("bell-see-all").click();
    await page.waitForURL(`${BASE}/me/notifications`);
    await page.getByTestId("notification-list").waitFor();
    assert.equal(await page.getByTestId("notification-item").count(), 6);
    assert.equal(await page.getByTestId("unread-count").textContent(), "6 unread");
    await page.getByTestId("notification-mark-read").first().click();
    await page.getByText("5 unread").waitFor();
    await page.getByTestId("notification-mark-unread").first().click();
    await page.getByText("6 unread").waitFor();
    await page.getByTestId("mark-all-read").click();
    await page.getByText("No unread notifications").waitFor();
    await page.getByTestId("filter-unread").click();
    await page.getByTestId("notifications-empty").getByText("You're all caught up").waitFor();
    await page.goto(`${BASE}/me/notifications`);
    await page.getByTestId("notification-delete").first().click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="notification-item"]').length === 5);
    await shot(page, "f3-inbox", true);

    // Preferences save on change and survive a reload
    await page.goto(`${BASE}/me/settings`);
    await page.getByTestId("pref-new-wish-email-daily").click();
    await page.getByTestId("preferences-status").getByText("Saved").waitFor();
    await page.getByTestId("pref-new-wish-in-app").click();
    await page.getByTestId("preferences-status").getByText("Saved").waitFor();
    await page.reload();
    assert.equal(await page.getByTestId("pref-new-wish-email-daily").getAttribute("aria-checked"), "true");
    assert.equal(await page.getByTestId("pref-new-wish-in-app").getAttribute("aria-checked"), "false");
    await shot(page, "f4-settings", true);
    await page.getByTestId("pref-new-wish-in-app").click(); // back on for the rest of the run
    await page.getByTestId("preferences-status").getByText("Saved").waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("owner: Top Fans visibility and accepting wishes, as visitors see them", async () => {
    const { context, page, errors } = await person();
    await signIn(page, owner.email, `/t/${slug}/settings`);
    await page.getByTestId("leaderboard-owner").click();
    await page.getByTestId("settings-status").getByText("Top Fans settings saved.").waitFor();
    await page.getByTestId("leaderboard-anonymous").click();
    await page.getByTestId("settings-status").getByText("Top Fans settings saved.").waitFor();
    await page.getByTestId("accepting-wishes").click();
    await page.getByTestId("settings-status").getByText("Your tree is closed to new wishes.").waitFor();
    await shot(page, "f5-tree-settings", true);

    await page.goto(`${BASE}${treeUrl}`);
    await page.getByTestId("fans-visibility-note").getByText("Only you can see your Top Fans.").waitFor();
    assert.equal(await page.getByTestId("fan-anonymous").count(), 0, "anonymous row turned off");

    const visitor = await person();
    await visitor.page.goto(`${BASE}${treeUrl}`);
    await visitor.page.getByTestId("owner-name").waitFor();
    assert.equal(await visitor.page.getByRole("heading", { name: "Top Fans" }).count(), 0, "hidden from visitors");
    assert.equal(await visitor.page.getByTestId("leave-wish").innerText(), "Wishes closed");

    await page.goto(`${BASE}/t/${slug}/settings`);
    await page.getByTestId("leaderboard-public").click();
    await page.getByTestId("settings-status").getByText("Top Fans settings saved.").waitFor();
    await page.getByTestId("accepting-wishes").click();
    await page.getByTestId("settings-status").getByText("Your tree is taking wishes again.").waitFor();
    await visitor.page.reload();
    await visitor.page.getByTestId("top-fans").waitFor();
    assert.equal(await visitor.page.getByTestId("leave-wish").innerText(), "Leave a Wish");
    assert.deepEqual([...errors, ...visitor.errors], []);
    await visitor.context.close();
    await context.close();
  });

  test("a visitor reports a wish; a moderator removes it; roles hold", async () => {
    // Visitor (no account) opens a public, opened wish and reports it
    const v = await person();
    await v.page.goto(`${BASE}${treeUrl}`);
    await v.page.getByRole("button", { name: "Wish from Ivy" }).first().click();
    await v.page.getByTestId("wish-message").waitFor();
    const reported = await v.page.getByTestId("wish-message").textContent();
    await v.page.getByTestId("report-wish").click();
    await v.page.getByLabel("Bullying or harassment").check();
    await v.page.getByTestId("report-details").fill("Not kind");
    await shot(v.page, "f6-report");
    await v.page.getByTestId("report-submit").click();
    await v.page.getByTestId("report-sent").waitFor();
    assert.deepEqual(v.errors, []);

    // Role boundaries
    const anon = await person();
    await anon.page.goto(`${BASE}/admin`);
    await anon.page.waitForURL(/\/sign-in\?next=%2Fadmin/);
    const api = await anon.page.request.get(`${BASE}/api/admin/overview`);
    assert.equal(api.status(), 401);
    assert.equal((await anon.page.request.get(`${BASE}/api/jobs/notifications`)).status(), 401, "jobs need the secret");
    await anon.context.close();

    const user = await person();
    await signIn(user.page, leo.email, "/me");
    assert.equal(await user.page.getByTestId("admin-link").count(), 0);
    await user.page.goto(`${BASE}/admin`);
    await user.page.getByText("This page could not be found.").waitFor(); // regular users don't see the admin area
    assert.equal(await user.page.getByTestId("admin").count(), 0);
    assert.equal((await user.page.request.get(`${BASE}/api/admin/overview`)).status(), 403);
    await user.context.close();

    // Moderator: reports, but not users
    const mod = await account("Max", "moderator");
    const m = await person({ width: 1360, height: 1000 });
    await signIn(m.page, mod.email, "/admin");
    assert.equal(await m.page.getByTestId("admin").getAttribute("data-role"), "moderator");
    assert.ok(Number((await m.page.getByTestId("stat-users-value").innerText()).replace(/,/g, "")) >= 4);
    assert.equal(await m.page.getByTestId("admin-nav-users").count(), 0);
    await shot(m.page, "f7-admin-overview", true);
    await m.page.goto(`${BASE}/admin/users`);
    await m.page.getByText("This page could not be found.").waitFor(); // moderators don't manage users
    assert.equal(await m.page.getByTestId("users-table").count(), 0);

    await m.page.goto(`${BASE}/admin/reports`);
    const row = m.page.getByTestId("report-row").filter({ hasText: reported });
    await row.waitFor();
    assert.match(await row.innerText(), /Bullying or harassment[\s\S]*Not kind/);
    await shot(m.page, "f8-admin-reports", true);
    await row.getByTestId("report-remove").click();
    await row.getByTestId("report-remove-reason").fill("harassment");
    await row.getByTestId("report-remove-confirm").click();
    await m.page.getByTestId("report-row").filter({ hasText: reported }).waitFor({ state: "detached" });
    assert.deepEqual(m.errors, []);
    await m.context.close();

    const [{ status }] = await rest(`/rest/v1/wishes?select=status&id=eq.${(await rest(`/rest/v1/wish_contents?select=wish_id&message=eq.${encodeURIComponent(reported)}`))[0].wish_id}`);
    assert.equal(status, "removed");

    // The visitor's guest session hears how it ended
    const inbox = await v.page.request.get(`${BASE}/api/notifications`);
    assert.deepEqual(await inbox.json(), { signedIn: false, unread: 0, latest: [] }, "guests have no inbox (the reporter's notification waits for an account)");
    await v.context.close();
  });

  test("admin: users and trees, suspension and the owner's notice", async () => {
    const boss = await account("Ada", "admin");
    const { context, page, errors } = await person({ width: 1360, height: 1000 });
    await signIn(page, boss.email, "/admin/trees");
    await page.getByTestId("admin-search").fill(slug);
    await page.getByTestId("admin-search").press("Enter");
    const row = page.getByTestId("tree-row").filter({ hasText: slug });
    await row.waitFor();
    await row.getByTestId("tree-suspend").click();
    await row.getByTestId("tree-suspend-reason").fill("Under review");
    await row.getByTestId("tree-suspend-confirm").click();
    await row.getByText("Suspended").first().waitFor();
    await shot(page, "f9-admin-trees", true);

    const visitor = await person();
    await visitor.page.goto(`${BASE}${treeUrl}`);
    await visitor.page.getByTestId("tree-not-found").waitFor(); // a suspended tree is gone for visitors
    await visitor.context.close();

    const o = await person();
    await signIn(o.page, owner.email, treeUrl);
    await o.page.getByTestId("tree-suspended").waitFor();
    await o.page.goto(`${BASE}/me/notifications`);
    assert.match(await o.page.getByTestId("notification-item").first().innerText(), /Your tree was closed[\s\S]*Reason: Under review/);
    await o.context.close();

    await row.getByTestId("tree-restore").click();
    await row.getByTestId("tree-suspend").waitFor();
    // Restoring keeps it closed to wishes until someone reopens it
    assert.equal(await row.getByTestId("tree-accepting").innerText(), "Reopen");
    await row.getByTestId("tree-accepting").click();
    await row.getByText("Open", { exact: true }).waitFor();

    await page.goto(`${BASE}/admin/users?q=${encodeURIComponent(leo.email)}`);
    const u = page.getByTestId("user-row").filter({ hasText: leo.email });
    await u.getByTestId("user-suspend").click();
    await u.getByTestId("user-suspend-reason").fill("spam");
    await u.getByTestId("user-suspend-confirm").click();
    await u.getByTestId("user-unsuspend").waitFor();
    await shot(page, "f10-admin-users", true);
    await assert.rejects(wish(leo, slug, "Leo, suspended", { name: "Leo" }), /ACCOUNT_SUSPENDED/);
    await u.getByTestId("user-unsuspend").click();
    await u.getByTestId("user-suspend").waitFor();

    await page.goto(`${BASE}/admin/audit`);
    const audit = await page.getByTestId("audit-table").innerText();
    for (const line of ["closed a tree · reason: Under review", "restored a tree", "suspended an account · reason: spam", "lifted an account suspension"]) {
      assert.ok(audit.includes(line), `audit log has "${line}"`);
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
});
