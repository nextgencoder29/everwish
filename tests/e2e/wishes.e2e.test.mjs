/**
 * End-to-end wish system, in a real browser against the production build:
 * visitors (signed out) write wishes step by step (signed and anonymous), see the
 * celebration and their wish on the tree; the owner then manages them (sender
 * names, anonymous, timestamps, search, filter, sort, pages, pin, hide, show,
 * delete), and every change shows on the public tree and its counter.
 * Plus the guards: own tree, closed tree, honeypot, duplicates, strangers.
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

async function account(name) {
  const email = `wishes-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  const rpc = async (fn, body) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", key: PUBLISHABLE, token: session.access_token, body });
  return { email, id: session.user.id, rpc };
}

async function publish(owner, username) {
  const [tree] = await owner.rpc("publish_tree", {
    p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Ivy", p_owner_name: "Ivy",
    p_title: "Ivy's Wish Tree", p_template_id: "snowy-pine", p_background_id: "snowy-cabin-night", p_music_track_id: null,
    p_lights_enabled: true, p_starter_decorations: ["bauble-red", "star-gold"],
  });
  return tree.slug;
}

const patchTree = (slug, body) => rest(`/rest/v1/trees?slug=eq.${slug}`, { method: "PATCH", body });
// Opens a tree's wishes without moving the clock: written last year, so their 25 December has passed.
async function openWishes(slug) {
  const [tree] = await rest(`/rest/v1/trees?slug=eq.${slug}&select=id`);
  const lastYear = new Date(Date.UTC(new Date().getUTCFullYear() - 1, 10, 1)).toISOString();
  await rest(`/rest/v1/wishes?tree_id=eq.${tree.id}`, { method: "PATCH", body: { created_at: lastYear } });
}

let browser;
before(async () => {
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  // Every browser here shares one address: start each run with a clean per-address budget.
  await rest("/rest/v1/wish_rate_events?id=gt.0", { method: "DELETE" });
});
after(async () => browser?.close());

async function person(viewport = { width: 1280, height: 950 }) {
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
}

/** The counter's exact number (its visible digits animate). */
const counter = async (page) => Number(await page.getByTestId("wish-counter").filter({ visible: true }).locator(".sr-only").innerText());
const step = (page, id) => page.getByTestId(`wish-step-${id}`).waitFor();
const next = (page) => page.getByRole("button", { name: /^(Next|Preview)$/ }).click();
/** People need a moment to write; the server refuses forms sent within 2 s of opening. */
const humanPause = (page) => page.waitForTimeout(2_100);

async function writeWish(page, { name, anonymous = false, message, card = "Ribbon Bow", ornament = "Gold Bauble", isPublic = false }) {
  await step(page, "from");
  if (anonymous) await page.getByTestId("anonymous-toggle").click();
  else await page.getByLabel("Your name").fill(name);
  await next(page);
  await step(page, "message");
  await page.getByLabel(/^Your wish for/).fill(message);
  if (isPublic) await page.getByTestId("wish-public").check();
  await next(page);
  await step(page, "card");
  await page.getByRole("radio", { name: card, exact: true }).check({ force: true });
  await page.getByRole("radio", { name: ornament, exact: true }).check({ force: true });
  await next(page);
  await step(page, "preview");
}

describe("wish system: visitor to owner", () => {
  let owner, username, slug, treeUrl;
  before(async () => {
    owner = await account("Ivy");
    username = `ivy_${uid()}`.slice(0, 20);
    slug = await publish(owner, username);
    treeUrl = `${BASE}/tree/${username}/${slug}`;
  });

  test("a signed-out visitor writes a signed wish step by step and sees it on the tree", async () => {
    const { context, page, errors } = await person();
    await page.goto(`${BASE}/tree/${username}`);
    assert.equal(await counter(page), 0);
    await page.getByTestId("leave-wish").click();
    await page.waitForURL(`${treeUrl}/wish`);
    const opened = Date.now();

    // 1 · From: a name is required unless anonymous
    await step(page, "from");
    await next(page);
    await page.getByText("Please enter your name, or send it anonymously.").waitFor();
    await page.getByLabel("Your name").fill("Leo");
    await shot(page, "w1-from");
    await next(page);

    // 2 · Message: required, and spam is caught before sending
    await step(page, "message");
    await next(page);
    await page.getByText("Please write your wish.").waitFor();
    await page.getByLabel(/^Your wish for/).fill("visit https://a.example https://b.example https://c.example");
    await next(page);
    await page.getByText("Please keep it to 2 links or fewer.").waitFor();
    // Up to 2000 characters: a full-length wish fits, the box stops there, the counter shows it.
    const box = page.getByLabel(/^Your wish for/);
    await box.fill("");
    await page.getByText("0/2000").waitFor();
    await box.fill("Merry Christmas! ".repeat(120)); // 2040 characters
    assert.equal((await box.inputValue()).length, 2000);
    await page.getByText("2000/2000").waitFor();
    await page.getByLabel(/^Your wish for/).fill("Merry Christmas, Ivy!\nMay your year sparkle.");
    await page.getByTestId("wish-public").check();
    await next(page);

    // 3 · Card + ornament: an ornament is required
    await step(page, "card");
    await next(page);
    await page.getByText("Please choose an ornament.").waitFor();
    await page.getByRole("radio", { name: "North Pole", exact: true }).check({ force: true });
    await page.getByRole("radio", { name: "Gold Bauble", exact: true }).check({ force: true });
    await shot(page, "w2-card", true);
    await next(page);

    // 4 · Preview: exactly what Ivy will get
    await step(page, "preview");
    assert.equal(await page.getByTestId("preview-message").innerText(), "Merry Christmas, Ivy!\nMay your year sparkle.");
    assert.equal(await page.getByTestId("preview-from").innerText(), "Leo");
    await page.getByText("Everyone, once it opens").waitFor();
    await page.getByText(/Sealed until Christmas Day, December 25, \d{4}/).first().waitFor();
    await shot(page, "w3-preview", true);

    // 5 · Send → celebration with the tree's updated counter
    await page.waitForTimeout(Math.max(0, 2_100 - (Date.now() - opened)));
    await page.getByTestId("send-wish").click();
    await page.getByTestId("wish-success").waitFor();
    assert.match(await page.getByTestId("wish-success-detail").innerText(), /Wish #1\..*sealed until/);
    await page.waitForTimeout(1_600); // let the ornament settle
    assert.equal(await counter(page), 1);
    await shot(page, "w4-success");

    // 6 · The tree now shows it: counter, tile marked as theirs, readable by its writer
    await page.getByTestId("see-wish").click();
    await page.waitForURL(new RegExp(`/tree/${username}/${slug}#wish-`));
    const tile = page.getByRole("button", { name: "Wish from Leo", exact: true });
    await tile.waitFor();
    assert.equal(await counter(page), 1);
    assert.match(await tile.innerText(), /yours/);
    await shot(page, "w5-on-tree");
    await tile.click();
    assert.equal(await page.getByTestId("wish-message").innerText(), "Merry Christmas, Ivy!\nMay your year sparkle.");
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("anonymous wishes keep no name; the same wish twice is refused; write another", async () => {
    const { context, page, errors } = await person({ width: 390, height: 844 });
    await page.goto(`${treeUrl}/wish`);
    await writeWish(page, { anonymous: true, message: "You light up every room.", ornament: "Red Bauble" });
    assert.equal(await page.getByTestId("preview-from").innerText(), "Anonymous");
    await humanPause(page);
    await shot(page, "w6-phone-preview", true);
    await page.getByTestId("send-wish").click();
    await page.getByTestId("wish-success").waitFor();
    assert.match(await page.getByTestId("wish-success-detail").innerText(), /Wish #2, sent anonymously/);

    // Write another: same text again is a duplicate…
    await page.getByRole("button", { name: "Write another wish" }).click();
    await step(page, "message");
    await page.getByLabel(/^Your wish for/).fill("you light up   every room.");
    await next(page);
    await page.getByRole("radio", { name: "Red Bauble", exact: true }).check({ force: true });
    await next(page);
    await page.getByTestId("send-wish").click();
    await page.getByText("You've already hung this exact wish on this tree.").first().waitFor();
    await step(page, "message");

    // …a new one goes through
    await page.getByLabel(/^Your wish for/).fill("And snow days with cocoa!");
    await next(page);
    await next(page);
    await page.getByTestId("send-wish").click();
    await page.getByTestId("wish-success").waitFor();
    assert.match(await page.getByTestId("wish-success-detail").innerText(), /Wish #3/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("bots and closed trees are turned away; owners can't wish on their own tree", async () => {
    // Honeypot filled → refused by the server
    const bot = await person();
    await bot.page.goto(`${treeUrl}/wish`);
    await writeWish(bot.page, { name: "Bot", message: "Cheap pills" });
    await bot.page.evaluate(() => { document.querySelector('input[name="website"]').value = "http://spam.example"; });
    await humanPause(bot.page);
    await bot.page.getByTestId("send-wish").click();
    await bot.page.getByTestId("wish-error").getByText("We couldn't send your wish. Please try again.").waitFor();
    await bot.context.close();

    // The owner sees their own state instead of the form
    const me = await person();
    await signIn(me.page, owner.email, `/tree/${username}/${slug}/wish`);
    await me.page.getByTestId("wish-own-tree").waitFor();
    await me.context.close();

    // A closed tree
    await patchTree(slug, { accepting_wishes: false });
    const late = await person();
    await late.page.goto(`${treeUrl}/wish`);
    await late.page.getByTestId("wish-closed").waitFor();
    await late.page.goto(treeUrl);
    assert.equal(await late.page.getByTestId("leave-wish").innerText(), "Wishes closed");
    await late.context.close();
    await patchTree(slug, { accepting_wishes: true });
  });

  test("the owner manages wishes: names, anonymous, times, search, filter, sort, pin, hide, delete, pages", async () => {
    const { context, page, errors } = await person();
    await signIn(page, owner.email, `/t/${slug}/wishes`);
    await page.waitForURL(`${BASE}/t/${slug}/wishes`);
    const rows = page.getByTestId("owner-wish-row");
    await rows.first().waitFor();

    // Before Christmas: the count and when each arrived, but neither names nor messages
    assert.equal(await rows.count(), 3);
    assert.match(await page.getByTestId("owner-wish-total").innerText(), /^3 wishes received · 0 opened · 3 sealed/);
    assert.deepEqual(await page.getByTestId("owner-wish-sender").allInnerTexts(), ["A sealed wish", "A sealed wish", "A sealed wish"]);
    for (const t of await page.getByTestId("owner-wish-time").allInnerTexts()) assert.match(t, /\d{4}.*\d:\d\d/);
    assert.equal(await page.getByTestId("owner-wish-sealed").count(), 3);
    assert.match(await page.getByTestId("owner-wish-sealed").first().innerText(), /Opens on Christmas Day, December 25, \d{4}/);
    assert.match(await page.getByTestId("owner-reveal-notice").innerText(), /who sent them and what they wrote unlock together on Christmas Day/i);
    const html = await page.content();
    assert.ok(!html.includes("cocoa") && !html.includes(">Leo<"), "nothing sealed reaches the page");
    await shot(page, "w7-owner-sealed", true);

    // Their 25 December comes → names and messages readable and searchable
    await openWishes(slug);
    await page.reload();
    assert.deepEqual(await page.getByTestId("owner-wish-sender").allInnerTexts(), ["Anonymous", "Anonymous", "Leo"]);
    await page.getByTestId("owner-wish-message").first().waitFor();
    await page.getByTestId("wish-search").fill("cocoa");
    await page.waitForURL(/q=cocoa/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 1);
    assert.match(await page.getByTestId("owner-wish-message").innerText(), /cocoa/);
    await page.getByTestId("wish-search").fill("LEO");
    await page.waitForURL(/q=LEO/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 1);
    assert.equal(await page.getByTestId("owner-wish-sender").innerText(), "Leo");
    await page.getByRole("button", { name: "Clear search" }).click();
    await page.waitForURL(`${BASE}/t/${slug}/wishes`);

    // Filter + sort
    await page.getByTestId("filter-anonymous").click();
    await page.waitForURL(/filter=anonymous/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 2);
    await page.getByTestId("filter-all").click();
    await page.waitForURL(`${BASE}/t/${slug}/wishes`);
    await page.getByTestId("wish-sort").selectOption("oldest");
    await page.waitForURL(/sort=oldest/);
    await page.waitForFunction(() => document.querySelector('[data-testid="owner-wish-sender"]')?.textContent?.includes("Leo"));

    // Read one in full
    await page.getByRole("button", { name: "Read wish from Leo" }).click();
    await page.getByRole("dialog", { name: "Wish from Leo" }).getByText(/May your year sparkle\./).waitFor();
    await page.keyboard.press("Escape");

    // Pin the anonymous cocoa wish → first on the public tree
    const cocoa = rows.filter({ hasText: "cocoa" });
    await cocoa.getByRole("button", { name: "Pin wish from Anonymous" }).click();
    await cocoa.getByText("Pinned").waitFor();
    // Hide Leo's → off the tree, counter drops
    await page.getByRole("button", { name: "Hide wish from Leo" }).click();
    await rows.filter({ hasText: "Leo" }).getByText("Hidden", { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="filter-hidden"]')?.textContent?.includes("1"));
    await shot(page, "w8-owner-manage", true);

    const visitor = await person();
    await visitor.page.goto(treeUrl);
    await visitor.page.getByTestId("wish-grid").filter({ visible: true }).first().waitFor();
    assert.equal(await counter(visitor.page), 2);
    assert.equal(await visitor.page.getByRole("button", { name: /Wish from Leo/ }).count(), 0, "hidden wish is off the tree");
    assert.equal(await visitor.page.getByTestId("wish-tile").first().getAttribute("data-pinned"), "true", "pinned wish first");

    // Show it again → back on the tree
    await page.getByRole("button", { name: "Show wish from Leo" }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="filter-hidden"]')?.textContent?.includes("0"));
    await visitor.page.reload();
    assert.equal(await counter(visitor.page), 3);

    // Delete (after confirming) → gone everywhere
    await rows.filter({ hasText: "room" }).getByRole("button", { name: "Delete wish from Anonymous" }).click();
    await page.getByTestId("confirm-delete").filter({ visible: true }).getByRole("button", { name: "Keep it" }).click();
    assert.equal(await rows.count(), 3, "keeping it changes nothing");
    await rows.filter({ hasText: "room" }).getByRole("button", { name: "Delete wish from Anonymous" }).click();
    await page.getByTestId("confirm-delete-button").filter({ visible: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 2);
    assert.match(await page.getByTestId("owner-wish-total").innerText(), /^2 wishes received/);
    await visitor.page.reload();
    assert.equal(await counter(visitor.page), 2);
    await visitor.context.close();

    // Pages: 13 more wishes from fans (written by the server, as the form does)
    const fans = await Promise.all(["Ana", "Bo"].map(account));
    for (let i = 0; i < 13; i++) {
      const fan = fans[i % 2];
      await rest("/rest/v1/rpc/submit_wish", { method: "POST", body: {
        p_author_id: fan.id, p_slug: slug, p_message: `Batch wish ${i}`, p_decoration_id: "heart", p_design_id: "holly",
        p_identity_mode: "signed", p_signature: i % 2 ? "Bo" : "Ana",
      } });
    }
    await page.goto(`${BASE}/t/${slug}/wishes?sort=oldest`);
    await rows.first().waitFor();
    assert.equal(await rows.count(), 10);
    assert.equal(await page.getByTestId("owner-wish-range").innerText(), "Showing 1–10 of 15");
    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL(/sort=oldest&page=2/);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="owner-wish-row"]').length === 5);
    assert.equal(await page.getByTestId("owner-wish-range").innerText(), "Showing 11–15 of 15");
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("strangers can't open someone else's wish manager", async () => {
    const stranger = await account("Sly");
    const { context, page } = await person();
    await signIn(page, stranger.email, `/t/${slug}/wishes`);
    await page.waitForURL(`${BASE}/tree/${username}/${slug}`);
    assert.equal(await page.getByTestId("owner-wishes").count(), 0);
    await context.close();

    const signedOut = await person();
    await signedOut.page.goto(`${BASE}/t/${slug}/wishes`);
    await signedOut.page.waitForURL(/\/sign-in\?next=/);
    await signedOut.context.close();
  });
});

describe("wish times in the owner's own time zone", () => {
  before(async () => {
    browser ??= await chromium.launch();
  });

  test("a wish written at 20:25 UTC shows as 1:55 AM the next day in India", async () => {
    const owner = await account("Ivy");
    const writer = await account("Leo");
    const slug = await publish(owner, `zone${uid()}`.slice(0, 20));
    const [tree] = await rest(`/rest/v1/trees?slug=eq.${slug}&select=id`);
    const [wish] = await rest("/rest/v1/wishes", {
      method: "POST",
      body: { tree_id: tree.id, position: 0, decoration_id: "bauble-red", design_id: "holly", identity_mode: "secret", created_at: "2026-12-11T20:25:00Z" },
    });
    await rest("/rest/v1/wish_contents", { method: "POST", body: { wish_id: wish.id, author_id: writer.id, message: "Snow soon" } });

    const context = await browser.newContext({ viewport: { width: 1280, height: 950 }, timezoneId: "Asia/Kolkata", locale: "en-US" });
    const page = await context.newPage();
    await signIn(page, owner.email, `/t/${slug}/wishes`);
    await page.waitForURL(`${BASE}/t/${slug}/wishes`);
    // A fresh load, as when the owner opens or refreshes the page: server HTML, then hydration.
    await page.reload();
    const time = page.getByTestId("owner-wish-time").first();
    await time.waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="owner-wish-time"]')?.textContent?.includes("1:55"));
    assert.equal((await time.innerText()).trim(), "December 12, 2026 at 1:55 AM");
    await context.close();
  });
});

describe("deleting a published tree", () => {
  before(async () => {
    browser ??= await chromium.launch();
  });

  test("the owner deletes a tree from its settings: the tree, its wishes and its link are gone", async () => {
    const owner = await account("Ivy");
    const writer = await account("Leo");
    const username = `del${uid()}`.slice(0, 20);
    const slug = await publish(owner, username);
    const [tree] = await rest(`/rest/v1/trees?slug=eq.${slug}&select=id`);
    const [wish] = await rest("/rest/v1/wishes", {
      method: "POST",
      body: { tree_id: tree.id, position: 0, decoration_id: "bauble-red", design_id: "holly", identity_mode: "secret" },
    });
    await rest("/rest/v1/wish_contents", { method: "POST", body: { wish_id: wish.id, author_id: writer.id, message: "Snow soon" } });
    await rest(`/rest/v1/trees?id=eq.${tree.id}`, { method: "PATCH", body: { wish_count: 1 } });

    const { context, page, errors } = await person();
    await signIn(page, owner.email, `/t/${slug}/settings`);
    await page.waitForURL(`${BASE}/t/${slug}/settings`);
    await page.getByTestId("delete-tree-open").click();
    const dialog = page.getByTestId("delete-tree-dialog");
    await dialog.getByText(/and the 1 wish on it will be deleted/).waitFor();
    const submit = dialog.getByTestId("delete-tree-submit");
    assert.ok(await submit.isDisabled(), "nothing happens until the owner types delete");
    await dialog.getByTestId("delete-tree-confirm").fill("dele");
    assert.ok(await submit.isDisabled());
    // Changing their mind keeps the tree
    await dialog.getByRole("button", { name: "Keep my tree" }).click();
    assert.equal((await rest(`/rest/v1/trees?id=eq.${tree.id}&select=id`)).length, 1);

    await page.getByTestId("delete-tree-open").click();
    await dialog.getByTestId("delete-tree-confirm").fill("Delete");
    await shot(page, "delete-tree-dialog");
    await submit.click();
    await page.waitForURL(`${BASE}/me?deleted=1`);
    await page.getByTestId("tree-deleted").waitFor();
    assert.equal(await page.locator(`[data-testid="my-trees"] a[href*="${slug}"]`).count(), 0, "gone from My Trees");

    assert.equal((await rest(`/rest/v1/trees?id=eq.${tree.id}&select=id`)).length, 0, "tree deleted");
    assert.equal((await rest(`/rest/v1/wishes?tree_id=eq.${tree.id}&select=id`)).length, 0, "its wishes too");
    await page.goto(`${BASE}/tree/${username}/${slug}`);
    await page.getByTestId("tree-not-found").waitFor(); // the link no longer opens a tree
    assert.deepEqual(errors, []);
    await context.close();
  });
});
