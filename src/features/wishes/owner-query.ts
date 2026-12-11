/**
 * The owner's wish list view (search, filter, sort, page) lives in the URL, so it
 * survives reloads and can be bookmarked. Anything unexpected falls back to the
 * default instead of failing.
 */
export const OWNER_FILTERS = [
  { id: "all", label: "All" },
  { id: "visible", label: "Visible" },
  { id: "hidden", label: "Hidden" },
  { id: "pinned", label: "Pinned" },
  { id: "sealed", label: "Sealed" },
  { id: "opened", label: "Opened" },
  { id: "signed", label: "Signed" },
  { id: "anonymous", label: "Anonymous" },
] as const;
export const OWNER_SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Sender A–Z" },
  { id: "pinned", label: "Pinned first" },
] as const;

export type OwnerFilter = (typeof OWNER_FILTERS)[number]["id"];
export type OwnerSort = (typeof OWNER_SORTS)[number]["id"];
export type OwnerQuery = { q: string; filter: OwnerFilter; sort: OwnerSort; page: number };

export const OWNER_PAGE_SIZE = 10;
export const SEARCH_MAX = 100;
export const DEFAULT_QUERY: OwnerQuery = { q: "", filter: "all", sort: "newest", page: 1 };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseOwnerQuery(params: Params): OwnerQuery {
  const filter = first(params.filter);
  const sort = first(params.sort);
  const page = first(params.page);
  return {
    q: first(params.q).trim().slice(0, SEARCH_MAX),
    filter: OWNER_FILTERS.some((f) => f.id === filter) ? (filter as OwnerFilter) : "all",
    sort: OWNER_SORTS.some((s) => s.id === sort) ? (sort as OwnerSort) : "newest",
    page: /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1,
  };
}

/** The URL search params for a view: defaults are left out, so every view has one URL. */
export function ownerQueryParams(query: OwnerQuery): Record<string, string> {
  const out: Record<string, string> = {};
  if (query.q) out.q = query.q;
  if (query.filter !== "all") out.filter = query.filter;
  if (query.sort !== "newest") out.sort = query.sort;
  if (query.page > 1) out.page = String(query.page);
  return out;
}

export function ownerQueryHref(basePath: string, query: OwnerQuery, patch: Partial<OwnerQuery> = {}): string {
  // Changing what is shown starts again from page 1.
  const resetsPage = "q" in patch || "filter" in patch || "sort" in patch;
  const next = { ...query, ...(resetsPage ? { page: 1 } : {}), ...patch };
  const search = new URLSearchParams(ownerQueryParams(next)).toString();
  return search ? `${basePath}?${search}` : basePath;
}
