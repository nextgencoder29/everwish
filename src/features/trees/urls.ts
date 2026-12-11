/**
 * Public tree URLs.
 *   /tree/{username}          the owner's most recent tree
 *   /tree/{username}/{tree}   one specific tree (canonical, unique per tree; used for sharing)
 * Older /t/{tree} links redirect to the canonical URL.
 */
export const treePath = (username: string, slug: string) => `/tree/${encodeURIComponent(username)}/${slug}`;
/** A picture of the tree (link previews, downloads); see the image route for formats. */
export const treeImagePath = (username: string, slug: string) => `${treePath(username, slug)}/image`;
export const ownerPath = (username: string) => `/tree/${encodeURIComponent(username)}`;
export const editPath = (slug: string) => `/t/${slug}/edit`;
/** The owner's wish manager (owner only). */
export const wishesPath = (slug: string) => `/t/${slug}/wishes`;
/** The owner's tree settings (Top Fans visibility, accepting wishes). */
export const settingsPath = (slug: string) => `/t/${slug}/settings`;
export const leaveWishPath = (username: string, slug: string) => `${treePath(username, slug)}/wish`;

/** Wish pages are 1-based; anything that isn't a positive whole number means page 1. */
export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,6}$/.test(raw)) return 1;
  return Math.max(1, Number(raw));
}

/**
 * The link for a wish page: page 1 has no page parameter, so every page has
 * exactly one URL. Other parameters (search, filter …) are kept.
 */
export function pageHref(basePath: string, page: number, params: Record<string, string> = {}) {
  const search = new URLSearchParams(Object.entries(params).filter(([k]) => k !== "page"));
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** Page numbers to show: first, last, and a window around the current page, with gaps. */
export function pageWindow(page: number, total: number, radius = 1): Array<number | "gap"> {
  const pages = new Set([1, total]);
  for (let p = page - radius; p <= page + radius; p++) if (p >= 1 && p <= total) pages.add(p);
  const sorted = [...pages].sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(p - sorted[i - 1] === 2 ? p - 1 : "gap");
    out.push(p);
  });
  return out;
}
