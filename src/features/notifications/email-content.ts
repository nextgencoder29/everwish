import { describeNotification, type NotificationItem } from "./describe";

/**
 * Builds notification emails from claimed outbox rows. Pure, so it is
 * unit-tested. Emails carry the same words as the inbox: never who wrote a wish
 * or what it says.
 */
export type ClaimedEmail = {
  id: string;
  email: string;
  recipient_name: string | null;
  type: NotificationItem["type"];
  tree_title: string | null;
  tree_slug: string | null;
  owner_username: string | null;
  payload: unknown;
  created_at: string;
};

export type OutgoingEmail = { ids: string[]; to: string; subject: string; text: string; html: string };

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const toItem = (r: ClaimedEmail): NotificationItem => ({
  id: r.id,
  type: r.type,
  createdAt: r.created_at,
  readAt: null,
  treeSlug: r.tree_slug,
  treeTitle: r.tree_title,
  ownerUsername: r.owner_username,
  payload: r.payload && typeof r.payload === "object" && !Array.isArray(r.payload) ? (r.payload as Record<string, unknown>) : {},
});

function layout(site: string, name: string | null, entries: Array<{ title: string; body: string; href: string | null }>, intro?: string) {
  const greet = `Hi ${name?.trim() || "there"},`;
  const footer = `You get these emails because you turned them on. Change them any time: ${site}/me/settings`;
  const text = [greet, intro, ...entries.map((e) => `• ${e.title}\n  ${e.body}${e.href ? `\n  ${site}${e.href}` : ""}`), "— Everwish", footer]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html><html><body style="margin:0;background:#0b1020;font-family:Arial,sans-serif;color:#f4f1ea">
<div style="max-width:520px;margin:0 auto;padding:28px 20px">
<p style="color:#fed072;letter-spacing:.2em;text-transform:uppercase;font-size:13px;margin:0 0 18px">Everwish</p>
<p style="font-size:16px">${escape(greet)}</p>${intro ? `<p style="font-size:15px;color:#c9c6bf">${escape(intro)}</p>` : ""}
${entries
  .map(
    (e) => `<div style="border:1px solid #2a2f45;border-radius:14px;padding:14px 16px;margin:12px 0;background:#121831">
<p style="margin:0 0 4px;font-size:16px;color:#fff">${escape(e.title)}</p>
<p style="margin:0;font-size:14px;color:#c9c6bf">${escape(e.body)}</p>
${e.href ? `<p style="margin:10px 0 0"><a href="${escape(site + e.href)}" style="color:#fed072">Open</a></p>` : ""}</div>`,
  )
  .join("\n")}
<p style="font-size:12px;color:#8a8a99;margin-top:24px">${escape(footer)}</p></div></body></html>`;
  return { text, html };
}

/** "instant": one email per notification. "daily": one summary per person. */
export function composeEmails(rows: ClaimedEmail[], mode: "instant" | "daily", site: string): OutgoingEmail[] {
  if (mode === "instant") {
    return rows.map((r) => {
      const view = describeNotification(toItem(r));
      return { ids: [r.id], to: r.email, subject: view.title, ...layout(site, r.recipient_name, [view]) };
    });
  }
  const byPerson = new Map<string, ClaimedEmail[]>();
  for (const r of rows) byPerson.set(r.email, [...(byPerson.get(r.email) ?? []), r]);
  return [...byPerson.entries()].map(([to, list]) => {
    const wishes = list.filter((r) => r.type === "new_wish").length;
    const subject = wishes ? `${wishes} new ${wishes === 1 ? "wish" : "wishes"} on your tree` : "Your Everwish summary";
    const entries = list.map((r) => describeNotification(toItem(r)));
    return { ids: list.map((r) => r.id), to, subject, ...layout(site, list[0].recipient_name, entries, "Here's what happened today.") };
  });
}
