/**
 * End-to-end public tree page (/tree/{username}[/{tree}]) as signed-out visitors,
 * fans and the owner: content, wishes + privacy, pagination, unique URLs,
 * empty/sealed/not-found states, sharing and the phone layout.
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
  const email = `public-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  const rpc = async (fn, body) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", key: PUBLISHABLE, token: session.access_token, body });
  return { email, id: session.user.id, rpc };
}

async function publish(owner, username, overrides = {}) {
  const [tree] = await owner.rpc("publish_tree", {
    p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Mara", p_owner_name: "Mara",
    p_title: "Mara's Winter Wishes", p_template_id: "golden-luxe", p_background_id: "aurora-sky", p_music_track_id: "winter-night",
    p_lights_enabled: true, p_starter_decorations: ["bauble-red", "bell", "star-gold"], ...overrides,
  });
  return tree.slug;
}

// Wishes are written by the server (service role) on behalf of their author.
const wish = (fan, slug, i, { mode = "signed", name, isPublic = false } = {}) =>
  rest("/rest/v1/rpc/submit_wish", { method: "POST", body: {
    p_author_id: fan.id, p_slug: slug, p_message: `Message number ${i} for Mara`, p_decoration_id: ["bauble-gold", "heart", "gift-red"][i % 3],
    p_design_id: ["holly", "snowflake", "cherry-blossom"][i % 3], p_identity_mode: mode,
    p_signature: mode === "signed" ? name : null, p_is_public: isPublic,
  } });
// Opens a tree's wishes without moving the clock: written last year, so their 25 December has passed.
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

async function visitor(viewport = { width: 1280, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}
const shot = async (page, name, fullPage = true) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

describe("public tree page", () => {
  let owner, username, slug;
  before(async () => {
    owner = await account("Mara");
    username = `mara_${uid()}`.slice(0, 20);
    slug = await publish(owner, username);
    // 14 wishes (2 pages): Leo 6 signed, Priya 4 signed, Sam 2 secret + 2 guess-who
    const [leo, priya, sam] = await Promise.all(["Leo", "Priya", "Sam"].map(account));
    for (let i = 0; i < 14; i++) {
      const [fan, opts] =
        i % 7 < 3 ? [leo, { name: "Leo", isPublic: i === 0 }] :
        i % 7 < 5 ? [priya, { name: "Priya" }] :
        [sam, { mode: i % 2 ? "guess" : "secret" }];
      await wish(fan, slug, i, opts);
    }
    await revealNow(slug);
  });

  test("a signed-out visitor sees the owner, tree, wishes, counter, music, sharing and top fans", async () => {
    const { context, page, errors } = await visitor();
    await page.goto(`${BASE}/tree/${username}`);
    await page.getByTestId("wish-grid").filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(600); // entrance animations
    await shot(page, "p1-public-desktop");

    // Owner + this tree's own saved configuration
    assert.equal(await page.getByTestId("owner-name").textContent(), "Mara");
    assert.ok(await page.getByText(`@${username}`).first().isVisible());
    const scene = page.getByTestId("tree-scene");
    assert.equal(await scene.getAttribute("data-template"), "golden-luxe");
    assert.equal(await scene.getAttribute("data-background"), "aurora-sky");
    assert.equal(await page.getByTestId("scene-ornament").count(), 3, "the tree's decorations");

    // Counter, reveal, wishes of page 1, pagination
    assert.equal(await page.getByTestId("tree-wish-count").textContent(), "14 wishes · Page 1 of 2");
    assert.match(await page.getByTestId("wish-counter").innerText(), /14\s+wishes/);
    assert.match(await page.getByTestId("reveal-status").innerText(), /opened on Christmas Day/i);
    assert.equal(await page.getByTestId("tree-wish").count(), 14, "every wish hangs on the tree");
    assert.equal(await page.getByTestId("wish-tile").count(), 12);
    assert.equal(await page.getByRole("button", { name: "Wish from Secret admirer (sealed)" }).count() > 0, true);
    assert.equal(await page.getByRole("button", { name: /Wish from Guess who\?/ }).count() > 0, true);

    // Leave a Wish, sharing (canonical, unique URL), music
    assert.equal(await page.getByTestId("leave-wish").getAttribute("href"), `/tree/${username}/${slug}/wish`);
    assert.equal(await page.getByTestId("share-url").inputValue(), `${BASE}/tree/${username}/${slug}`);
    assert.match(await page.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"), new RegExp(encodeURIComponent(`/tree/${username}/${slug}`)));
    assert.equal(await page.getByTestId("music-title").textContent(), "Winter Night");
    // The real file from public/audio plays: on its own where the browser allows autoplay, else after a tap
    const musicPlayer = page.getByTestId("music-player");
    await page.waitForFunction(() => ["playing", "blocked", "idle", "paused"].includes(document.querySelector('[data-testid="music-player"]')?.dataset.status), null, { timeout: 15000 });
    if ((await musicPlayer.getAttribute("data-status")) !== "playing") await musicPlayer.getByTestId("music-toggle").click();
    await page.locator('[data-testid="music-player"][data-status="playing"]').waitFor({ timeout: 15000 });
    for (const file of ["everwish_theme", "winter_night", "cozy_fireplace", "magical_christmas", "soft_piano_wish",
      "jingle_bells", "silent_night", "we_wish_you_a_merry_christmas", "deck_the_halls"]) {
      for (const [ext, type] of [["mp3", "audio/mpeg"], ["ogg", "audio/ogg"]]) {
        const res = await fetch(`${BASE}/audio/${file}.${ext}`);
        assert.equal(res.status, 200, `${file}.${ext} is served`);
        assert.equal(res.headers.get("content-type"), type);
        assert.ok((await res.arrayBuffer()).byteLength > 200_000, `${file}.${ext} is a real recording`);
      }
    }

    // Top fans: opened wishes, ranked by name; unsigned ones add up in one anonymous row
    const named = page.getByTestId("fan-row");
    assert.deepEqual(await named.getByTestId("fan-name").allTextContents(), ["Leo", "Priya"]);
    assert.deepEqual(await named.getByTestId("fan-count").allTextContents(), ["6 wishes", "4 wishes"]);
    assert.deepEqual(await named.getByTestId("fan-rank").allTextContents(), ["1", "2"]);
    assert.match(await page.getByTestId("fan-anonymous").innerText(), /Anonymous\s*1 fan[\s\S]*4 wishes/);

    // Only public information: no message text, no owner or fan emails, no owner shortcuts
    const html = await page.content();
    assert.ok(!html.includes("Message number"), "wish messages are not in the page");
    assert.ok(!html.includes(owner.email) && !html.includes("@everwish.test"), "no emails in the page");
    assert.equal(await page.getByTestId("owner-badge").count(), 0);

    // A public wish opens; a private one stays sealed
    await page.getByRole("button", { name: "Wish from Leo", exact: true }).first().click();
    await page.getByTestId("wish-message").waitFor();
    assert.equal(await page.getByTestId("wish-message").textContent(), "Message number 0 for Mara");
    assert.equal(await page.getByTestId("wish-from").textContent(), "Leo");
    await shot(page, "p2-wish-open", false);
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Wish from Priya (sealed)" }).first().click();
    await page.getByTestId("wish-sealed").getByText("This wish is private. Only Mara can read it.").waitFor();
    assert.equal(await page.getByTestId("wish-message").count(), 0);
    await page.keyboard.press("Escape");

    // Pagination
    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL(`${BASE}/tree/${username}?page=2`);
    await page.locator('[data-testid="wish-tile"]').nth(1).waitFor();
    assert.equal(await page.getByTestId("wish-tile").count(), 2);
    assert.equal(await page.getByRole("link", { name: "Page 2" }).getAttribute("aria-current"), "page");
    await page.getByRole("link", { name: "Page 1" }).click();
    await page.waitForURL(`${BASE}/tree/${username}`);
    await page.locator('[data-testid="wish-tile"]').nth(11).waitFor();

    // Odd page numbers
    await page.goto(`${BASE}/tree/${username}?page=9`);
    await page.getByTestId("wishes-out-of-range").getByText("There's no page 9").waitFor();
    await page.getByRole("link", { name: "Go to the last page" }).click();
    await page.waitForURL(`${BASE}/tree/${username}?page=2`);
    await page.goto(`${BASE}/tree/${username}?page=banana`);
    await page.locator('[data-testid="wish-tile"]').nth(11).waitFor();

    // Leave a Wish leads to this tree's wish page
    await page.getByTestId("leave-wish").click();
    await page.getByTestId("wish-step-from").waitFor();
    assert.equal(new URL(page.url()).pathname, `/tree/${username}/${slug}/wish`);

    assert.deepEqual(errors, []);
    await context.close();
  });

  test("every tree has its own URL; old and odd spellings land on the canonical one", async () => {
    const second = await publish(owner, username, { p_title: "Mara's Spring Tree", p_template_id: "sakura-pink", p_background_id: "starry-forest", p_starter_decorations: [] });
    const { context, page } = await visitor();

    // /tree/{username} → newest tree; each tree keeps its own config and wishes
    await page.goto(`${BASE}/tree/${username}`);
    await page.getByTestId("tree-scene").waitFor();
    assert.equal(await page.getByTestId("tree-scene").getAttribute("data-template"), "sakura-pink");
    assert.equal(await page.getByTestId("share-url").inputValue(), `${BASE}/tree/${username}/${second}`);
    await page.getByTestId("wishes-empty").waitFor();
    await page.goto(`${BASE}/tree/${username}/${slug}`);
    assert.equal(await page.getByTestId("tree-scene").getAttribute("data-template"), "golden-luxe");
    assert.equal(await page.getByTestId("wish-tile").count(), 12);

    // Canonical redirects
    await page.goto(`${BASE}/tree/${username.toUpperCase()}/${slug}?page=2`);
    await page.waitForURL(`${BASE}/tree/${username}/${slug}?page=2`);
    await page.goto(`${BASE}/t/${slug}`);
    await page.waitForURL(`${BASE}/tree/${username}/${slug}`);

    // Not found: unknown user, or a real tree under the wrong user
    const other = await account("Raf");
    const otherSlug = await publish(other, `raf_${uid()}`.slice(0, 20));
    for (const path of [`/tree/nobody_${uid()}`.slice(0, 26), `/tree/${username}/${otherSlug}`, `/tree/${username}/nOtAtReE`]) {
      await page.goto(`${BASE}${path}`);
      await page.getByTestId("tree-not-found").waitFor();
    }
    await shot(page, "p3-not-found", false);
    await context.close();
  });

  test("sealed and empty states, for visitors, a fan and the owner", async () => {
    const mara = await account("Mara");
    const name = `seal_${uid()}`.slice(0, 20);
    const sealedSlug = await publish(mara, name);
    const { context, page } = await visitor();

    // Empty tree
    await page.goto(`${BASE}/tree/${name}`);
    await page.getByTestId("wishes-empty").getByText("No wishes yet").waitFor();
    await page.getByTestId("fans-empty").waitFor();
    assert.match(await page.getByTestId("reveal-status").innerText(), /sealed until/i);
    assert.equal(await page.getByTestId("wish-pagination").count(), 0);
    await shot(page, "p4-empty");

    // A fan's public wish stays sealed for visitors until the reveal date…
    const fanEmail = `public-${uid()}@everwish.test`;
    await rest("/auth/v1/admin/users", { method: "POST", body: { email: fanEmail, password: PASSWORD, email_confirm: true } });
    const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email: fanEmail, password: PASSWORD } });
    await rest("/rest/v1/rpc/submit_wish", {
      method: "POST",
      body: { p_author_id: session.user.id, p_slug: sealedSlug, p_message: "Sealed hello", p_decoration_id: "heart", p_design_id: "snowflake", p_signature: "Juno", p_is_public: true },
    });
    await page.reload();
    await page.getByTestId("wish-tile").filter({ hasText: "Sealed until Christmas" }).click();
    await page.getByTestId("wish-sealed").getByText(/opens on Christmas Day/).waitFor();
    await shot(page, "p5-sealed", false);
    await context.close();

    // …but its writer can always read it, and sees it marked as theirs
    const fan = await visitor();
    await fan.page.goto(`${BASE}/sign-in?next=${encodeURIComponent(`/tree/${name}`)}`);
    await fan.page.getByLabel("Email").fill(fanEmail);
    await fan.page.getByLabel("Password").fill(PASSWORD);
    await fan.page.getByRole("button", { name: "Sign in" }).click();
    await fan.page.waitForURL(`${BASE}/tree/${name}`);
    const mine = fan.page.getByRole("button", { name: "Wish from Juno", exact: true });
    assert.match(await mine.innerText(), /yours/);
    await mine.click();
    assert.equal(await fan.page.getByTestId("wish-message").textContent(), "Sealed hello");
    await fan.context.close();

    // The owner gets their shortcuts, and waits for the reveal like everyone else
    const own = await visitor();
    await own.page.goto(`${BASE}/sign-in?next=${encodeURIComponent(`/tree/${name}`)}`);
    await own.page.getByLabel("Email").fill(mara.email);
    await own.page.getByLabel("Password").fill(PASSWORD);
    await own.page.getByRole("button", { name: "Sign in" }).click();
    await own.page.waitForURL(`${BASE}/tree/${name}`);
    await own.page.getByTestId("owner-badge").waitFor();
    assert.equal(await own.page.getByRole("link", { name: "Customize" }).getAttribute("href"), `/t/${sealedSlug}/edit`);
    await own.page.getByTestId("wish-tile").filter({ hasText: "Sealed until Christmas" }).click();
    await own.page.getByTestId("wish-sealed").getByText(/opens on Christmas Day/).waitFor();
    await revealNow(sealedSlug);
    await own.page.reload();
    // Opened on Christmas: the tile keeps the surprise ("Ready to open") until the owner opens it
    const ready = own.page.getByRole("button", { name: "Open a wish ready for you" });
    assert.equal(await ready.innerText(), "Ready to open");
    await ready.click();
    assert.equal(await own.page.getByTestId("wish-message").textContent(), "Sealed hello", "readable by the owner after the reveal");
    assert.equal(await own.page.getByTestId("wish-from").textContent(), "Juno");
    await own.context.close();
  });

  test("phone layout: no sideways scrolling, every section reachable, link copies", async () => {
    const { context, page, errors } = await visitor({ width: 390, height: 844 });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await page.goto(`${BASE}/tree/${username}/${slug}`);
    await page.getByTestId("wish-grid").filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(600);
    await shot(page, "p6-public-phone");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal overflow");
    for (const id of ["owner-name", "tree-scene", "wish-counter", "leave-wish", "music-player", "wish-grid", "share-controls", "top-fans"]) {
      await page.getByTestId(id).scrollIntoViewIfNeeded();
      assert.ok(await page.getByTestId(id).isVisible(), `${id} visible`);
    }
    await page.getByRole("button", { name: "Copy link" }).click();
    await page.getByRole("button", { name: "Copied!" }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${BASE}/tree/${username}/${slug}`);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
