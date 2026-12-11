/**
 * End-to-end Christmas reveal: wishes hang on the tree all year, sealed (names
 * included) until 25 December; on Christmas Day they open together and the
 * owner opens them one by one; afterwards they stay open, and new wishes wait
 * for next Christmas.
 *
 * Moves the database's test clock (public.app_clock, service role only) and
 * always puts it back to 0. The other e2e files run one at a time, so nothing
 * else sees the moved clock.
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

/** Moves the app's clock so that "now" is `iso` (null = back to the real time). */
async function setClock(iso) {
  const seconds = iso ? Math.round((Date.parse(iso) - Date.now()) / 1000) : 0;
  await rest("/rest/v1/app_clock?id=eq.true", { method: "PATCH", body: { offset: `${seconds} seconds` } });
}

async function account(name) {
  const email = `xmas-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  const rpc = async (fn, body) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", key: PUBLISHABLE, token: session.access_token, body });
  return { email, id: session.user.id, rpc };
}

const wish = (fan, slug, message, { mode = "signed", name = null, isPublic = false, decoration = "bauble-gold" } = {}) =>
  rest("/rest/v1/rpc/submit_wish", { method: "POST", body: {
    p_author_id: fan.id, p_slug: slug, p_message: message, p_decoration_id: decoration, p_design_id: "holly",
    p_identity_mode: mode, p_signature: mode === "signed" ? name : null, p_is_public: isPublic,
  } });

let browser;
before(async () => {
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  await setClock(null);
});
after(async () => {
  await setClock(null); // never leave the clock moved
  await browser?.close();
});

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

describe("Christmas reveal", () => {
  const year = new Date().getUTCFullYear();
  let owner, username, slug, treeUrl;

  before(async () => {
    // Early in the year: wishes written now open on 25 December of this year.
    await setClock(`${year}-03-14T12:00:00Z`);
    owner = await account("Noel");
    username = `noel_${uid()}`.slice(0, 20);
    const [tree] = await owner.rpc("publish_tree", {
      p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Noel", p_owner_name: "Noel",
      p_title: "Noel's Christmas Tree", p_template_id: "golden-luxe", p_background_id: "aurora-sky", p_music_track_id: null,
      p_lights_enabled: true, p_starter_decorations: ["star-gold", "bell"],
    });
    slug = tree.slug;
    treeUrl = `/tree/${username}/${slug}`;
    const [leo, priya, sam] = await Promise.all(["Leo", "Priya", "Sam"].map(account));
    await wish(leo, slug, "Leo's spring wish", { name: "Leo", decoration: "heart" });
    await setClock(`${year}-08-02T12:00:00Z`);
    await wish(priya, slug, "Priya's summer wish", { name: "Priya", isPublic: true, decoration: "gift-red" });
    await setClock(`${year}-12-24T21:00:00Z`);
    await wish(sam, slug, "Sam's Christmas Eve wish", { mode: "secret", decoration: "bauble-gold" });
  });

  test("all year: every wish hangs on the tree, sealed; the owner sees the count, no names or messages", async () => {
    await setClock(`${year}-12-24T22:00:00Z`);

    // A visitor sees three hanging ornaments and the countdown
    const v = await person();
    await v.page.goto(`${BASE}${treeUrl}`);
    await v.page.getByTestId("tree-wish").nth(2).waitFor();
    assert.equal(await v.page.getByTestId("tree-wish").count(), 3);
    assert.match(await v.page.getByTestId("reveal-status").innerText(), new RegExp(`sealed until Christmas Day, December 25, ${year} · 1 day to go`, "i"));
    assert.match(await v.page.getByTestId("wish-counter").innerText(), /3\s+wishes/);
    await v.page.waitForTimeout(1200);
    await shot(v.page, "x1-tree-before-christmas");
    await v.context.close();

    // The owner: count yes; names and messages no (not even in the page's HTML)
    const o = await person();
    await signIn(o.page, owner.email, treeUrl);
    await o.page.getByTestId("tree-wish").nth(2).waitFor();
    assert.equal(await o.page.getByTestId("christmas-reveal").count(), 0, "nothing to open yet");
    const html = await o.page.content();
    for (const secret of ["Leo", "Priya", "spring wish", "summer wish", "Christmas Eve wish"]) assert.ok(!html.includes(secret), `${secret} stays sealed`);

    // Clicking an ornament shakes it, then says when it opens
    await o.page.getByTestId("tree-wish").first().click();
    await o.page.locator('[data-testid="wish-opening"][data-readable="false"]').waitFor();
    await shot(o.page, "x2-sealed-shake");
    await o.page.getByTestId("wish-sealed").waitFor();
    assert.match(await o.page.getByTestId("wish-sealed").innerText(), new RegExp(`opens on Christmas Day, December 25, ${year}`, "i"));
    assert.match(await o.page.getByTestId("wish-countdown").innerText(), /1 day to go/);
    assert.equal(await o.page.getByTestId("wish-from").innerText(), "a secret until Christmas Day");
    await shot(o.page, "x3-sealed-card");
    await o.page.keyboard.press("Escape");

    // The manager: counts and when each arrived, nothing else
    await o.page.goto(`${BASE}/t/${slug}/wishes`);
    assert.match(await o.page.getByTestId("owner-wish-total").innerText(), /3 wishes received · 0 opened · 3 sealed/);
    assert.deepEqual(await o.page.getByTestId("owner-wish-sender").allInnerTexts(), ["A sealed wish", "A sealed wish", "A sealed wish"]);
    assert.match(await o.page.getByTestId("owner-reveal-notice").innerText(), /1 day to go/);
    await shot(o.page, "x4-manager-before", true);
    await o.context.close();
  });

  test("Christmas Day: every wish opens at once, and the owner opens them one by one", async () => {
    await setClock(`${year}-12-25T09:00:00Z`);
    const { context, page, errors } = await person();
    await signIn(page, owner.email, treeUrl);

    assert.equal(await page.getByTestId("reveal-status").getAttribute("data-state"), "christmas");
    const banner = page.getByTestId("christmas-reveal");
    await banner.waitFor();
    assert.match(await banner.innerText(), /Merry Christmas!/);
    assert.match(await page.getByTestId("christmas-ready-count").innerText(), /3 wishes are ready to open/);
    assert.equal(await page.locator('[data-testid="tree-wish"][data-ready="true"]').count(), 3, "every ornament glows");
    assert.deepEqual(await page.getByTestId("wish-tile").allInnerTexts(), ["Ready to open", "Ready to open", "Ready to open"], "names wait until opened");
    await page.waitForTimeout(1200);
    await shot(page, "x5-christmas-morning");

    // Open the first: the ornament bursts, then the card unfolds
    await page.getByTestId("open-next-wish").click();
    await page.locator('[data-testid="wish-opening"][data-phase="ornament"][data-readable="true"]').waitFor();
    await page.waitForTimeout(650);
    await shot(page, "x6-ornament-burst");
    await page.locator('[data-testid="wish-opening"][data-phase="card"]').waitFor();
    await page.waitForTimeout(700);
    await shot(page, "x7-card-unfolded");
    const first = await page.getByTestId("wish-message").innerText();
    assert.ok(["Leo's spring wish", "Priya's summer wish", "Sam's Christmas Eve wish"].includes(first));
    await page.keyboard.press("Escape");
    assert.match(await page.getByTestId("christmas-ready-count").innerText(), /2 wishes are ready to open/);

    // Open the rest from the ornaments on the tree; names come with them
    const opened = new Map();
    while (await page.locator('[data-testid="tree-wish"][data-ready="true"]').count()) {
      await page.locator('[data-testid="tree-wish"][data-ready="true"]').first().click();
      await page.getByTestId("wish-message").waitFor();
      opened.set(await page.getByTestId("wish-message").innerText(), await page.getByTestId("wish-from").innerText());
      await page.keyboard.press("Escape");
      await page.getByTestId("wish-dialog").waitFor({ state: "hidden" });
    }
    assert.equal(opened.size, 2);
    const all = { "Leo's spring wish": "Leo", "Priya's summer wish": "Priya", "Sam's Christmas Eve wish": "Secret admirer" };
    for (const [message, from] of opened) assert.equal(from, all[message]);
    assert.equal(await page.getByTestId("christmas-reveal").count(), 0, "all opened");

    // The manager now shows who sent what
    await page.goto(`${BASE}/t/${slug}/wishes`);
    assert.match(await page.getByTestId("owner-wish-total").innerText(), /3 wishes received · 3 opened · 0 sealed/);
    assert.deepEqual((await page.getByTestId("owner-wish-sender").allInnerTexts()).sort(), ["Anonymous", "Leo", "Priya"]);
    await shot(page, "x8-manager-christmas", true);
    assert.deepEqual(errors, []);
    await context.close();

    // Visitors can read the public one now, not the private ones
    const v = await person();
    await v.page.goto(`${BASE}${treeUrl}`);
    await v.page.getByRole("button", { name: "Wish from Priya", exact: true }).click();
    assert.equal(await v.page.getByTestId("wish-message").innerText(), "Priya's summer wish");
    await v.context.close();
  });

  test("after Christmas: opened wishes stay open; new wishes wait for next Christmas", async () => {
    await setClock(`${year + 1}-01-10T12:00:00Z`);
    const late = await account("Ana");
    await wish(late, slug, "Ana's January wish", { name: "Ana", decoration: "heart" });

    const { context, page } = await person();
    await signIn(page, owner.email, `/t/${slug}/wishes`);
    assert.match(await page.getByTestId("owner-wish-total").innerText(), /4 wishes received · 3 opened · 1 sealed/);
    const sealedRow = page.locator('[data-testid="owner-wish-row"][data-unlocked="false"]');
    assert.match(await sealedRow.innerText(), new RegExp(`Opens on Christmas Day, December 25, ${year + 1}`));
    assert.ok(!(await page.content()).includes("Ana's January wish"));
    await page.getByTestId("filter-opened").click();
    await page.waitForURL(/filter=opened/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 3);
    await page.getByTestId("filter-sealed").click();
    await page.waitForURL(/filter=sealed/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 1);

    await page.goto(`${BASE}${treeUrl}`);
    assert.equal(await page.getByTestId("tree-wish").count(), 4);
    assert.match(await page.getByTestId("reveal-status").innerText(), new RegExp(`sealed until Christmas Day, December 25, ${year + 1}`, "i"));
    assert.equal(await page.locator('[data-testid="tree-wish"][data-unlocked="true"]').count(), 3, "last year's wishes stay open");
    await context.close();

    // Next Christmas, Ana's opens too
    await setClock(`${year + 1}-12-25T00:00:01Z`);
    const next = await person();
    await signIn(next.page, owner.email, `/t/${slug}/wishes`);
    assert.match(await next.page.getByTestId("owner-wish-total").innerText(), /4 wishes received · 4 opened · 0 sealed/);
    await next.context.close();
  });

  test("a phone shows the tree, the Christmas banner and the opening animation without sideways scrolling", async () => {
    await setClock(`${year}-12-25T15:00:00Z`);
    const { context, page } = await person({ width: 390, height: 844 });
    await signIn(page, owner.email, treeUrl);
    await page.getByTestId("tree-wish").nth(2).waitFor();
    await page.waitForTimeout(1200);
    await shot(page, "x9-phone-christmas");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal overflow");
    await page.getByTestId("tree-wish").first().click();
    await page.getByTestId("wish-message").waitFor();
    await page.waitForTimeout(700);
    await shot(page, "x10-phone-open");
    await context.close();
  });
});
