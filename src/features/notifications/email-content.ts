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

/** The site's red-and-cream palette (as INK in the share images). */
const C = { text: "#1f1714", mist: "#5d514a", fog: "#8d8178", red: "#d22a35", line: "#e8dccb", cream: "#f6f0e6", card: "#ffffff" } as const;
const FONT = "Outfit,'Helvetica Neue',Helvetica,Arial,sans-serif";

/**
 * Email HTML: tables and inline styles only, since mail apps ignore <style>
 * and most CSS layout. The logo is a PNG because Gmail drops inline SVG.
 */
function layout(site: string, name: string | null, entries: Array<{ title: string; body: string; href: string | null }>, intro?: string) {
  const greet = `Hi ${name?.trim() || "there"},`;
  const footer = `You get these emails because you turned them on. Change them any time: ${site}/me/settings`;
  const text = [greet, intro, ...entries.map((e) => `• ${e.title}\n  ${e.body}${e.href ? `\n  ${site}${e.href}` : ""}`), "— Everwish", footer]
    .filter(Boolean)
    .join("\n\n");
  const cards = entries
    .map(
      (e) => `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream};border:1px solid ${C.line};border-radius:18px">
<tr><td style="padding:18px 20px">
<p style="margin:0 0 6px;font-family:${FONT};font-size:17px;font-weight:600;color:${C.text}">${escape(e.title)}</p>
<p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.5;color:${C.mist}">${escape(e.body)}</p>
${e.href ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td style="background:${C.red};border-radius:999px"><a href="${escape(site + e.href)}" style="display:inline-block;padding:11px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px">Open →</a></td></tr></table>` : ""}
</td></tr></table></td></tr>`,
    )
    .join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:${C.cream}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.card};border:1px solid ${C.line};border-radius:24px">
<tr><td style="padding:28px 28px 8px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><img src="${escape(site)}/assets/brand/everwish-mark.png" width="36" height="36" alt="" style="display:block;border:0"></td>
<td style="vertical-align:middle;padding-left:10px;font-family:${FONT};font-size:21px;font-weight:700;color:${C.text}">Everwish</td>
</tr></table></td></tr>
<tr><td style="padding:18px 28px 4px">
<p style="margin:0 0 6px;font-family:${FONT};font-size:17px;color:${C.text}">${escape(greet)}</p>
${intro ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:15px;color:${C.mist}">${escape(intro)}</p>` : ""}
</td></tr>
<tr><td style="padding:12px 28px 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${cards}
</table></td></tr>
<tr><td style="padding:6px 28px 28px;border-top:1px solid ${C.line}">
<p style="margin:16px 0 0;font-family:${FONT};font-size:12px;line-height:1.5;color:${C.fog}">You get these emails because you turned them on. <a href="${escape(site)}/me/settings" style="color:${C.red}">Change them any time</a>.</p>
</td></tr>
</table></td></tr></table></body></html>`;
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
