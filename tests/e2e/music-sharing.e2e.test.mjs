/**
 * End-to-end music player and sharing on a public tree.
 *
 * /audio/** is answered here with short generated test tones (a plain sine
 * wave), so track lengths and missing files can be controlled. Browsers run with the strict
 * autoplay policy real visitors have: no sound before a tap or key press.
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

async function publishTree(name, overrides = {}) {
  const email = `music-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  const username = `${name.toLowerCase()}_${uid()}`.slice(0, 20);
  const [tree] = await rest("/rest/v1/rpc/publish_tree", {
    method: "POST", key: PUBLISHABLE, token: session.access_token,
    body: {
      p_request_id: crypto.randomUUID(), p_username: username, p_display_name: name, p_owner_name: name,
      p_title: `${name}'s Music Tree`, p_template_id: "snowy-pine", p_background_id: "starry-forest", p_music_track_id: "winter-night",
      p_lights_enabled: true, p_starter_decorations: ["bauble-red", "star-gold"], ...overrides,
    },
  });
  return { username, slug: tree.slug, path: `/tree/${username}/${tree.slug}` };
}

/** A mono 16-bit WAV sine tone. */
function tone(seconds, freq = 440) {
  const rate = 8000, n = Math.round(rate * seconds), buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 3000), 44 + i * 2);
  return buf;
}

let browser;
before(async () => {
  browser = await chromium.launch({ args: ["--autoplay-policy=user-gesture-required"] });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
after(async () => browser?.close());

/** A visitor whose browser gets `seconds`-long tones for audio files, except `missing` tracks (404). */
async function visitor({ seconds = 30, missing = [], viewport = { width: 1280, height: 1000 }, init } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
  context.setDefaultTimeout(15_000);
  await context.route("**/audio/**", (route) => {
    const track = route.request().url().split("/audio/")[1].split(".")[0].replaceAll("_", "-"); // files: /audio/winter_night.ogg
    return missing.includes(track) ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ status: 200, contentType: "audio/wav", body: tone(seconds) });
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}

/**
 * Opens a tree and lets the player try autoplay before the test touches the page:
 * Playwright's own locator checks run with a "user gesture" flag, which would
 * otherwise unlock audio the way a real tap does.
 */
async function open(page, path) {
  const audio = page.waitForRequest("**/audio/**");
  await page.goto(`${BASE}${path}`);
  await audio;
  await page.waitForTimeout(1200);
}

const playerOf = (page) => page.locator('[data-testid="music-player"]').filter({ visible: true });
const status = (page, s) => page.locator(`[data-testid="music-player"][data-status="${s}"]`).filter({ visible: true }).waitFor().catch(async (e) => {
  throw new Error(`${e.message}\nplayer status: ${await page.locator('[data-testid="music-player"]').evaluateAll((els) => els.map((el) => el.dataset.status))}`);
});
const shot = async (target, name) => SHOTS && target.screenshot({ path: `${SHOTS}/${name}.png` });
const seconds = async (player) => {
  const [m, s] = (await player.getByTestId("music-time").textContent()).split(":").map(Number);
  return m * 60 + s;
};

describe("music player", () => {
  let tree;
  before(async () => {
    tree = await publishTree("Nova");
  });

  test("autoplay waits for the browser's permission, then starts on the first tap", async () => {
    const { context, page, errors } = await visitor();
    await open(page, tree.path);
    const player = playerOf(page);
    await status(page, "blocked");
    assert.match(await player.getByTestId("music-status").textContent(), /Tap anywhere to start the music/);
    assert.equal(await player.getByTestId("music-title").textContent(), "Winter Night", "starts on the tree's own song");

    await page.getByTestId("owner-name").click(); // any tap on the page
    await status(page, "playing");
    await page.waitForFunction(() => document.querySelector('[data-testid="music-time"]')?.textContent !== "0:00");
    assert.ok((await seconds(player)) >= 1, "the audio is really playing");
    assert.match(await player.getByTestId("music-status").textContent(), /Now playing · Everwish Favourites/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("autoplay starts on the very first press or touch, not only a full click", async () => {
    // Desktop: pressing the mouse button is enough (no click needed).
    const desk = await visitor();
    await open(desk.page, tree.path);
    await status(desk.page, "blocked");
    const box = await desk.page.getByTestId("owner-name").boundingBox();
    await desk.page.mouse.move(box.x + 5, box.y + 5);
    await desk.page.mouse.down();
    await status(desk.page, "playing");
    await desk.page.mouse.up();
    await desk.context.close();

    // Phone: a tap anywhere on the tree starts it.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await ctx.route("**/audio/**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: tone(30) }));
    const page = await ctx.newPage();
    await open(page, tree.path);
    await status(page, "blocked");
    const at = await page.getByTestId("owner-name").boundingBox();
    await page.touchscreen.tap(at.x + 5, at.y + 5);
    await status(page, "playing");
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="music-time"]')].some((el) => el.textContent !== "0:00"));
    await ctx.close();
  });

  test("no autoplay when the owner turned it off, or the listener did", async () => {
    const quiet = await publishTree("Quinn");
    const [{ id }] = await rest(`/rest/v1/trees?slug=eq.${quiet.slug}&select=id`);
    await rest(`/rest/v1/tree_customizations?tree_id=eq.${id}`, { method: "PATCH", body: { music_autoplay: false } });
    const a = await visitor();
    await open(a.page, quiet.path);
    await status(a.page, "idle");
    assert.equal(await playerOf(a.page).getByTestId("music-status").textContent(), "Tap play to listen");
    await a.context.close();

    const b = await visitor({ init: () => localStorage.setItem("everwish:music-preferences", JSON.stringify({ autoplay: false, updatedAt: 1 })) });
    await open(b.page, tree.path);
    await status(b.page, "idle");
    await b.context.close();
  });

  test("play, pause, tracks, playlists, loop, volume and mute; settings are remembered", async () => {
    const { context, page, errors } = await visitor();
    await open(page, tree.path);
    const player = playerOf(page);
    await status(page, "blocked");

    // Play / pause with the play circle
    await player.getByTestId("music-toggle").click();
    await status(page, "playing");
    await player.getByRole("button", { name: "Pause Winter Night" }).click();
    await status(page, "paused");
    await player.getByRole("button", { name: "Play Winter Night" }).click();
    await status(page, "playing");

    // Next / previous within the playlist (Everwish Favourites: theme, winter, cozy, magical, piano, then the carols)
    await player.getByTestId("music-next").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="music-player"]:not([hidden])')?.dataset.track === "cozy-fireplace");
    await status(page, "playing");
    await player.getByTestId("music-prev").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="music-player"]')?.dataset.track === "winter-night");

    // Playlists and track selection
    await player.getByTestId("music-tracks-toggle").click();
    assert.equal(await player.getByRole("radio", { name: "Everwish Favourites" }).getAttribute("aria-checked"), "true");
    assert.equal(await player.getByTestId("music-tracks").getByRole("listitem").count(), 9);
    await player.getByRole("radio", { name: "Magical Night" }).click();
    assert.equal(await player.getAttribute("data-playlist"), "magical-night");
    assert.equal(await player.getAttribute("data-track"), "winter-night", "the song playing stays when it's in the new playlist");
    await player.getByTestId("music-track-magical-christmas").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="music-player"]')?.dataset.track === "magical-christmas");
    await status(page, "playing");
    assert.equal(await player.getByTestId("music-title").textContent(), "Magical Christmas");
    assert.equal(await player.getByTestId("music-track-magical-christmas").getAttribute("aria-current"), "true");
    await player.getByRole("radio", { name: "Cozy Evening" }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="music-player"]')?.dataset.track === "cozy-fireplace");
    await status(page, "playing");
    await shot(player, "m1-player-tracks");

    // Loop modes: all → one → off → all
    const loop = player.getByTestId("music-loop");
    assert.equal(await loop.getAttribute("aria-label"), "Loop: playlist");
    await loop.click();
    assert.equal(await loop.getAttribute("aria-label"), "Loop: this track");
    await loop.click();
    assert.equal(await loop.getAttribute("aria-label"), "Loop: off");

    // Volume and mute
    await player.getByTestId("music-volume").fill("25");
    await player.getByRole("button", { name: "Mute" }).click();
    assert.equal(await player.getByRole("button", { name: "Unmute" }).getAttribute("aria-pressed"), "true");
    assert.equal(await player.getByTestId("music-volume").inputValue(), "0");

    // Listening settings
    await player.getByTestId("music-settings-toggle").click();
    await player.getByRole("switch", { name: /Smooth transitions/ }).click();
    await player.getByRole("switch", { name: /Play music automatically/ }).click();
    await shot(player, "m2-player-settings");

    // Remembered on this device after a reload
    await page.reload();
    const again = playerOf(page);
    await status(page, "idle"); // autoplay is now off for this listener
    assert.equal(await again.getByTestId("music-loop").getAttribute("data-loop"), "off");
    assert.equal(await again.getByRole("button", { name: "Unmute" }).count(), 1);
    await again.getByRole("button", { name: "Unmute" }).click();
    assert.equal(await again.getByTestId("music-volume").inputValue(), "25");
    await again.getByTestId("music-settings-toggle").click();
    assert.equal(await again.getByRole("switch", { name: /Smooth transitions/ }).getAttribute("aria-checked"), "false");
    assert.equal(await again.getByRole("switch", { name: /Play music automatically/ }).getAttribute("aria-checked"), "false");
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("playback moves through the playlist, loops a track, and stops at the end when loop is off", async () => {
    const { context, page } = await visitor({ seconds: 1.2 });
    await open(page, tree.path);
    const player = playerOf(page);
    await status(page, "blocked");
    await player.getByTestId("music-toggle").click();
    // loop all: winter-night → cozy-fireplace by itself
    await page.waitForFunction(() => document.querySelector('[data-testid="music-player"]')?.dataset.track === "cozy-fireplace", null, { timeout: 8000 });

    // loop one: the same track again
    await player.getByTestId("music-loop").click();
    await page.waitForTimeout(2600);
    assert.equal(await player.getAttribute("data-track"), "cozy-fireplace");
    assert.equal(await player.getAttribute("data-status"), "playing");

    // loop off on the last track: stops
    await player.getByTestId("music-loop").click();
    await player.getByTestId("music-tracks-toggle").click();
    await player.getByTestId("music-track-deck-the-halls").click();
    await page.waitForFunction(() => ["idle", "paused"].includes(document.querySelector('[data-testid="music-player"]')?.dataset.status), null, { timeout: 8000 });
    assert.equal(await player.getAttribute("data-track"), "deck-the-halls");
    await context.close();
  });

  test("missing music files are skipped, and say so when none can play", async () => {
    const some = await visitor({ missing: ["winter-night", "cozy-fireplace"] });
    await open(some.page, tree.path);
    const player = playerOf(some.page);
    await status(some.page, "blocked");
    await player.getByTestId("music-toggle").click();
    await some.page.waitForFunction(() => document.querySelector('[data-testid="music-player"]')?.dataset.track === "magical-christmas", null, { timeout: 8000 });
    await status(some.page, "playing");
    await player.getByTestId("music-tracks-toggle").click();
    assert.equal(await player.getByTestId("music-track-winter-night").getByText("Not uploaded").count(), 1);
    await some.context.close();

    const none = await visitor({ missing: ["everwish-theme", "winter-night", "cozy-fireplace", "magical-christmas", "soft-piano-wish",
      "jingle-bells", "silent-night", "we-wish-you-a-merry-christmas", "deck-the-halls"] });
    await open(none.page, tree.path);
    await status(none.page, "unavailable");
    await playerOf(none.page).getByTestId("music-toggle").click();
    await none.page.waitForFunction(() => /haven't been uploaded/.test(document.querySelector('[data-testid="music-status"]')?.textContent ?? ""), null, { timeout: 8000 });
    await status(none.page, "unavailable");
    assert.equal(await playerOf(none.page).getByTestId("music-title").textContent(), "Winter Night", "back on the tree's own song");
    await none.context.close();
  });

  test("interaction sounds are off by default and play once turned on", async () => {
    const { context, page } = await visitor();
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, tree.path);
    const player = playerOf(page);
    await player.getByTestId("music-toggle").click();
    await page.getByTestId("share-copy").filter({ visible: true }).click();
    await page.getByRole("button", { name: "Copied!" }).filter({ visible: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__everwishSfx?.length ?? 0), 0);

    await player.getByTestId("music-settings-toggle").click();
    await player.getByRole("switch", { name: /Interaction sounds/ }).click();
    await page.getByTestId("share-copy").filter({ visible: true }).click();
    await page.waitForFunction(() => window.__everwishSfx?.length === 2);
    assert.deepEqual(await page.evaluate(() => window.__everwishSfx), ["success", "copy"]);
    await context.close();
  });
});

describe("sharing", () => {
  let tree;
  before(async () => {
    tree = await publishTree("Iris");
  });

  test("copy link, WhatsApp, QR code and image downloads all use the tree's unique URL", async () => {
    const { context, page, errors } = await visitor();
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, tree.path);
    const url = `${BASE}${tree.path}`;
    const share = page.getByTestId("share-controls").filter({ visible: true });

    // Copy
    assert.equal(await share.getByTestId("share-url").inputValue(), url);
    await share.getByTestId("share-copy").click();
    await share.getByRole("button", { name: "Copied!" }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);

    // WhatsApp
    const wa = await share.getByTestId("share-whatsapp").getAttribute("href");
    assert.ok(wa.startsWith("https://wa.me/?text="));
    assert.equal(decodeURIComponent(wa.split("text=")[1]), `Leave a wish on Iris's Everwish tree, "Iris's Music Tree"! ${url}`);

    // Instagram (no link sharing on the web): the tree card is saved and the link copied for a story sticker
    await page.evaluate(() => navigator.clipboard.writeText(""));
    const [insta] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), share.getByTestId("share-instagram").click()]);
    assert.equal(insta.suggestedFilename(), "everwish-iris-s-music-tree.png");
    await share.getByTestId("instagram-tip").waitFor();
    assert.match(await share.getByTestId("instagram-tip").innerText(), /link sticker/);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);

    // QR code
    await share.getByTestId("share-qr").click();
    const dialog = page.getByTestId("qr-dialog");
    await dialog.getByTestId("qr-code").waitFor();
    assert.equal(await dialog.getByTestId("qr-code").getAttribute("data-url"), url);
    assert.ok((await dialog.locator("svg path").count()) > 0, "the QR code is drawn");
    await shot(dialog.locator("> div"), "s1-qr-dialog");
    const [qrFile] = await Promise.all([page.waitForEvent("download"), dialog.getByTestId("qr-download").click()]);
    assert.equal(qrFile.suggestedFilename(), "everwish-iris-s-music-tree-qr.png");
    // The tree card with the QR code on it
    const [card] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), dialog.getByTestId("qr-card-download").click()]);
    assert.equal(card.suggestedFilename(), "everwish-iris-s-music-tree.png");
    const cardBytes = await (await card.createReadStream()).toArray().then(Buffer.concat);
    assert.equal(cardBytes.subarray(1, 4).toString(), "PNG");
    await dialog.getByRole("button", { name: "Close" }).click();

    // Tree picture download
    const [picture] = await Promise.all([page.waitForEvent("download"), share.getByTestId("share-download").click()]);
    assert.equal(picture.suggestedFilename(), "everwish-iris-s-music-tree.png");
    const bytes = await (await picture.createReadStream()).toArray().then(Buffer.concat);
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1080, 1350]);

    // Shareable preview shown on the page
    const preview = share.getByTestId("share-preview").locator("img");
    // The route's own half-size card (not next/image: on Vercel it can't use a dynamic route as its source).
    const src = await preview.getAttribute("src");
    assert.equal(src, `${tree.path}/image?format=og&size=small`);
    await page.locator("#share").scrollIntoViewIfNeeded();
    const shown = await page.waitForFunction(() => {
      const img = document.querySelector('[data-testid="share-preview"] img');
      return img?.complete && img.naturalWidth > 0 && { w: img.naturalWidth, h: img.naturalHeight };
    });
    assert.deepEqual(await shown.jsonValue(), { w: 600, h: 315 });
    const small = await fetch(new URL(src, BASE));
    assert.equal(small.status, 200);
    assert.ok((await small.arrayBuffer()).byteLength < 200_000, "the panel preview is small");
    await shot(page.locator("#share"), "s2-share-panel");
    assert.deepEqual(errors, []);
    await context.close();
  });

  test("phones: the share sheet gets the link and the tree picture", async () => {
    const { context, page } = await visitor({
      viewport: { width: 390, height: 844 },
      init: () => {
        window.__shared = [];
        navigator.share = async (data) => void window.__shared.push({ ...data, files: (data.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })) });
        navigator.canShare = (data) => !!data;
      },
    });
    const picture = page.waitForResponse((r) => r.url().includes("/image?format=portrait"));
    await open(page, tree.path);
    await picture; // fetched ahead of the tap
    await page.waitForTimeout(300);
    const button = page.getByTestId("share-native").filter({ visible: true });
    await button.click();
    const [shared] = await page.evaluate(() => window.__shared);
    assert.equal(shared.url, `${BASE}${tree.path}`);
    assert.equal(shared.title, "Iris's Music Tree");
    assert.equal(shared.files.length, 1);
    assert.equal(shared.files[0].type, "image/png");
    assert.equal(shared.files[0].name, "everwish-iris-s-music-tree.png");
    assert.ok(shared.files[0].size > 10_000);
    await context.close();
  });

  test("link previews: Open Graph and Twitter tags point at the tree's own picture", async () => {
    const html = await (await fetch(`${BASE}${tree.path}`)).text();
    const meta = (attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];
    const image = `${BASE}${tree.path}/image?format=og`;
    assert.equal(meta("property", "og:image"), image);
    assert.equal(meta("property", "og:image:width"), "1200");
    assert.equal(meta("property", "og:url"), `${BASE}${tree.path}`);
    assert.equal(meta("name", "twitter:card"), "summary_large_image");
    assert.equal(meta("name", "twitter:image"), image);

    const res = await fetch(image);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.match(res.headers.get("cache-control"), /max-age=300/);
    const png = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);

    const download = await fetch(`${BASE}${tree.path}/image?format=portrait&download=1`);
    assert.equal(download.headers.get("content-disposition"), 'attachment; filename="everwish-iris-s-music-tree.png"');
    assert.equal((await fetch(`${BASE}/tree/${tree.username}/zzzzzzzz/image`)).status, 404, "unknown trees have no picture");
  });
});
