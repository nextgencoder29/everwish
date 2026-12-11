/** Plain-language lines for the audit log. Pure, unit-tested. */
const ACTIONS: Record<string, string> = {
  set_role: "changed a role",
  suspend_user: "suspended an account",
  restore_user: "lifted an account suspension",
  remove_user_wishes: "removed an account's wishes",
  delete_user: "deleted an account",
  suspend_tree: "closed a tree",
  restore_tree: "restored a tree",
  open_tree: "reopened a tree to wishes",
  close_tree: "closed a tree to new wishes",
  delete_tree: "deleted a tree",
  set_wish_status: "changed a wish's status",
  resolve_report: "handled a report",
  remove_repeated_text: "removed repeated spam",
};

export function describeAdminAction(action: string, targetType: string, details: unknown): string {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const base = ACTIONS[action] ?? `${action.replaceAll("_", " ")} (${targetType})`;
  const extra: string[] = [];
  if (typeof d.from === "string" && typeof d.to === "string") extra.push(`${d.from} → ${d.to}`);
  if (typeof d.action === "string") extra.push(d.action);
  if (typeof d.count === "number") extra.push(`${d.count} affected`);
  if (typeof d.title === "string") extra.push(`“${d.title}”`);
  if (typeof d.reason === "string" && d.reason) extra.push(`reason: ${d.reason}`);
  if (typeof d.note === "string" && d.note) extra.push(`note: ${d.note}`);
  return extra.length ? `${base} · ${extra.join(" · ")}` : base;
}
