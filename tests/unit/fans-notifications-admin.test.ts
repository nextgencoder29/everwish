import { describe, expect, it } from "vitest";
import { describeNotification, timeAgo, type NotificationItem } from "@/features/notifications/describe";
import { composeEmails, type ClaimedEmail } from "@/features/notifications/email-content";
import { describeAdminAction } from "@/features/admin/describe";
import { ADMIN_PAGE_SIZE, parseListParams, totalPages } from "@/features/admin/list-params";
import { isProtectedPath } from "@/features/auth/routes";
import { REPORT_REASONS } from "@/features/wishes/report-reasons";
import { submitError } from "@/features/wishes/rules";

const item = (over: Partial<NotificationItem>): NotificationItem => ({
  id: "n1",
  type: "new_wish",
  createdAt: "2026-12-09T10:00:00Z",
  readAt: null,
  treeSlug: "abcDEF23",
  treeTitle: "Mara's tree",
  ownerUsername: "mara",
  payload: {},
  ...over,
});

describe("notification wording", () => {
  it("a new wish never names the sender and links to the owner's wish manager", () => {
    const v = describeNotification(item({ payload: { display_name: "Leo", identity_mode: "signed", page: 1 } }));
    expect(v.title).toBe("A new wish arrived");
    expect(v.body).toContain("“Mara's tree”");
    expect(v.body).toContain("sealed until Christmas Day");
    expect(`${v.title} ${v.body}`).not.toContain("Leo");
    expect(v.href).toBe("/t/abcDEF23/wishes");
  });

  it("Christmas alert counts the opened wishes and links to the tree", () => {
    expect(describeNotification(item({ type: "tree_revealed", payload: { year: 2026, count: 1 } }))).toEqual({
      title: "Merry Christmas! Your wishes are open",
      body: "1 wish on “Mara's tree” opened today. Open each ornament to read it.",
      href: "/tree/mara/abcDEF23",
    });
    expect(describeNotification(item({ type: "tree_revealed", payload: { count: 12 } })).body).toMatch(/^12 wishes/);
  });

  it("report outcomes", () => {
    const r = (outcome: string) => describeNotification(item({ type: "report_update", treeSlug: null, payload: { outcome } })).body;
    expect(r("removed")).toContain("The wish was removed.");
    expect(r("dismissed")).toContain("stays");
    expect(r("anything")).toContain("We've reviewed it.");
  });

  it("system messages from staff include the reason", () => {
    const s = describeNotification(item({ type: "system", payload: { kind: "tree_suspended", reason: "spam" } }));
    expect(s.title).toBe("Your tree was closed");
    expect(s.body).toContain("Reason: spam.");
    expect(describeNotification(item({ type: "system", treeSlug: null, payload: { kind: "tree_deleted", title: "Old" } })).body).toContain("“Old”");
    expect(describeNotification(item({ type: "system", payload: { kind: "tree_restored" } }))).toMatchObject({
      body: "“Mara's tree” is visible again. Turn wishes back on in its settings when you're ready.",
      href: "/t/abcDEF23/settings",
    });
  });

  it("time ago", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(timeAgo("2026-12-09T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-12-09T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-12-09T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-12-07T12:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo("2026-11-01T12:00:00Z", now)).toBe("1 Nov 2026");
  });
});

describe("notification emails", () => {
  const row = (over: Partial<ClaimedEmail>): ClaimedEmail => ({
    id: "e1",
    email: "olga@example.com",
    recipient_name: "Olga",
    type: "new_wish",
    tree_title: "Olga's <tree>",
    tree_slug: "abcDEF23",
    owner_username: "olga",
    payload: { identity_mode: "signed" },
    created_at: "2026-12-09T10:00:00Z",
    ...over,
  });

  it("instant: one email per notification, escaped, with a link and the settings link", () => {
    const [mail] = composeEmails([row({})], "instant", "https://everwish.test");
    expect(mail.ids).toEqual(["e1"]);
    expect(mail.to).toBe("olga@example.com");
    expect(mail.subject).toBe("A new wish arrived");
    expect(mail.html).toContain("Olga&#39;s &lt;tree&gt;");
    expect(mail.html).not.toContain("<tree>");
    expect(mail.text).toContain("https://everwish.test/t/abcDEF23/wishes");
    expect(mail.text).toContain("https://everwish.test/me/settings");
    // The red-and-cream look: logo PNG, cream page, red button; not the old dark navy and gold
    expect(mail.html).toContain('src="https://everwish.test/assets/brand/everwish-mark.png"');
    expect(mail.html).toContain("background:#f6f0e6");
    expect(mail.html).toContain('href="https://everwish.test/t/abcDEF23/wishes"');
    expect(mail.html).toContain("background:#d22a35");
    expect(mail.html).not.toMatch(/#0b1020|#fed072/);
  });

  it("daily: one summary per person", () => {
    const mails = composeEmails(
      [row({ id: "a" }), row({ id: "b" }), row({ id: "c", email: "leo@example.com", recipient_name: null, type: "tree_revealed", payload: { count: 3 } })],
      "daily",
      "https://everwish.test",
    );
    expect(mails).toHaveLength(2);
    const olga = mails.find((m) => m.to === "olga@example.com")!;
    expect(olga.ids).toEqual(["a", "b"]);
    expect(olga.subject).toBe("2 new wishes on your tree");
    const leo = mails.find((m) => m.to === "leo@example.com")!;
    expect(leo.subject).toBe("Your Everwish summary");
    expect(leo.text.startsWith("Hi there,")).toBe(true);
  });
});

describe("admin helpers", () => {
  it("audit log lines", () => {
    expect(describeAdminAction("set_role", "user", { from: "user", to: "moderator" })).toBe("changed a role · user → moderator");
    expect(describeAdminAction("suspend_tree", "tree", { reason: "spam" })).toBe("closed a tree · reason: spam");
    expect(describeAdminAction("remove_repeated_text", "wish", { count: 3, sample: "x" })).toBe("removed repeated spam · 3 affected");
    expect(describeAdminAction("something_new", "tree", null)).toBe("something new (tree)");
  });

  it("list params: allow-listed status, trimmed search, sane page", () => {
    expect(parseListParams({ q: "  zed ", status: "staff", page: "3" }, ["all", "staff"], "all")).toEqual({ q: "zed", status: "staff", page: 3 });
    expect(parseListParams({ status: "drop table", page: "-1" }, ["all"], "all")).toEqual({ q: undefined, status: "all", page: 1 });
    expect(parseListParams({ q: "x".repeat(300) }, ["all"], "all").q).toHaveLength(100);
    expect(totalPages([])).toBe(1);
    expect(totalPages([{ total_count: ADMIN_PAGE_SIZE + 1 }])).toBe(2);
  });

  it("the admin area and account pages need a registered account", () => {
    for (const p of ["/admin", "/admin/users", "/me/notifications", "/me/settings", "/t/abcDEF23/settings"]) expect(isProtectedPath(p)).toBe(true);
    expect(isProtectedPath("/administrator")).toBe(false);
  });

  it("report reasons match the database enum", () => {
    expect(REPORT_REASONS.map((r) => r.value)).toEqual(["spam", "harassment", "hate", "sexual", "self_harm", "personal_info", "other"]);
  });

  it("a suspended writer gets a clear message", () => {
    expect(submitError("ACCOUNT_SUSPENDED").code).toBe("ACCOUNT_SUSPENDED");
  });
});
