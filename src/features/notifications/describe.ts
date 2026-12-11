/**
 * Turns a stored notification into what the inbox, the bell and emails show.
 * Pure (no server or browser APIs), so the same words are used everywhere and
 * it is unit-tested. Notifications never carry who sent a wish or what it says:
 * wishes stay sealed until Christmas Day.
 */
export type NotificationType = "new_wish" | "tree_revealed" | "report_update" | "system";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  createdAt: string;
  readAt: string | null;
  treeSlug: string | null;
  treeTitle: string | null;
  ownerUsername: string | null;
  payload: Record<string, unknown>;
};

export type NotificationView = { title: string; body: string; href: string | null };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

const treeHref = (n: Pick<NotificationItem, "treeSlug" | "ownerUsername">, suffix = "") =>
  n.treeSlug ? (n.ownerUsername ? `/tree/${encodeURIComponent(n.ownerUsername)}/${n.treeSlug}${suffix}` : `/t/${n.treeSlug}${suffix}`) : null;

const OUTCOME: Record<string, string> = {
  removed: "The wish was removed.",
  hidden: "The wish was hidden.",
  dismissed: "It didn't break the rules, so it stays.",
  reviewing: "A moderator is looking at it.",
};

export function describeNotification(n: NotificationItem): NotificationView {
  const tree = n.treeTitle ? `“${n.treeTitle}”` : "your tree";
  switch (n.type) {
    case "new_wish":
      return {
        title: "A new wish arrived",
        body: `Someone hung a wish on ${tree}. It stays sealed until Christmas Day.`,
        href: n.treeSlug ? `/t/${n.treeSlug}/wishes` : null,
      };
    case "tree_revealed": {
      const count = num(n.payload.count);
      return {
        title: "Merry Christmas! Your wishes are open",
        body: `${count === null ? "The wishes" : `${count} ${count === 1 ? "wish" : "wishes"}`} on ${tree} opened today. Open each ornament to read it.`,
        href: treeHref(n),
      };
    }
    case "report_update": {
      const outcome = str(n.payload.outcome);
      return {
        title: "Update on your report",
        body: `Thanks for reporting a wish. ${(outcome && OUTCOME[outcome]) ?? "We've reviewed it."}`,
        href: null,
      };
    }
    case "system": {
      const kind = str(n.payload.kind);
      const reason = str(n.payload.reason);
      const why = reason ? ` Reason: ${reason}.` : "";
      if (kind === "tree_suspended") return { title: "Your tree was closed", body: `Everwish closed ${tree}. Visitors can't see it for now.${why}`, href: treeHref(n) };
      if (kind === "tree_restored")
        return {
          title: "Your tree is back",
          body: `${tree[0].toUpperCase()}${tree.slice(1)} is visible again. Turn wishes back on in its settings when you're ready.`,
          href: n.treeSlug ? `/t/${n.treeSlug}/settings` : null,
        };
      if (kind === "tree_deleted") {
        const title = str(n.payload.title);
        return { title: "A tree was removed", body: `Everwish removed ${title ? `“${title}”` : "one of your trees"}.${why}`, href: null };
      }
      return { title: "A message from Everwish", body: str(n.payload.message) ?? "Something changed on your account.", href: null };
    }
  }
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
