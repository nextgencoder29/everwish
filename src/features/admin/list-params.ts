/** URL state of the admin lists (pure, unit-tested). */
export const ADMIN_PAGE_SIZE = 25;

/** Reads ?q=&status=&page= with an allow-list for the status. */
export function parseListParams(sp: Record<string, string | string[] | undefined>, statuses: readonly string[], fallback: string) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = one(sp.q)?.trim().slice(0, 100) || undefined;
  const raw = one(sp.status);
  const status = raw && statuses.includes(raw) ? raw : fallback;
  const pageRaw = one(sp.page);
  const page = pageRaw && /^\d{1,5}$/.test(pageRaw) ? Math.max(1, Number(pageRaw)) : 1;
  return { q, status, page };
}

export const totalPages = (rows: Array<{ total_count: number }>) => Math.max(1, Math.ceil((rows[0]?.total_count ?? 0) / ADMIN_PAGE_SIZE));
