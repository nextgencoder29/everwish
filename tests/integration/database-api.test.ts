/**
 * Database operations through the real REST API (PostgREST) as real users.
 * Complements the pgTAP suite by proving the grants work end-to-end over HTTP.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { PASSWORD, adminClient, anonClient, uniqueEmail } from "../support/local";

type Client = SupabaseClient<Database>;

async function registeredUser(name: string): Promise<Client> {
  const email = uniqueEmail(name);
  const admin = adminClient();
  const { error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } });
  if (error) throw error;
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password: PASSWORD });
  return client;
}

let owner: Client;
let stranger: Client;
let guest: Client;
let visitor: Client;
let slug: string;

beforeAll(async () => {
  owner = await registeredUser("owner");
  stranger = await registeredUser("stranger");
  guest = anonClient();
  await guest.auth.signInAnonymously();
  visitor = anonClient();

  const { data: userData } = await owner.auth.getUser();
  const { data, error } = await owner
    .from("trees")
    .insert({ owner_id: userData.user!.id, template_id: "snowy-pine", title: "API test tree", owner_name: "Owner" })
    .select("slug")
    .single();
  if (error) throw error;
  slug = data.slug;
});

describe("trees over REST", () => {
  it("owner sees their tree with its customization", async () => {
    const { data } = await owner.from("trees").select("title, tree_customizations(background_id, music_track_id)").eq("slug", slug).single();
    expect(data).toEqual({
      title: "API test tree",
      tree_customizations: { background_id: "snowy-cabin-night", music_track_id: "everwish-theme" },
    });
  });

  it("strangers and visitors cannot list trees; visitors are refused outright", async () => {
    expect((await stranger.from("trees").select("id")).data).toEqual([]);
    expect((await visitor.from("trees").select("id")).error?.code).toBe("42501");
  });

  it("anyone can open a tree by link", async () => {
    const { data } = await visitor.rpc("get_public_tree", { p_slug: slug }).single();
    expect(data).toMatchObject({ title: "API test tree", wish_count: 0, total_pages: 1, is_owner: false, is_open: true });
  });

  it("guests cannot create trees", async () => {
    const { data: u } = await guest.auth.getUser();
    const { error } = await guest.from("trees").insert({ owner_id: u.user!.id, template_id: "snowy-pine", title: "x", owner_name: "x" });
    expect(error?.code).toBe("42501");
  });

  it("owner updates customization; invalid catalog ids are rejected", async () => {
    const { data: t } = await owner.from("trees").select("id").eq("slug", slug).single();
    expect((await owner.from("tree_customizations").update({ background_id: "aurora-sky" }).eq("tree_id", t!.id)).error).toBeNull();
    expect((await owner.from("tree_customizations").update({ background_id: "beach" }).eq("tree_id", t!.id)).error?.code).toBe("23503");
  });
});

describe("wishes over REST", () => {
  it("nobody can write a wish over REST directly: only the server can", async () => {
    const args = { p_author_id: crypto.randomUUID(), p_slug: slug, p_message: "hi", p_decoration_id: "bell", p_design_id: "holly" };
    expect((await visitor.rpc("submit_wish", args)).error?.code).toBe("42501");
    expect((await guest.rpc("submit_wish", args)).error?.code).toBe("42501");
    expect((await stranger.rpc("submit_wish", args)).error?.code).toBe("42501");
  });

  it("the server hangs a guest's wish; visitors see the ornament but not the message", async () => {
    const { data: g } = await guest.auth.getUser();
    const { data, error } = await adminClient()
      .rpc("submit_wish", {
        p_author_id: g.user!.id, p_slug: slug, p_message: "Snow day!", p_decoration_id: "bauble-gold", p_design_id: "holly",
        p_identity_mode: "signed", p_signature: "Gus", p_traits: ["kind"],
      })
      .single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ page: 1, wish_number: 1, wish_count: 1, replayed: false });

    const { data: page } = await visitor.rpc("get_tree_wishes", { p_slug: slug, p_page: 1 });
    expect(page).toHaveLength(1);
    // Sealed until its 25 December: the ornament shows, but neither the message nor who sent it.
    expect(page![0]).toMatchObject({ display_name: null, decoration_id: "bauble-gold", is_mine: false, is_pinned: false, is_unlocked: false });
    expect(page![0]).not.toHaveProperty("message");

    const { data: hanging } = await visitor.rpc("get_tree_ornaments", { p_slug: slug });
    expect(hanging).toEqual([expect.objectContaining({ id: data!.wish_id, decoration_id: "bauble-gold", is_unlocked: false })]);
    expect(Object.keys(hanging![0])).not.toEqual(expect.arrayContaining(["message"]));
    expect(Object.keys(hanging![0])).not.toContain("display_name");

    // Not by reading the table directly either (column privileges).
    expect((await visitor.from("wishes").select("display_name")).error?.code).toBe("42501");

    const { data: sealed } = await visitor.rpc("read_wish", { p_wish_id: data!.wish_id }).single();
    expect(sealed).toMatchObject({ can_read: false, locked_reason: "NOT_REVEALED", message: null });

    const { data: mine } = await guest.rpc("read_wish", { p_wish_id: data!.wish_id }).single();
    expect(mine).toMatchObject({ can_read: true, message: "Snow day!", is_mine: true });
  });

  it("errors surface as stable codes", async () => {
    const { data: g } = await guest.auth.getUser();
    const { error } = await adminClient().rpc("submit_wish", {
      p_author_id: g.user!.id, p_slug: slug, p_message: "x", p_decoration_id: "unicorn", p_design_id: "holly", p_identity_mode: "secret",
    });
    expect(error?.message).toBe("INVALID_DECORATION");
  });

  it("owner receives a notification and can mark it read", async () => {
    const { data } = await owner.from("notifications").select("id, type, read_at");
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ type: "new_wish", read_at: null });
    expect((await owner.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", data![0].id)).error).toBeNull();
    expect((await stranger.from("notifications").select("id")).data).toEqual([]);
  });

  it("visits are counted for the owner's stats only", async () => {
    await visitor.rpc("record_visit", { p_slug: slug, p_visitor_key: crypto.randomUUID() });
    await visitor.rpc("record_visit", { p_slug: slug, p_visitor_key: crypto.randomUUID() });
    const { data } = await owner.rpc("get_tree_stats", { p_slug: slug }).single();
    expect(data).toMatchObject({ unique_visitors: 2, wish_count: 1, fan_count: 1 });
    expect((await stranger.rpc("get_tree_stats", { p_slug: slug })).error?.message).toBe("FORBIDDEN");
  });
});
