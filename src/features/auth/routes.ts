/** Route rules shared by proxy.ts (optimistic checks) and the server guards. */

/** Pages that need a registered (non-guest) account. */
export function isProtectedPath(pathname: string): boolean {
  return pathname === "/me" || pathname.startsWith("/me/") || pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/create" || pathname.startsWith("/create/") || /^\/t\/[^/]+\/(settings|edit|wishes)(\/|$)/.test(pathname);
}

/** Pages a signed-in registered user has no reason to see. */
export function isAuthOnlyPath(pathname: string): boolean {
  return pathname === "/sign-in" || pathname === "/sign-up";
}

export const AFTER_SIGN_IN = "/me";
export const SIGN_IN = "/sign-in";
