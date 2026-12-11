/**
 * Tree creation wizard over the real REST API: username checks, drafts and
 * publishing, as real (registered, guest and signed-out) users.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { PASSWORD, adminClient, anonClient, uniqueEmail } from "../support/local";

type Client = SupabaseClient<Database>;

async function registeredUser(name: string): Promise<{ client: Client; id: string }> {
  const email = uniqueEmail(name);
  const { data, error } = await adminClient().auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name },
  });
  if (error) throw error;
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password: PASSWORD });
  return { client, id: data.user.id };
}

const handle = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 20);

const publishArgs = (overrides: Partial<Database["public"]["Functions"]["publish_tree"]["Args"]> = {}) => ({
  p_request_id: crypto.randomUUID(),
  p_username: handle("pub"),
  p_display_name: "Pat",
  p_owner_name: "Pat",
  p_title: "Pat's tree",
  p_template_id: "snowy-pine",
  p_background_id: "starry-forest",
  p_music_track_id: "everwish-theme",
  p_lights_enabled: false,
  p_starter_decorations: [] as string[],
  ...overrides,
});

let decorationIds: string[];
beforeAll(async () => {
  const { data } = await anonClient().from("decorations").select("id").order("sort_order").limit(3);
  decorationIds = (data ?? []).map((d) => d.id);
});

describe("check_username", () => {
  it("reports available, invalid, reserved and taken names", async () => {
    const a = await registeredUser("checker");
    const b = await registeredUser("holder");
    const name = handle("held");
    await adminClient().from("profiles").update({ username: name }).eq("id", b.id);

    const check = async (u: string) => (await a.client.rpc("check_username", { p_username: u }).single()).data!;
    expect(await check(handle("free"))).toMatchObject({ available: true, reason: null });
    expect(await check("A")).toMatchObject({ available: false, reason: "USERNAME_INVALID" });
    expect(await check("admin")).toMatchObject({ available: false, reason: "USERNAME_RESERVED" });
    expect(await check(name.toUpperCase())).toMatchObject({ username: name, available: false, reason: "USERNAME_TAKEN" });
    // your own username counts as available
    expect((await b.client.rpc("check_username", { p_username: name }).single()).data).toMatchObject({ available: true });
  });

  it("is not callable by signed-out visitors", async () => {
    const { error } = await anonClient().rpc("check_username", { p_username: "anything" });
    expect(error).not.toBeNull();
  });
});

describe("tree_drafts", () => {
  it("the owner can save, read and delete only their own draft", async () => {
    const a = await registeredUser("drafter");
    const b = await registeredUser("snoop");
    const data = { requestId: crypto.randomUUID(), values: { ownerName: "Dee" } };
    const save = await a.client.from("tree_drafts").upsert({ user_id: a.id, step: 3, data }).select("step").single();
    expect(save.error).toBeNull();

    const theirs = await b.client.from("tree_drafts").select("*").eq("user_id", a.id);
    expect(theirs.data).toEqual([]);
    const forged = await b.client.from("tree_drafts").upsert({ user_id: a.id, step: 1, data: {} });
    expect(forged.error).not.toBeNull();

    expect((await a.client.from("tree_drafts").select("step").single()).data).toEqual({ step: 3 });
    await a.client.from("tree_drafts").delete().eq("user_id", a.id);
    expect((await a.client.from("tree_drafts").select("step")).data).toEqual([]);
  });

  it("guests cannot save drafts", async () => {
    const guest = anonClient();
    const { data } = await guest.auth.signInAnonymously();
    const { error } = await guest.from("tree_drafts").insert({ user_id: data.user!.id, step: 1, data: {} });
    expect(error).not.toBeNull();
  });
});

describe("publish_tree", () => {
  it("creates the tree with its full configuration and a unique public slug", async () => {
    const u = await registeredUser("publisher");
    const args = publishArgs({ p_starter_decorations: decorationIds, p_lights_enabled: false });
    const { data, error } = await u.client.rpc("publish_tree", args).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ created: true });
    expect(data!.slug).toMatch(/^[A-Za-z0-9]{8}$/);

    const pub = (await anonClient().rpc("get_public_tree", { p_slug: data!.slug }).single()).data!;
    expect(pub).toMatchObject({
      title: "Pat's tree",
      owner_name: "Pat",
      owner_username: args.p_username,
      template_id: "snowy-pine",
      background_id: "starry-forest",
      music_track_id: "everwish-theme",
      lights_enabled: false,
      is_owner: false,
    });
    expect(pub.config).toMatchObject({ templateId: "snowy-pine", backgroundId: "starry-forest", lightsEnabled: false });
    const placed = (pub.config as { decorations: { decorationId: string }[] }).decorations;
    expect(placed.map((d) => d.decorationId)).toEqual(decorationIds);
  });

  it("is idempotent per request id (double submit returns the same tree)", async () => {
    const u = await registeredUser("double");
    const args = publishArgs();
    const [first, second] = await Promise.all([
      u.client.rpc("publish_tree", args).single(),
      u.client.rpc("publish_tree", args).single(),
    ]);
    expect(first.data!.slug).toBe(second.data!.slug);
    expect([first.data!.created, second.data!.created].sort()).toEqual([false, true]);
    expect((await u.client.from("trees").select("id")).data).toHaveLength(1);
  });

  it("accepts no music", async () => {
    const u = await registeredUser("quiet");
    const { data, error } = await u.client
      .rpc("publish_tree", publishArgs({ p_music_track_id: null as unknown as string }))
      .single();
    expect(error).toBeNull();
    const pub = (await anonClient().rpc("get_public_tree", { p_slug: data!.slug }).single()).data!;
    expect(pub.music_track_id).toBeNull();
  });

  it.each([
    ["USERNAME_INVALID", { p_username: "A" }],
    ["USERNAME_RESERVED", { p_username: "admin" }],
    ["INVALID_TEMPLATE", { p_template_id: "nope" }],
    ["INVALID_BACKGROUND", { p_background_id: "nope" }],
    ["INVALID_MUSIC", { p_music_track_id: "nope" }],
    ["INVALID_DECORATION", { p_starter_decorations: ["nope"] }],
  ] satisfies Array<[string, Parameters<typeof publishArgs>[0]]>)("rejects with %s", async (code, override) => {
    const u = await registeredUser("invalid");
    const { error } = await u.client.rpc("publish_tree", publishArgs(override)).single();
    expect(error?.message).toBe(code);
    expect((await u.client.from("trees").select("id")).data).toEqual([]);
  });

  it("rejects a username someone else holds", async () => {
    const a = await registeredUser("first");
    const b = await registeredUser("second");
    const name = handle("dup");
    await a.client.rpc("publish_tree", publishArgs({ p_username: name })).single();
    const { error } = await b.client.rpc("publish_tree", publishArgs({ p_username: name })).single();
    expect(error?.message).toBe("USERNAME_TAKEN");
  });

  it("is refused to guests and signed-out visitors", async () => {
    const guest = anonClient();
    await guest.auth.signInAnonymously();
    expect((await guest.rpc("publish_tree", publishArgs()).single()).error).not.toBeNull();
    expect((await anonClient().rpc("publish_tree", publishArgs()).single()).error).not.toBeNull();
  });
});
