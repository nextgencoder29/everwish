/**
 * Customization engine over the real REST API: load, save, conflicts, history,
 * restore and access, plus a cross-check that every layout the TypeScript
 * editor can produce is accepted by the database for every tree design.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { geometrySchema, treeConfigSchema } from "@/features/trees/engine/config";
import { createEditorReducer, initEditor, toConfig } from "@/features/trees/engine/editor-state";
import type { DecorationAsset, TreeConfig, TreeDesign } from "@/features/trees/engine/types";
import { PASSWORD, adminClient, anonClient, uniqueEmail } from "../support/local";

type Client = SupabaseClient<Database>;

async function registeredUser(name: string): Promise<Client> {
  const email = uniqueEmail(name);
  const { error } = await adminClient().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password: PASSWORD });
  return client;
}

async function publishedTree(client: Client, decorations: string[] = []): Promise<string> {
  const { data, error } = await client.rpc("publish_tree", {
    p_request_id: crypto.randomUUID(),
    p_username: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    p_display_name: "Cy", p_owner_name: "Cy", p_title: "Cy's tree",
    p_template_id: "snowy-pine", p_background_id: "starry-forest", p_music_track_id: "everwish-theme",
    p_lights_enabled: true, p_starter_decorations: decorations,
  }).single();
  if (error) throw error;
  return data!.slug;
}

const current = async (c: Client, slug: string) => {
  const { data, error } = await c.rpc("get_tree_customization", { p_slug: slug }).single();
  if (error) throw error;
  return { version: data!.version, config: treeConfigSchema.parse(data!.config) };
};

let designs: TreeDesign[];
let decorations: Map<string, DecorationAsset>;
beforeAll(async () => {
  const db = anonClient();
  const t = await db.from("tree_templates").select("id, name, image_path, category, geometry").eq("is_active", true);
  designs = (t.data ?? []).map((r) => ({
    id: r.id, name: r.name, image: r.image_path, category: r.category as TreeDesign["category"], geometry: geometrySchema.parse(r.geometry),
  }));
  const d = await db.from("decorations").select("id, name, image_path, kind, default_scale").eq("is_active", true);
  decorations = new Map((d.data ?? []).map((r) => [r.id, {
    id: r.id, name: r.name, image: r.image_path, kind: r.kind as DecorationAsset["kind"], defaultScale: Number(r.default_scale),
  }]));
});

describe("customization engine (REST)", () => {
  it("loads, saves, rejects stale saves, and the public page renders the saved config", async () => {
    const owner = await registeredUser("decorator");
    const slug = await publishedTree(owner, ["bauble-red"]);
    const { version, config } = await current(owner, slug);
    expect(version).toBe(1);
    expect(config.decorations.map((d) => d.decorationId)).toEqual(["bauble-red"]);

    const next: TreeConfig = { ...config, backgroundId: "aurora-sky", lightStyle: "multicolor", snowfall: true };
    const saved = await owner.rpc("save_tree_customization", { p_slug: slug, p_expected_version: 1, p_config: next }).single();
    expect(saved.error).toBeNull();
    expect(saved.data!.version).toBe(2);

    const stale = await owner.rpc("save_tree_customization", { p_slug: slug, p_expected_version: 1, p_config: config });
    expect(stale.error?.message).toBe("VERSION_CONFLICT");

    const pub = (await anonClient().rpc("get_public_tree", { p_slug: slug }).single()).data!;
    expect(pub.config).toMatchObject({ backgroundId: "aurora-sky", lightStyle: "multicolor", snowfall: true });
  });

  it("restores an earlier version from history", async () => {
    const owner = await registeredUser("restorer");
    const slug = await publishedTree(owner, ["bauble-red", "bauble-gold"]);
    const v1 = (await current(owner, slug)).config;
    await owner.rpc("save_tree_customization", { p_slug: slug, p_expected_version: 1, p_config: { ...v1, decorations: [] } });

    const history = (await owner.rpc("get_tree_customization_history", { p_slug: slug })).data!;
    expect(history.map((h) => [h.version, h.decoration_count])).toEqual([[2, 0], [1, 2]]);
    const old = (await owner.rpc("get_tree_customization_version", { p_slug: slug, p_version: 1 })).data;
    const restored = await owner.rpc("save_tree_customization", { p_slug: slug, p_expected_version: 2, p_config: old! }).single();
    expect(restored.data!.version).toBe(3);
    expect((await current(owner, slug)).config).toEqual(v1);
  });

  it("only the owner can read or change a tree's customization", async () => {
    const owner = await registeredUser("keeper");
    const other = await registeredUser("intruder");
    const slug = await publishedTree(owner, ["bauble-red"]);
    const { config } = await current(owner, slug);

    expect((await other.rpc("get_tree_customization", { p_slug: slug })).error?.message).toBe("TREE_NOT_FOUND");
    expect((await other.rpc("save_tree_customization", { p_slug: slug, p_expected_version: 1, p_config: config })).error?.message)
      .toBe("TREE_NOT_FOUND");
    expect((await other.from("tree_decorations").select("id")).data).toEqual([]);
    expect((await anonClient().rpc("get_tree_customization", { p_slug: slug })).error).not.toBeNull();
    expect((await owner.from("tree_decorations").delete().neq("decoration_id", "")).error).not.toBeNull();
    expect((await owner.from("tree_customization_versions").select("*")).error).not.toBeNull();
  });

  it("every design accepts a full layout built by the TypeScript editor", async () => {
    const owner = await registeredUser("allshapes");
    const slug = await publishedTree(owner);
    const reducer = createEditorReducer({ designs: new Map(designs.map((d) => [d.id, d])), decorations });
    const ornaments = [...decorations.values()].filter((d) => d.kind === "ornament").map((d) => d.id);
    const topper = [...decorations.values()].find((d) => d.kind === "topper")!.id;
    let { version, config } = await current(owner, slug);

    expect(designs.length).toBeGreaterThan(1);
    for (const design of designs) {
      // Start from the previous layout, switch design (re-fit), add up to the limit and a topper.
      let s = reducer(initEditor(config), { type: "design", templateId: design.id });
      for (let i = 0; i < 20; i++) s = reducer(s, { type: "add", decorationId: ornaments[i % ornaments.length] });
      s = reducer(s, { type: "add", decorationId: topper });
      const uid = s.doc.decorations[0].uid;
      s = reducer(s, { type: "layer", uid, layer: "back" });
      s = reducer(s, { type: "move", uid, x: 0, y: 100 }); // dragged off the tree: must be clamped back on

      const next = toConfig(s.doc);
      const { data, error } = await owner.rpc("save_tree_customization", { p_slug: slug, p_expected_version: version, p_config: next }).single();
      expect(error?.message, `design ${design.id}`).toBeUndefined();
      version = data!.version;
      config = (await current(owner, slug)).config;
      expect(config.templateId).toBe(design.id);
      expect(config.decorations).toHaveLength(Math.min(next.decorations.length, 40));
    }
  });
});
