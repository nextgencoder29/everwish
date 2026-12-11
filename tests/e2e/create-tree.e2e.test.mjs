/**
 * End-to-end tree creation wizard: all 7 steps in a real browser against the
 * production build and the local Supabase stack.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { SECRET } from "../support/local-env.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SUPABASE = "http://127.0.0.1:54321";
const PASSWORD = "snowfall2026";
const SHOTS = process.env.E2E_SCREENSHOTS; // optional folder for step screenshots

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rest(path, { method = "GET", body } = {}) {
  const res = await fetch(`${SUPABASE}${path}`, {
    method,
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${path}: ${text}`);
  return json;
}

async function createUser(name) {
  const email = `wizard-${uid()}@everwish.test`;
  const user = await rest("/auth/v1/admin/users", {
    method: "POST",
    body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } },
  });
  return { id: user.id, email };
}

const setUsername = (id, username) => rest(`/rest/v1/profiles?id=eq.${id}`, { method: "PATCH", body: { username } });
const treesOf = (id) => rest(`/rest/v1/trees?owner_id=eq.${id}&select=*`);
const customizationOf = (treeId) => rest(`/rest/v1/tree_customizations?tree_id=eq.${treeId}&select=*`);
const placementsOf = (treeId) =>
  rest(`/rest/v1/tree_decorations?tree_id=eq.${treeId}&select=decoration_id,x,y,scale,layer,z&order=z.asc`);
const draftOf = (id) => rest(`/rest/v1/tree_drafts?user_id=eq.${id}&select=step,data`);
const profileOf = (id) => rest(`/rest/v1/profiles?id=eq.${id}&select=username,display_name`);

let browser;
before(async () => {
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
after(async () => browser?.close());

async function signedInPage(email, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.goto(`${BASE}/sign-in?next=/create`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${BASE}/create`);
  return { context, page };
}

const stepLabel = (page) => page.getByTestId("current-step-label");
/** Waits until the wizard shows the given step (navigation is asynchronous). */
const atStep = (page, label) =>
  page.locator('[data-testid="current-step-label"]', { hasText: new RegExp(`^${label}$`) }).waitFor();
const next = (page) => page.getByRole("button", { name: /^(Next|Looks good)$/ }).click();
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

async function waitForSaved(page) {
  await page.getByTestId("save-status").getByText("Progress saved").waitFor();
}

describe("tree creation wizard", () => {
  test("signed-out visitors are sent to sign in and come back to /create", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${BASE}/create`);
    const url = new URL(page.url());
    assert.equal(url.pathname, "/sign-in");
    assert.equal(url.searchParams.get("next"), "/create");
    await context.close();
  });

  test("full flow: validate, take-username suggestions, save & resume, preview, publish, public URL", async () => {
    const owner = await createUser("Holly Winter");
    const rival = await createUser("Rival");
    const taken = `holly_${uid()}`.slice(0, 20);
    await setUsername(rival.id, taken);

    const { context, page } = await signedInPage(owner.email);

    // ── Step 1: details (validation) ───────────────────────────────────────
    await atStep(page, "Your details");
    await assert.ok(await page.getByRole("button", { name: "Back" }).isDisabled());
    await page.getByLabel("Your name").fill("");
    await next(page);
    await page.getByText(/tell us your name/i).first().waitFor();
    assert.equal(await stepLabel(page).textContent(), "Your details", "stays on step 1 when invalid");
    await page.getByLabel("Your name").fill("Holly Winter");
    await page.getByLabel("Name on your tree").fill("Holly");
    await shot(page, "1-details");
    await next(page);

    // ── Step 2: username (taken → suggestions → available) ──────────────────
    await atStep(page, "Username");
    const username = page.getByLabel("Username", { exact: true });
    assert.equal(await username.inputValue(), "holly_winter", "prefilled from the name");
    await username.fill(taken.toUpperCase());
    assert.equal(await username.inputValue(), taken, "lower-cased while typing");
    await page.getByText(/is taken/i).first().waitFor();
    const suggestion = page.getByRole("button", { name: /^@/ }).first();
    await suggestion.waitFor();
    await next(page);
    await page.waitForTimeout(1000); // give the (async) availability re-check time to run
    assert.equal(await stepLabel(page).textContent(), "Username", "can't continue with a taken name");
    await username.fill("admin");
    await page.getByText(/reserved/i).first().waitFor();
    const mine = `holly_${uid()}`.slice(0, 20);
    await username.fill(mine);
    await page.getByTestId("username-status").getByText(`@${mine} is available`).waitFor();
    await shot(page, "2-username");
    await next(page);

    // ── Step 3: tree design ────────────────────────────────────────────────
    await atStep(page, "Tree design");
    await next(page);
    await page.getByText(/choose a tree/i).first().waitFor();
    assert.equal(await page.getByRole("button", { name: "Themed styles" }).count(), 0, "no empty collection tabs");
    await page.getByRole("radio", { name: "Golden Luxe" }).check({ force: true });
    await page.getByText(/choose a tree/i).waitFor({ state: "detached" }); // error clears on selection
    await page.getByRole("complementary", { name: "Live preview" }).getByRole("img", { name: "Golden Luxe tree" }).waitFor();
    await shot(page, "3-design");
    await next(page);

    // ── Step 4: customize ──────────────────────────────────────────────────
    await atStep(page, "Customize");
    const title = page.getByLabel("Tree title");
    assert.equal(await title.inputValue(), "Holly's tree", "title defaults from the owner name");
    await title.fill("");
    await next(page);
    await page.getByText(/give your tree a title/i).first().waitFor();
    await title.fill("Holly's Wish Tree");
    await page.getByRole("button", { name: "Lights on" }).click();
    await page.getByRole("button", { name: "Lights off" }).waitFor();
    assert.equal(await page.getByTestId("tree-light").count(), 0, "lights hidden in the live preview");
    await page.getByRole("button", { name: "Lights off" }).click();
    assert.ok((await page.getByTestId("tree-light").count()) > 0);
    await page.getByRole("radio", { name: "No music" }).check();
    // No date to pick: every tree opens its wishes on Christmas Day
    assert.match(await page.getByTestId("opening-day").innerText(), /Christmas Day, 25 December/);
    assert.equal(await page.locator('input[type="date"]').count(), 0);
    await shot(page, "4-customize");

    // ── Save progress → reload → resumes at step 4 with the same values ─────
    await waitForSaved(page);
    const [saved] = await draftOf(owner.id);
    assert.equal(saved.step, 4);
    assert.equal(saved.data.values.templateId, "golden-luxe");
    await page.reload();
    await page.getByText("Welcome back! We restored your saved progress.").waitFor();
    await atStep(page, "Customize");
    assert.equal(await page.getByLabel("Tree title").inputValue(), "Holly's Wish Tree");
    assert.ok(await page.getByRole("radio", { name: "No music" }).isChecked());

    // Back navigation keeps values
    await page.getByRole("button", { name: "Back" }).click();
    await atStep(page, "Tree design");
    assert.ok(await page.getByRole("radio", { name: "Golden Luxe" }).isChecked());
    await next(page);

    // Preview modal (mobile-sized viewport shows the button)
    await atStep(page, "Customize");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Tree preview" });
    await dialog.getByTestId("scene-title").getByText("Holly's Wish Tree").waitFor();
    await shot(page, "5-preview-modal-mobile");
    await dialog.getByRole("button", { name: "Close preview" }).click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await next(page);

    // ── Step 5: decorate with the same workspace as the editor ────────────
    await atStep(page, "Decorate");
    await next(page);
    await page.getByRole("alert").filter({ hasText: "Add at least one decoration" }).waitFor();
    await atStep(page, "Decorate"); // nothing placed yet: stays here
    const placed = page.getByTestId("editable-ornament");
    for (const i of [0, 1, 2]) await page.getByRole("button", { name: /^Add / }).nth(i).click();
    assert.equal(await placed.count(), 3);
    assert.equal(await page.getByTestId("decoration-total").textContent(), "3/40");
    const chosen = await placed.evaluateAll((els) => els.map((e) => e.dataset.decoration));
    // Select the first one: move it, make it bigger, hang it behind the tree
    const first = placed.first();
    await first.click();
    await page.getByTestId("inspector-size").waitFor();
    const before = await first.evaluate((e) => e.style.left);
    for (let i = 0; i < 3; i++) await first.press("ArrowRight");
    await first.press("+");
    await first.press("+");
    assert.notEqual(await first.evaluate((e) => e.style.left), before, "nudged");
    const size = await page.getByTestId("inspector-size").textContent();
    await page.getByRole("button", { name: "Behind tree" }).click();
    assert.equal(await page.locator('[data-testid="editable-ornament"][data-layer="back"]').count(), 1);
    // Background from its tab
    await page.getByRole("tab", { name: "Background" }).click();
    const backgrounds = page.getByRole("radiogroup", { name: "Background" }).getByRole("radio");
    await backgrounds.nth(2).check({ force: true });
    const backgroundId = await backgrounds.nth(2).getAttribute("value");
    await shot(page, "5-decorate");

    // The layout is saved with the draft: a reload brings it back exactly
    await waitForSaved(page);
    const [withLayout] = await draftOf(owner.id);
    assert.equal(withLayout.data.values.customConfig.decorations.length, 3, "the draft holds the layout");
    await page.reload();
    await page.getByText("Welcome back! We restored your saved progress.").waitFor();
    await atStep(page, "Decorate");
    assert.equal(await placed.count(), 3);
    assert.equal(await page.locator('[data-testid="editable-ornament"][data-layer="back"]').count(), 1);
    await next(page);

    // ── Step 6: preview & edit links ───────────────────────────────────────
    await atStep(page, "Preview");
    assert.equal(await page.getByTestId("summary-Username").textContent(), `@${mine}`);
    assert.equal(await page.getByTestId("summary-Tree design").textContent(), "Golden Luxe");
    assert.equal(await page.getByTestId("summary-Music").textContent(), "No music");
    assert.equal(await page.getByTestId("summary-Lights").textContent(), "On");
    assert.match(await page.getByTestId("summary-Decorations").textContent(), /^3 decorations: /);
    await shot(page, "6-preview");
    await page.getByRole("button", { name: "Edit title" }).click();
    await atStep(page, "Customize");
    await page.getByRole("button", { name: /Step 6: Preview/ }).click();
    await atStep(page, "Preview");
    await next(page);

    // ── Step 7: publish (double click must not create two trees) ──────────
    await atStep(page, "Publish");
    await shot(page, "7-publish");
    const publish = page.getByRole("button", { name: "Publish My Tree" });
    await publish.dblclick();
    await page.getByTestId("published-heading").waitFor();
    const url = await page.getByTestId("tree-url").inputValue();
    assert.match(url, new RegExp(`^http://localhost:3000/tree/${mine}/[A-Za-z0-9]{8}$`));
    if (SHOTS) await page.waitForTimeout(600); // let the entrance animation finish
    await shot(page, "8-published");

    // ── Database holds exactly one tree with the full configuration ────────
    const trees = await treesOf(owner.id);
    assert.equal(trees.length, 1, "idempotent publish");
    const [tree] = trees;
    assert.equal(tree.title, "Holly's Wish Tree");
    assert.equal(tree.owner_name, "Holly");
    assert.equal(tree.template_id, "golden-luxe");
    assert.equal("reveal_at" in tree, false, "no per-tree reveal date");
    const [custom] = await customizationOf(tree.id);
    assert.equal(custom.background_id, backgroundId);
    assert.equal(custom.music_track_id, null);
    assert.equal(custom.lights_enabled, true);
    assert.equal(custom.version, 2, "published, then step 5's layout stored as the first edit");
    const placements = await placementsOf(tree.id);
    assert.deepEqual(placements.map((p) => p.decoration_id).sort(), [...chosen].sort(), "the decorations placed in step 5");
    const behind = placements.filter((p) => p.layer === "back");
    assert.equal(behind.length, 1, "the one hung behind the tree stays behind");
    assert.equal(`${Math.round(behind[0].scale * 100)}%`, size, "at the size chosen in step 5");
    const [profile] = await profileOf(owner.id);
    assert.equal(profile.username, mine);
    assert.equal(profile.display_name, "Holly Winter");
    assert.equal((await draftOf(owner.id)).length, 0, "draft removed after publishing");
    assert.ok(url.endsWith(`/tree/${mine}/${tree.slug}`), "the shared link is the canonical /tree/{username}/{tree} URL");

    // ── Public URL works for a signed-out guest with the saved config ──────
    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto(url);
    await gp.getByTestId("scene-title").getByText("Holly's Wish Tree").waitFor();
    const config = gp.getByTestId("tree-config");
    assert.equal(await config.getAttribute("data-template"), "golden-luxe");
    assert.equal(await config.getAttribute("data-background"), backgroundId);
    assert.deepEqual((await config.getAttribute("data-decorations")).split(",").sort(), [...chosen].sort());
    assert.equal(await gp.getByTestId("scene-ornament").count(), 3);
    assert.ok(await gp.getByText(`by @${mine}`).isVisible());
    assert.equal(await gp.getByTestId("owner-badge").count(), 0);
    await guest.close();

    // Owner sees it in My Trees; a new wizard starts fresh with the username kept
    await page.goto(`${BASE}/me`);
    await page.getByTestId("my-trees").getByText("Holly's Wish Tree").waitFor();
    await page.getByTestId("create-tree-link").click();
    await page.waitForURL(`${BASE}/create`);
    await atStep(page, "Your details");
    assert.equal(await page.getByText("Welcome back!").count(), 0);
    await context.close();
  });

  test("Start over discards saved progress", async () => {
    const owner = await createUser("Ivy");
    const { context, page } = await signedInPage(owner.email);
    await page.getByLabel("Name on your tree").fill("Ivy");
    await next(page);
    await waitForSaved(page);
    assert.equal((await draftOf(owner.id)).length, 1);
    await page.reload();
    await page.getByRole("button", { name: "Start over" }).click();
    await atStep(page, "Your details");
    assert.equal(await page.getByLabel("Name on your tree").inputValue(), "");
    await assert.doesNotReject(async () => {
      for (let i = 0; i < 20 && (await draftOf(owner.id)).length; i++) await new Promise((r) => setTimeout(r, 150));
    });
    assert.equal((await draftOf(owner.id)).length, 0);
    await context.close();
  });

  test("username taken at publish time sends the user back to step 2", async () => {
    const owner = await createUser("Juniper");
    const thief = await createUser("Thief");
    const { context, page } = await signedInPage(owner.email);
    await page.getByLabel("Name on your tree").fill("June");
    await next(page);
    const handle = `june_${uid()}`.slice(0, 20);
    await page.getByLabel("Username", { exact: true }).fill(handle);
    await page.getByTestId("username-status").getByText("is available").waitFor();
    await next(page);
    await page.getByRole("radio", { name: "Snowy Pine" }).check({ force: true });
    await next(page);
    await next(page);
    await page.getByRole("button", { name: /^Add / }).first().click();
    await next(page);
    await next(page);
    await setUsername(thief.id, handle); // someone grabs it meanwhile
    await page.getByRole("button", { name: "Publish My Tree" }).click();
    await page.getByText("Someone just took that username").first().waitFor();
    await atStep(page, "Username");
    assert.equal((await treesOf(owner.id)).length, 0);
    await context.close();
  });
});
