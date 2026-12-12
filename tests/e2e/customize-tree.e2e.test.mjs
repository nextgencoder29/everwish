/**
 * End-to-end tree customization editor: decorate, position, layer, switch
 * design/background/options, preview, save, reload, restore history, discard,
 * concurrent edits, and access control, in a real browser against the
 * production build and the local Supabase stack.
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

/** A registered user with a published tree (built through the real publish_tree RPC). */
async function ownerWithTree(starter = ["bauble-red", "bauble-gold"]) {
  const email = `editor-${uid()}@everwish.test`;
  const user = await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  const username = `ed_${uid()}`.slice(0, 20);
  const [tree] = await rest("/rest/v1/rpc/publish_tree", {
    method: "POST", key: PUBLISHABLE, token: session.access_token,
    body: {
      p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Ivy", p_owner_name: "Ivy",
      p_title: "Ivy's tree", p_template_id: "snowy-pine", p_background_id: "starry-forest", p_music_track_id: null,
      p_lights_enabled: true, p_starter_decorations: starter,
    },
  });
  return { id: user.id, email, username, slug: tree.slug, treeId: tree.tree_id, path: `/tree/${username}/${tree.slug}` };
}

const customizationOf = async (treeId) =>
  (await rest(`/rest/v1/tree_customizations?tree_id=eq.${treeId}&select=background_id,light_style,snowfall,lights_enabled,version`))[0];
const placementsOf = (treeId) =>
  rest(`/rest/v1/tree_decorations?tree_id=eq.${treeId}&select=decoration_id,x,y,scale,rotation,layer,z&order=layer.asc,z.asc`);
const templateOf = async (treeId) => (await rest(`/rest/v1/trees?id=eq.${treeId}&select=template_id`))[0].template_id;

let browser;
let ornament; // a catalog ornament { id, name }
let otherDesign; // a design other than the starter one { id, name }
let otherBackground;
before(async () => {
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  [ornament] = await rest("/rest/v1/decorations?kind=eq.ornament&is_active=eq.true&select=id,name&order=sort_order&limit=1");
  [otherDesign] = await rest("/rest/v1/tree_templates?is_active=eq.true&id=neq.snowy-pine&category=eq.classic&select=id,name&order=sort_order&limit=1");
  [otherBackground] = await rest("/rest/v1/backgrounds?is_active=eq.true&id=neq.starry-forest&select=id,name&order=sort_order&limit=1");
});
after(async () => browser?.close());

async function signIn(email, next, viewport = { width: 1280, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.goto(`${BASE}/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${BASE}${next}`);
  return { context, page };
}

/** Next keeps previously visited routes mounted (hidden); only query what is on screen. */
const visible = (page, testId) => page.locator(`[data-testid="${testId}"]:visible`);
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const status = (page) => page.getByTestId("editor-status");
const ornaments = (page) => page.getByTestId("editable-ornament");
const tab = (page, name) => page.getByRole("tab", { name }).click();
const saveAndWait = async (page) => {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await status(page).getByText("All changes saved").waitFor();
};
const leftTop = (loc) => loc.evaluate((el) => [parseFloat(el.style.left), parseFloat(el.style.top)]);

describe("tree customization editor", () => {
  test("only the owner can open the editor", async () => {
    const owner = await ownerWithTree();
    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto(`${BASE}/t/${owner.slug}/edit`);
    assert.equal(new URL(gp.url()).pathname, "/sign-in", "signed-out visitors must sign in");
    await gp.goto(`${BASE}/t/${owner.slug}`);
    assert.equal(await gp.getByRole("link", { name: "Customize" }).count(), 0, "no Customize link for visitors");
    await guest.close();

    const stranger = await ownerWithTree([]);
    const { context, page } = await signIn(stranger.email, `/t/${stranger.slug}/edit`);
    await page.goto(`${BASE}/t/${owner.slug}/edit`);
    await page.waitForURL(`${BASE}${owner.path}`); // sent to the public tree instead
    assert.equal(await page.getByTestId("editor-status").count(), 0, "another user's editor is not reachable");
    await context.close();
  });

  test("decorate, position, layer, customize, preview, save, reload and see it live", async () => {
    const owner = await ownerWithTree();
    const { context, page } = await signIn(owner.email, owner.path);

    // Open the editor from the public page
    await page.getByRole("link", { name: "Customize" }).click();
    await page.waitForURL(`${BASE}/t/${owner.slug}/edit`);
    await visible(page, "tree-stage").waitFor();
    assert.equal(await ornaments(page).count(), 2, "starter decorations loaded");
    await status(page).getByText("All changes saved").waitFor();

    // Add a decoration: it lands on a free spot and is selected
    await page.getByRole("button", { name: `Add ${ornament.name}` }).click();
    assert.equal(await ornaments(page).count(), 3);
    assert.equal(await page.getByTestId("decoration-total").innerText(), "3/40");
    await page.getByTestId("placement-inspector").waitFor();
    await status(page).getByText("Unsaved changes").waitFor();

    // Drag it to a new place on the branches
    // Pin by uid: the DOM order changes when an ornament moves to the back layer.
    const added = page.locator(`[data-uid="${await ornaments(page).nth(2).getAttribute("data-uid")}"]`);
    const before = await leftTop(added);
    const box = await added.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 50, { steps: 10 });
    await page.getByTestId("placement-area").waitFor(); // the allowed area is shown while dragging
    await shot(page, "c1-dragging");
    await page.mouse.up();
    const moved = await leftTop(added);
    assert.ok(moved[0] > before[0] && moved[1] > before[1], `moved ${before} → ${moved}`);

    // Keyboard nudge, size, rotation and layer
    await added.focus();
    await page.keyboard.press("ArrowLeft");
    assert.ok((await leftTop(added))[0] < moved[0], "arrow keys nudge");
    await page.getByLabel("Size").fill("150");
    await page.getByLabel("Rotation").fill("-30");
    assert.equal(await page.getByTestId("inspector-size").innerText(), "150%");
    assert.equal(await page.getByTestId("inspector-rotation").innerText(), "-30°");
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await page.getByTestId("inspector-rotation").innerText(), "0°", "each slider change is one undo step");
    await page.getByRole("button", { name: "Redo" }).click();
    await page.getByRole("button", { name: "Behind tree" }).click();
    assert.equal(await added.getAttribute("data-layer"), "back");

    // Undo / redo the layer change
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await added.getAttribute("data-layer"), "front");
    await page.getByRole("button", { name: "Redo" }).click();
    assert.equal(await page.locator('[data-testid="editable-ornament"][data-layer="back"]').count(), 1);

    // Topper goes to the tip
    await page.getByRole("button", { name: "Add Gold Star" }).click();
    assert.equal(await page.locator('[data-testid="editable-ornament"][data-decoration="star-gold"]').count(), 1);

    // Tree design: every decoration is re-fitted onto the new tree
    await tab(page, "Tree");
    await page.locator(`input[name="templateId"][value="${otherDesign.id}"]`).check({ force: true });
    await page.locator(`[data-testid="tree-scene"][data-template="${otherDesign.id}"]:visible`).waitFor();
    assert.equal(await ornaments(page).count(), 4, "decorations kept when switching design");

    // Background and options
    await tab(page, "Background");
    await page.locator(`input[name="backgroundId"][value="${otherBackground.id}"]`).check({ force: true });
    await tab(page, "Lights & music");
    await page.getByRole("radio", { name: "Icy" }).click();
    await page.getByRole("button", { name: "Snowfall off" }).click();
    const scene = visible(page, "tree-scene");
    assert.equal(await scene.getAttribute("data-background"), otherBackground.id);
    assert.equal(await scene.getAttribute("data-lights"), "icy");
    await visible(page, "snowfall").waitFor();
    await shot(page, "c2-editing");

    // Preview shows the tree exactly as visitors will see it (no editing handles)
    await page.getByRole("button", { name: "Preview" }).click();
    await page.getByTestId("editor-preview").waitFor();
    assert.equal(await ornaments(page).count(), 0);
    assert.equal(await page.getByTestId("editor-preview").getByTestId("scene-ornament").count(), 4);
    await shot(page, "c3-preview");
    await page.getByRole("button", { name: "Exit preview" }).click();

    // Save → stored in PostgreSQL
    await saveAndWait(page);
    assert.equal(await templateOf(owner.treeId), otherDesign.id);
    const custom = await customizationOf(owner.treeId);
    assert.deepEqual(
      [custom.background_id, custom.light_style, custom.snowfall, custom.version],
      [otherBackground.id, "icy", true, 2],
    );
    const placements = await placementsOf(owner.treeId);
    assert.equal(placements.length, 4);
    const back = placements.filter((p) => p.layer === "back");
    assert.deepEqual(back.map((p) => [p.decoration_id, Number(p.scale), p.rotation]), [[ornament.id, 1.5, -30]]);

    // Reload restores the saved configuration
    await page.reload();
    await visible(page, "tree-stage").waitFor();
    assert.equal(await ornaments(page).count(), 4);
    assert.equal(await visible(page, "tree-scene").getAttribute("data-template"), otherDesign.id);
    assert.equal(await page.locator('[data-testid="editable-ornament"][data-layer="back"]').count(), 1);
    await status(page).getByText("All changes saved").waitFor();

    // The public page renders the saved configuration for signed-out visitors
    const guest = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    const gp = await guest.newPage();
    await gp.goto(`${BASE}/t/${owner.slug}`);
    const pub = gp.getByTestId("tree-scene");
    assert.equal(await pub.getAttribute("data-template"), otherDesign.id);
    assert.equal(await pub.getAttribute("data-background"), otherBackground.id);
    assert.equal(await pub.getAttribute("data-lights"), "icy");
    assert.equal(await gp.getByTestId("scene-ornament").count(), 4);
    assert.equal(await gp.locator('[data-testid="scene-ornament"][data-layer="back"]').count(), 1);
    await gp.getByTestId("snowfall").waitFor();
    await shot(gp, "c4-public");
    await guest.close();
    await context.close();
  });

  test("history restore, discard, and edits from two tabs", async () => {
    const owner = await ownerWithTree(["bauble-red"]);
    const { context, page } = await signIn(owner.email, `/t/${owner.slug}/edit`);
    await visible(page, "tree-stage").waitFor();

    // v2: remove everything and save
    await page.getByRole("button", { name: "Remove all" }).click();
    await saveAndWait(page);
    assert.equal((await placementsOf(owner.treeId)).length, 0);

    // Discard throws away unsaved work
    await page.getByRole("button", { name: `Add ${ornament.name}` }).click();
    await page.getByRole("button", { name: "Discard changes" }).click();
    assert.equal(await ornaments(page).count(), 0);
    await status(page).getByText("All changes saved").waitFor();

    // Restore version 1 from history, then save it as v3
    await tab(page, "History");
    const list = page.getByTestId("history-list");
    await list.getByText("Version 2").waitFor();
    await page.getByRole("button", { name: "Load version 1" }).click();
    await page.locator('[data-testid="editable-ornament"][data-decoration="bauble-red"]').waitFor();
    await shot(page, "c5-history");
    await saveAndWait(page);
    assert.deepEqual((await placementsOf(owner.treeId)).map((p) => p.decoration_id), ["bauble-red"]);
    assert.equal((await customizationOf(owner.treeId)).version, 3);

    // A second tab saves first; the stale tab is warned instead of overwriting
    const other = await context.newPage();
    await other.goto(`${BASE}/t/${owner.slug}/edit`);
    await visible(other, "tree-stage").waitFor();
    await tab(other, "Lights & music");
    await other.getByRole("radio", { name: "Golden" }).click();
    await saveAndWait(other);

    await tab(page, "Lights & music");
    await page.getByRole("button", { name: "Snowfall off" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByTestId("editor-notice").getByRole("button", { name: "Save mine anyway" }).waitFor();
    assert.equal((await customizationOf(owner.treeId)).light_style, "golden", "nothing overwritten yet");

    await page.getByRole("button", { name: "Load latest (discard mine)" }).click();
    await page.getByRole("radio", { name: "Golden", checked: true }).waitFor();
    await page.getByRole("button", { name: "Snowfall off" }).click();
    await saveAndWait(page);
    const final = await customizationOf(owner.treeId);
    assert.deepEqual([final.light_style, final.snowfall, final.version], ["golden", true, 5]);
    await context.close();
  });
  test("rename a published tree from the Name tab", async () => {
    const owner = await ownerWithTree(["bauble-red"]);
    const { context, page } = await signIn(owner.email, `/t/${owner.slug}/edit`);
    await visible(page, "tree-stage").waitFor();
    await tab(page, "Name");
    const title = page.getByLabel("Tree title");
    const name = page.getByLabel("Name on your tree");
    assert.equal(await title.inputValue(), "Ivy's tree");
    assert.equal(await name.inputValue(), "Ivy");
    const saveName = page.getByTestId("rename-save");
    assert.ok(await saveName.isDisabled(), "nothing to save until something changes");

    await title.fill("   ");
    assert.ok(await saveName.isDisabled(), "a blank title can't be saved");
    await title.fill("  Holly's wishing tree  ");
    await name.fill("Holly");
    await shot(page, "rename-tab");
    await saveName.click();
    await page.getByTestId("rename-saved").waitFor();
    const [row] = await rest(`/rest/v1/trees?id=eq.${owner.treeId}&select=title,owner_name,slug`);
    assert.deepEqual(row, { title: "Holly's wishing tree", owner_name: "Holly", slug: owner.slug }, "trimmed, and the link is unchanged");
    assert.ok(await saveName.isDisabled(), "saved values become the new baseline");
    await status(page).getByText("All changes saved").waitFor(); // renaming doesn't dirty the layout

    await page.goto(`${BASE}${owner.path}`);
    await page.getByText("Holly's wishing tree").first().waitFor();
    await context.close();
  });
  test("red heart: an ornament and a tree topper", async () => {
    const owner = await ownerWithTree([]);
    const { context, page } = await signIn(owner.email, `/t/${owner.slug}/edit`);
    await visible(page, "tree-stage").waitFor();
    await page.getByRole("button", { name: "Add Red Heart", exact: true }).click();
    await page.getByRole("button", { name: "Add Red Heart topper", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Add Pink Heart", exact: true }).count(), 1, "the original heart is now Pink Heart");
    await page.getByRole("button", { name: "Preview" }).click();
    await shot(page, "red-heart");
    await page.getByRole("button", { name: "Exit preview" }).click();
    await saveAndWait(page);
    const placed = await placementsOf(owner.treeId);
    assert.deepEqual(placed.map((p) => p.decoration_id).sort(), ["heart-red", "heart-red-topper"]);
    const topper = placed.find((p) => p.decoration_id === "heart-red-topper");
    const heart = placed.find((p) => p.decoration_id === "heart-red");
    assert.ok(topper.y < heart.y && topper.y < 20, `the topper sits at the tip (y=${topper.y})`);

    // HD artwork is served
    const res = await page.request.get(`${BASE}/assets/ornaments-hd/heart-red.png`);
    assert.equal(res.status(), 200);
    await context.close();
  });
});
