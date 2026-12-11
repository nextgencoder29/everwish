/**
 * The whole product as one story, through the real UI, one step building on the last:
 *
 *   1  registration (email confirmation through the local mail catcher)
 *   2  logout and login
 *   3  tree creation (the wizard)
 *   4  tree customization (the editor)
 *   5  publishing
 *   6  public access, signed out, on a phone
 *   7  sharing the link (copy link, old links redirect to the canonical one)
 *   8  a guest's signed wish
 *   9  an anonymous wish
 *  10  wish management by the owner
 *  11  music playback
 *  12  Top Fans
 *  13  notifications
 *  14  admin moderation
 *
 * Only two things are set up behind the UI: the first admin account (made with
 * SQL in production too, see README) and moving the wishes' date back a year,
 * which stands in for waiting until Christmas Day. /audio/** is answered with a
 * short generated tone, so the music steps don't depend on track lengths.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { SECRET } from "../support/local-env.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SUPABASE = "http://127.0.0.1:54321";
const MAILPIT = "http://127.0.0.1:54324";
const PASSWORD = "snowfall2026";
const SHOTS = process.env.E2E_SCREENSHOTS;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 950 };

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rest(path, { method = "GET", body } = {}) {
  const res = await fetch(`${SUPABASE}${path}`, {
    method,
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function latestLink(to, subject) {
  for (let i = 0; i < 60; i++) {
    const { messages = [] } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json();
    const m = messages.find((x) => x.Subject.includes(subject));
    if (m) {
      const { HTML } = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
      return /href="([^"]+)"/.exec(HTML)[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no "${subject}" email for ${to}`);
}

/** A mono 16-bit WAV sine tone, served in place of the music files. */
function tone(seconds, freq = 440) {
  const rate = 8000, n = Math.round(rate * seconds), buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 3000), 44 + i * 2);
  return buf;
}

let browser;
const contexts = [];
before(async () => {
  // The strict autoplay policy real visitors have: no sound before a tap.
  browser = await chromium.launch({ args: ["--autoplay-policy=user-gesture-required"] });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  // Every browser here shares one address: start with a clean per-address wish budget.
  await rest("/rest/v1/wish_rate_events?id=gt.0", { method: "DELETE" });
});
after(async () => {
  for (const c of contexts) await c.close().catch(() => {});
  await browser?.close();
});

/** A fresh browser (its own cookies), collecting JavaScript errors. */
async function person(viewport = DESKTOP, options = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, ...options });
  contexts.push(context);
  context.setDefaultTimeout(15_000);
  await context.route("**/audio/**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: tone(20) }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/j-${name}.png`, fullPage: true });
const path = (page) => new URL(page.url()).pathname;
const noSidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function signInViaUi(page, email, next) {
  await page.goto(`${BASE}/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

// wizard
const atStep = (page, label) => page.locator('[data-testid="current-step-label"]', { hasText: new RegExp(`^${label}$`) }).waitFor();
const wizardNext = (page) => page.getByRole("button", { name: /^(Next|Looks good)$/ }).click();
// wish composer
const wishStep = (page, id) => page.getByTestId(`wish-step-${id}`).waitFor();
const wishNext = (page) => page.getByRole("button", { name: /^(Next|Preview)$/ }).click();
const counter = async (page) => Number(await page.getByTestId("wish-counter").filter({ visible: true }).locator(".sr-only").innerText());

async function writeWish(page, { name, message, ornament }) {
  await wishStep(page, "from");
  if (name) await page.getByLabel("Your name").fill(name);
  else await page.getByTestId("anonymous-toggle").click();
  await wishNext(page);
  await wishStep(page, "message");
  await page.getByLabel(/^Your wish for/).fill(message);
  await page.getByTestId("wish-public").check();
  await wishNext(page);
  await wishStep(page, "card");
  await page.getByRole("radio", { name: ornament, exact: true }).check({ force: true });
  await wishNext(page);
  await wishStep(page, "preview");
  await page.waitForTimeout(2_100); // the server refuses wishes sent within 2 s of opening the form
  await page.getByTestId("send-wish").click();
  await page.getByTestId("wish-success").waitFor();
}

describe("Everwish, start to finish", () => {
  const email = `journey-${uid()}@everwish.test`;
  const username = `nova_${uid()}`.slice(0, 20);
  let owner; // { context, page, errors }
  let treeUrl, slug, treeId;

  test("1 · registration: sign up, confirm by email, land on the account page", async () => {
    owner = await person();
    const { page } = owner;
    await page.goto(`${BASE}/sign-up`);
    await page.getByLabel("Your name").fill("Nova Frost");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/sign-up/check-email**");
    assert.equal(await page.getByTestId("check-email-address").textContent(), email);

    await page.goto(await latestLink(email, "Confirm your Everwish account"));
    await page.waitForURL("**/me");
    assert.equal(await page.getByTestId("me-heading").textContent(), "Hi, Nova Frost");
  });

  test("2 · logout and login", async () => {
    const { page } = owner;
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${BASE}/`);
    // The home page's big tree card is itself the way in to making a tree
    assert.equal(await page.getByText("Every wish makes this tree more magical ✨").count(), 1);
    await page.getByTestId("hero-create").click();
    await page.waitForURL(/\/sign-in/);
    assert.equal(path(page), "/sign-in", "signed out: owner pages ask to sign in");
    assert.equal(new URL(page.url()).searchParams.get("next"), "/create");

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("alert").first().waitFor();
    assert.equal(path(page), "/sign-in");

    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(`${BASE}/create`); // back where they were going
  });

  test("3 + 5 · tree creation with the wizard, then publishing", async () => {
    const { page } = owner;
    await atStep(page, "Your details");
    await page.getByLabel("Your name").fill("Nova Frost");
    await page.getByLabel("Name on your tree").fill("Nova");
    await wizardNext(page);

    await atStep(page, "Username");
    await page.getByLabel("Username", { exact: true }).fill(username);
    await page.getByTestId("username-status").getByText(`@${username} is available`).waitFor();
    await wizardNext(page);

    await atStep(page, "Tree design");
    assert.equal(await page.getByRole("button", { name: "Themed styles" }).count(), 0, "no empty collection tabs");
    await page.getByRole("radio", { name: "Golden Luxe" }).check({ force: true });
    await wizardNext(page);

    await atStep(page, "Customize");
    await page.getByLabel("Tree title").fill("Nova's Wish Tree");
    await page.getByRole("radiogroup", { name: "Background music" }).getByRole("radio", { name: "Winter Night" }).check({ force: true });
    await wizardNext(page);

    await atStep(page, "Decorate");
    const ornaments = page.getByRole("group", { name: "Decorations" }).getByRole("checkbox");
    for (const i of [0, 1, 2]) await ornaments.nth(i).check({ force: true });
    await wizardNext(page);

    await atStep(page, "Preview");
    assert.equal(await page.getByTestId("summary-Username").textContent(), `@${username}`);
    assert.equal(await page.getByTestId("summary-Music").textContent(), "Winter Night");
    await wizardNext(page);

    await atStep(page, "Publish");
    await page.getByRole("button", { name: "Publish My Tree" }).click();
    await page.getByTestId("published-heading").waitFor();
    treeUrl = await page.getByTestId("tree-url").inputValue();
    assert.match(treeUrl, new RegExp(`^${BASE}/tree/${username}/[A-Za-z0-9]{8}$`));
    slug = treeUrl.split("/").pop();
    [{ id: treeId }] = await rest(`/rest/v1/trees?slug=eq.${slug}&select=id`);
    await shot(page, "05-published");
  });

  test("4 · tree customization in the editor, seen live on the public page", async () => {
    const { page } = owner;
    await page.goto(treeUrl);
    await page.getByRole("link", { name: "Customize" }).click();
    await page.waitForURL(`${BASE}/t/${slug}/edit`);
    const status = page.getByTestId("editor-status");
    await status.getByText("All changes saved").waitFor();
    const editable = page.getByTestId("editable-ornament");
    const before = await editable.count();
    await page.getByRole("button", { name: /^Add / }).first().click();
    assert.equal(await editable.count(), before + 1);

    await page.getByRole("tab", { name: "Background" }).click();
    const other = page.locator('input[name="backgroundId"]:not(:checked)').first();
    const backgroundId = await other.getAttribute("value");
    await other.check({ force: true });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await status.getByText("All changes saved").waitFor();

    const [custom] = await rest(`/rest/v1/tree_customizations?tree_id=eq.${treeId}&select=background_id`);
    assert.equal(custom.background_id, backgroundId, "saved to the database");
    await page.goto(treeUrl);
    const scene = page.locator('[data-testid="tree-scene"]:visible').first();
    assert.equal(await scene.getAttribute("data-background"), backgroundId, "visitors see the new background");
    assert.equal(await page.locator('[data-testid="scene-ornament"]:visible').count(), before + 1);
  });

  test("6 + 7 · a signed-out visitor on a phone opens the shared link; old links redirect", async () => {
    const v = await person(PHONE, { permissions: ["clipboard-read", "clipboard-write"], isMobile: true, hasTouch: true });
    await v.page.goto(`${BASE}/t/${slug}`); // an older-style link
    await v.page.waitForURL(treeUrl);
    await v.page.getByText("Nova's Wish Tree").first().waitFor();
    assert.equal(await counter(v.page), 0);
    assert.ok(await noSidewaysScroll(v.page), "no sideways scrolling on a phone");
    assert.equal(await v.page.getByRole("link", { name: "Customize" }).count(), 0, "visitors can't edit");

    await v.page.getByRole("button", { name: "Copy link" }).first().click();
    assert.equal(await v.page.evaluate(() => navigator.clipboard.readText()), treeUrl);
    await shot(v.page, "06-public-phone");
    assert.deepEqual(v.errors, []);
  });

  test("8 · a guest (no account) leaves a signed wish", async () => {
    const g = await person(PHONE, { isMobile: true, hasTouch: true });
    await g.page.goto(treeUrl);
    await g.page.getByTestId("leave-wish").filter({ visible: true }).first().click();
    await g.page.waitForURL(`${treeUrl}/wish`);
    await writeWish(g.page, { name: "Leo", message: "Merry Christmas, Nova! Lots of snow days.", ornament: "Gold Bauble" });
    assert.match(await g.page.getByTestId("wish-success-detail").innerText(), /Wish #1\./);

    const mia = await person();
    await mia.page.goto(`${treeUrl}/wish`);
    await writeWish(mia.page, { name: "Mia", message: "Warm cocoa and good books all winter.", ornament: "Gold Bauble" });
    assert.match(await mia.page.getByTestId("wish-success-detail").innerText(), /Wish #2\./);
    assert.deepEqual([...g.errors, ...mia.errors], []);
  });

  test("9 · an anonymous wish keeps no name", async () => {
    const a = await person();
    await a.page.goto(`${treeUrl}/wish`);
    await writeWish(a.page, { message: "Someone out here is cheering for you.", ornament: "Red Bauble" });
    assert.match(await a.page.getByTestId("wish-success-detail").innerText(), /Wish #3, sent anonymously/);
    const stored = await rest(`/rest/v1/wish_contents?select=wishes!inner(identity_mode,display_name)&wishes.tree_id=eq.${treeId}&message=eq.${encodeURIComponent("Someone out here is cheering for you.")}`);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].wishes.display_name, null, "no name stored");
    assert.deepEqual(a.errors, []);
  });

  test("13 · notifications: the owner's bell and inbox", async () => {
    const { page } = owner;
    await page.goto(treeUrl);
    const badge = page.getByTestId("notification-badge");
    await badge.waitFor();
    assert.ok(Number(await badge.textContent()) >= 3, "one alert per wish");
    await page.getByTestId("notification-bell").click();
    const panel = page.getByTestId("notification-panel");
    await panel.waitFor();
    assert.match(await panel.innerText(), /A new wish arrived/);
    assert.doesNotMatch(await panel.innerText(), /Leo|Mia|cocoa/, "alerts reveal neither sender nor message");
    await page.getByTestId("bell-see-all").click();
    await page.waitForURL(`${BASE}/me/notifications`);
    await page.getByTestId("mark-all-read").click();
    await page.getByText("No unread notifications").waitFor();
  });

  test("10 · wish management: sealed until Christmas, then read, pin and hide", async () => {
    const { page } = owner;
    await page.goto(`${BASE}/t/${slug}/wishes`);
    const rows = page.getByTestId("owner-wish-row");
    await rows.first().waitFor();
    assert.equal(await rows.count(), 3);
    assert.deepEqual(await page.getByTestId("owner-wish-sender").allInnerTexts(), ["A sealed wish", "A sealed wish", "A sealed wish"]);

    // Christmas Day comes (the wishes are dated last year)
    await rest(`/rest/v1/wishes?tree_id=eq.${treeId}`, { method: "PATCH", body: { created_at: new Date(Date.UTC(new Date().getUTCFullYear() - 1, 10, 1)).toISOString() } });
    await page.reload();
    assert.deepEqual((await page.getByTestId("owner-wish-sender").allInnerTexts()).sort(), ["Anonymous", "Leo", "Mia"]);
    await page.getByRole("button", { name: "Read wish from Mia" }).click();
    await page.getByRole("dialog", { name: "Wish from Mia" }).getByText(/Warm cocoa/).waitFor();
    await page.keyboard.press("Escape");

    await rows.filter({ hasText: "Mia" }).getByRole("button", { name: "Pin wish from Mia" }).click();
    await rows.filter({ hasText: "Mia" }).getByText("Pinned").waitFor();
    await page.getByRole("button", { name: "Hide wish from Anonymous" }).click();
    await rows.filter({ hasText: "Anonymous" }).getByText("Hidden", { exact: true }).waitFor();

    const v = await person();
    await v.page.goto(treeUrl);
    await v.page.getByTestId("wish-grid").filter({ visible: true }).first().waitFor();
    assert.equal(await counter(v.page), 2, "hidden wish is off the tree");
    assert.equal(await v.page.getByTestId("wish-tile").first().getAttribute("data-pinned"), "true", "pinned wish comes first");

    await page.getByRole("button", { name: "Show wish from Anonymous" }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="filter-hidden"]')?.textContent?.includes("0"));
    await v.page.reload();
    assert.equal(await counter(v.page), 3);
    await shot(page, "10-manage");
  });

  test("11 · music: waits for a tap, then plays the tree's song", async () => {
    const v = await person();
    const audio = v.page.waitForRequest("**/audio/**");
    await v.page.goto(treeUrl);
    await audio;
    await v.page.waitForTimeout(1200);
    const player = v.page.locator('[data-testid="music-player"]').filter({ visible: true });
    assert.equal(await player.getByTestId("music-title").textContent(), "Winter Night");
    assert.equal(await player.getAttribute("data-status"), "blocked", "no sound before a tap");
    await player.getByTestId("music-toggle").click();
    await v.page.locator('[data-testid="music-player"][data-status="playing"]').filter({ visible: true }).waitFor();
    await v.page.waitForTimeout(1500);
    const [m, s] = (await player.getByTestId("music-time").textContent()).split(":").map(Number);
    assert.ok(m * 60 + s >= 1, "time moves while playing");
    await player.getByRole("button", { name: "Pause Winter Night" }).click();
    await v.page.locator('[data-testid="music-player"][data-status="paused"]').filter({ visible: true }).waitFor();
    assert.deepEqual(v.errors, []);
  });

  test("12 · Top Fans: everyone who wished, anonymous wishes in one row", async () => {
    const v = await person();
    await v.page.goto(treeUrl);
    const rows = v.page.getByTestId("fan-row").filter({ visible: true });
    await rows.first().waitFor();
    const names = (await v.page.getByTestId("fan-name").filter({ visible: true }).allInnerTexts()).map((n) => n.replace(/\d+ fans?$/, "").trim());
    assert.deepEqual(names.sort(), ["Anonymous", "Leo", "Mia"]);
    assert.ok((await v.page.getByTestId("fan-count").filter({ visible: true }).allInnerTexts()).every((c) => /1/.test(c)));
    assert.equal(await v.page.getByTestId("fan-anonymous").filter({ visible: true }).count(), 1);
  });

  test("14 · admin moderation: a visitor reports a wish, an admin removes it", async () => {
    // Report Leo's (opened, public) wish as a signed-out visitor
    const v = await person();
    await v.page.goto(treeUrl);
    await v.page.getByRole("button", { name: "Wish from Leo" }).first().click();
    await v.page.getByTestId("wish-message").waitFor();
    await v.page.getByTestId("report-wish").click();
    await v.page.getByLabel("Bullying or harassment").check();
    await v.page.getByTestId("report-details").fill("Testing the report flow");
    await v.page.getByTestId("report-submit").click();
    await v.page.getByTestId("report-sent").waitFor();
    assert.deepEqual(v.errors, []);

    // The owner is not staff: no admin area
    await owner.page.goto(`${BASE}/admin`);
    await owner.page.getByText("This page could not be found.").waitFor();

    // The first admin is made with SQL (README: "Make yourself an admin")
    const adminEmail = `journey-admin-${uid()}@everwish.test`;
    const user = await rest("/auth/v1/admin/users", { method: "POST", body: { email: adminEmail, password: PASSWORD, email_confirm: true, user_metadata: { display_name: "Ada" } } });
    await rest(`/rest/v1/profiles?id=eq.${user.id}`, { method: "PATCH", body: { role: "admin" } });

    const a = await person({ width: 1360, height: 1000 });
    await signInViaUi(a.page, adminEmail, "/admin");
    await a.page.waitForURL(`${BASE}/admin`);
    assert.equal(await a.page.getByTestId("admin").getAttribute("data-role"), "admin");
    await a.page.goto(`${BASE}/admin/reports`);
    const row = a.page.getByTestId("report-row").filter({ hasText: "Lots of snow days" });
    await row.waitFor();
    assert.match(await row.innerText(), /Bullying or harassment[\s\S]*Testing the report flow/);
    await row.getByTestId("report-remove").click();
    await row.getByTestId("report-remove-reason").fill("test removal");
    await row.getByTestId("report-remove-confirm").click();
    await a.page.getByTestId("report-row").filter({ hasText: "Lots of snow days" }).waitFor({ state: "detached" });
    await shot(a.page, "14-admin");

    // Gone from the tree, logged in the audit trail
    const after = await person();
    await after.page.goto(treeUrl);
    await after.page.getByTestId("wish-grid").filter({ visible: true }).first().waitFor();
    assert.equal(await counter(after.page), 2);
    assert.equal(await after.page.getByRole("button", { name: /Wish from Leo/ }).count(), 0);
    await a.page.goto(`${BASE}/admin/audit`);
    await a.page.getByText(/handled a report · remove · note: test removal/).first().waitFor();
    assert.deepEqual([...a.errors, ...after.errors, ...owner.errors], []);
  });
});
