/**
 * Top Fans, notifications and administration through the real REST API, as
 * real users with real sessions: proves the grants and role checks hold over HTTP.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { PASSWORD, adminClient, anonClient, uniqueEmail } from "../support/local";

type Client = SupabaseClient<Database>;
type User = { client: Client; id: string; email: string };

const server = adminClient();

async function registered(name: string, role?: "moderator" | "admin"): Promise<User> {
  const email = uniqueEmail(name);
  const { data, error } = await server.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } });
  if (error) throw error;
  if (role) await server.from("profiles").update({ role }).eq("id", data.user.id).throwOnError();
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password: PASSWORD });
  return { client, id: data.user.id, email };
}

async function wish(author: User, slug: string, message: string, signature?: string) {
  const { data, error } = await server
    .rpc("submit_wish", {
      p_author_id: author.id,
      p_slug: slug,
      p_message: message,
      p_decoration_id: "bauble-red",
      p_design_id: "holly",
      p_identity_mode: signature ? "signed" : "secret",
      p_signature: signature,
    })
    .single();
  if (error) throw error;
  return data.wish_id;
}

/** Wishes written last November opened last Christmas. */
const openWishes = (ids: string[]) =>
  server.from("wishes").update({ created_at: `${new Date().getUTCFullYear() - 1}-11-20T12:00:00Z` }).in("id", ids).throwOnError();

let owner: User, fan: User, fan2: User, moderator: User, admin: User;
let guest: Client, visitor: Client;
let slug: string;
const wishIds: string[] = [];

beforeAll(async () => {
  [owner, fan, fan2, moderator, admin] = await Promise.all([
    registered("owner"),
    registered("fan"),
    registered("fan2"),
    registered("mod", "moderator"),
    registered("admin", "admin"),
  ]);
  guest = anonClient();
  await guest.auth.signInAnonymously();
  visitor = anonClient();
  const { data } = await owner.client
    .from("trees")
    .insert({ owner_id: owner.id, template_id: "snowy-pine", title: "Fans test tree", owner_name: "Owner" })
    .select("slug")
    .single()
    .throwOnError();
  slug = data!.slug;
});

describe("notifications", () => {
  it("the owner gets an in-app alert for each new wish, without the sender", async () => {
    wishIds.push(await wish(fan, slug, `Hello from fan ${Date.now()}`, "Fan One"));
    const { data: count } = await owner.client.rpc("get_unread_notification_count");
    expect(count).toBe(1);
    const { data: list } = await owner.client.rpc("get_my_notifications", {});
    expect(list).toHaveLength(1);
    expect(list![0]).toMatchObject({ type: "new_wish", tree_slug: slug, tree_title: "Fans test tree", read_at: null });
    expect(JSON.stringify(list![0].payload)).not.toContain("Fan One");
  });

  it("read / unread / delete, only for your own", async () => {
    const { data: list } = await owner.client.rpc("get_my_notifications", {});
    const id = list![0].id;
    expect((await fan.client.rpc("mark_notifications_read", { p_ids: [id] })).data).toBe(0);
    expect((await owner.client.rpc("mark_notifications_read", { p_ids: [id] })).data).toBe(1);
    expect((await owner.client.rpc("get_unread_notification_count")).data).toBe(0);
    await owner.client.rpc("mark_notification_unread", { p_id: id }).throwOnError();
    expect((await owner.client.rpc("get_unread_notification_count")).data).toBe(1);
    await fan.client.rpc("delete_notification", { p_id: id });
    expect((await owner.client.rpc("get_my_notifications", {})).data).toHaveLength(1);
  });

  it("visitors have no notifications; guests have no email preferences", async () => {
    expect((await visitor.rpc("get_unread_notification_count")).error).not.toBeNull();
    const { error } = await guest.rpc("set_notification_preferences", {
      p_new_wish_in_app: true,
      p_new_wish_email: "instant",
      p_christmas_in_app: true,
      p_christmas_email: true,
      p_report_updates_in_app: true,
    });
    expect(error?.message).toBe("REGISTERED_ACCOUNT_REQUIRED");
  });

  it("email preferences queue an email (server only) instead of an in-app alert", async () => {
    await owner.client
      .rpc("set_notification_preferences", {
        p_new_wish_in_app: false,
        p_new_wish_email: "instant",
        p_christmas_in_app: true,
        p_christmas_email: false,
        p_report_updates_in_app: true,
      })
      .throwOnError();
    const before = (await owner.client.rpc("get_unread_notification_count")).data;
    wishIds.push(await wish(fan2, slug, `Second ${Date.now()}`, "Fan Two"));
    expect((await owner.client.rpc("get_unread_notification_count")).data).toBe(before);

    expect((await owner.client.rpc("claim_notification_emails", { p_frequency: "instant" })).error).not.toBeNull();
    const { data: claimed } = await server.rpc("claim_notification_emails", { p_frequency: "instant", p_limit: 500 });
    const mine = claimed!.filter((c) => c.email === owner.email);
    // The earlier wish (before any saved settings: email right away by default) and this one.
    expect(mine).toHaveLength(2);
    for (const m of mine) expect(m).toMatchObject({ type: "new_wish", tree_slug: slug });
    expect(JSON.stringify(mine)).not.toContain("Fan Two");
    await server.rpc("complete_notification_emails", { p_ids: claimed!.map((c) => c.id), p_ok: true }).throwOnError();
  });
});

describe("Top Fans", () => {
  it("counts only opened wishes, ranks ties together, groups anonymous ones", async () => {
    expect((await visitor.rpc("get_leaderboard", { p_slug: slug })).data).toEqual([]);
    wishIds.push(await wish(fan, slug, `Another from fan ${Date.now()}`, "Fan One"));
    wishIds.push(await wish(fan2, slug, `A secret ${Date.now()}`));
    await openWishes(wishIds);

    const { data: board } = await visitor.rpc("get_leaderboard", { p_slug: slug });
    expect(board!.map((r) => [r.rank, r.display_name, r.wish_count, r.is_anonymous])).toEqual([
      [1, "Fan One", 2, false],
      [2, "Fan Two", 1, false],
      [null, null, 1, true],
    ]);
    const { data: mine } = await fan.client.rpc("get_leaderboard", { p_slug: slug });
    expect(mine!.find((r) => r.is_me)?.display_name).toBe("Fan One");
  });

  it("fans can opt out; owners choose who sees the board", async () => {
    await fan2.client.from("profiles").update({ show_on_leaderboards: false }).eq("id", fan2.id).throwOnError();
    const { data: board } = await visitor.rpc("get_leaderboard", { p_slug: slug });
    expect(board!.map((r) => r.display_name ?? "anon")).toEqual(["Fan One", "anon"]);
    expect(board!.find((r) => r.is_anonymous)).toMatchObject({ wish_count: 2, contributors: 1 });

    expect((await fan.client.rpc("set_tree_leaderboard", { p_slug: slug, p_visibility: "hidden", p_show_anonymous: false })).error?.message).toBe("TREE_NOT_FOUND");
    await owner.client.rpc("set_tree_leaderboard", { p_slug: slug, p_visibility: "owner", p_show_anonymous: false }).throwOnError();
    expect((await visitor.rpc("get_leaderboard", { p_slug: slug })).data).toEqual([]);
    expect((await owner.client.rpc("get_leaderboard", { p_slug: slug })).data!.map((r) => r.display_name)).toEqual(["Fan One"]);
    await owner.client.rpc("set_tree_leaderboard", { p_slug: slug, p_visibility: "public", p_show_anonymous: true }).throwOnError();
  });
});

describe("administration", () => {
  it("visitors, users, moderators and admins each get exactly their access", async () => {
    expect((await visitor.rpc("admin_overview")).error?.code).toBe("42501");
    expect((await guest.rpc("admin_overview")).error?.message).toBe("FORBIDDEN");
    expect((await fan.client.rpc("admin_overview")).error?.message).toBe("FORBIDDEN");
    const { data: overview } = await moderator.client.rpc("admin_overview").single();
    expect(overview!.users_total).toBeGreaterThanOrEqual(5);
    expect((await moderator.client.rpc("admin_list_users", {})).error?.message).toBe("FORBIDDEN");
    expect((await moderator.client.rpc("admin_set_user_role", { p_user_id: moderator.id, p_role: "admin" })).error?.message).toBe("FORBIDDEN");
    const { data: users } = await admin.client.rpc("admin_list_users", { p_search: fan.email });
    expect(users!.map((u) => u.id)).toEqual([fan.id]);
    expect((await fan.client.from("admin_actions").select("id")).data).toEqual([]);
  });

  it("report → moderation → the reporter is told", async () => {
    await fan.client.rpc("report_wish", { p_wish_id: wishIds[1], p_reason: "harassment", p_details: "Mean" }).throwOnError();
    expect((await fan.client.rpc("report_wish", { p_wish_id: wishIds[1], p_reason: "spam" })).error?.message).toBe("ALREADY_REPORTED");
    expect((await fan2.client.rpc("report_wish", { p_wish_id: wishIds[1], p_reason: "spam" })).error?.message).toBe("OWN_WISH");

    const { data: reports } = await moderator.client.rpc("admin_list_reports", { p_status: "open", p_per_page: 100 });
    const report = reports!.find((r) => r.wish_id === wishIds[1])!;
    expect(report).toMatchObject({ reason: "harassment", details: "Mean", tree_slug: slug });
    await moderator.client.rpc("admin_resolve_report", { p_report_id: report.id, p_action: "remove", p_note: "harassment" }).throwOnError();

    const { data: status } = await server.from("wishes").select("status").eq("id", wishIds[1]).single();
    expect(status!.status).toBe("removed");
    const { data: inbox } = await fan.client.rpc("get_my_notifications", {});
    expect(inbox!.find((n) => n.type === "report_update")?.payload).toMatchObject({ outcome: "removed", status: "actioned" });
  });

  it("suspensions: a suspended tree disappears for visitors; a suspended account cannot write", async () => {
    const { data: tree } = await server.from("trees").select("id").eq("slug", slug).single();
    await admin.client.rpc("admin_set_tree_suspended", { p_tree_id: tree!.id, p_suspended: true, p_reason: "test" }).throwOnError();
    expect((await visitor.rpc("get_public_tree", { p_slug: slug })).data).toEqual([]);
    const { data: own } = await owner.client.rpc("get_public_tree", { p_slug: slug }).single();
    expect(own).toMatchObject({ is_suspended: true, is_open: false });
    expect((await owner.client.rpc("set_tree_accepting_wishes", { p_slug: slug, p_accepting: true })).error?.message).toBe("TREE_SUSPENDED");
    await admin.client.rpc("admin_set_tree_suspended", { p_tree_id: tree!.id, p_suspended: false }).throwOnError();
    await owner.client.rpc("set_tree_accepting_wishes", { p_slug: slug, p_accepting: true }).throwOnError();

    await admin.client.rpc("admin_set_user_suspended", { p_user_id: fan.id, p_suspended: true, p_reason: "spam" }).throwOnError();
    await expect(wish(fan, slug, `After suspension ${Date.now()}`, "Fan One")).rejects.toMatchObject({ message: "ACCOUNT_SUSPENDED" });
    await admin.client.rpc("admin_set_user_suspended", { p_user_id: fan.id, p_suspended: false }).throwOnError();
  });

  it("refused attempts are logged by the server only and summarised for staff", async () => {
    expect((await fan.client.rpc("log_abuse_event", { p_kind: "spam" })).error).not.toBeNull();
    await server.rpc("log_abuse_event", { p_kind: "bot", p_slug: slug, p_client_hash: "f".repeat(64) }).throwOnError();
    const { data: sources } = await moderator.client.rpc("admin_abuse_sources", { p_days: 1, p_limit: 100 });
    expect(sources!.find((s) => s.source === "ffffffffff")?.kinds).toContain("bot");
    const { data: audit } = await admin.client.rpc("admin_recent_actions", { p_limit: 20 });
    expect(audit!.map((a) => a.action)).toEqual(expect.arrayContaining(["suspend_tree", "restore_tree", "suspend_user", "restore_user"]));
  });
});
