/**
 * Returns a same-site relative path to redirect to after auth, or the fallback.
 * Blocks open redirects ("//evil.com", "https://evil.com", "/\\evil.com", "javascript:").
 * Absolute URLs are accepted only when they point at our own site origin.
 */
export function safeNextPath(next: string | null | undefined, siteUrl: string, fallback = "/me"): string {
  if (!next) return fallback;
  let candidate = next.trim();

  if (/^https?:\/\//i.test(candidate)) {
    try {
      const url = new URL(candidate);
      if (url.origin !== new URL(siteUrl).origin) return fallback;
      candidate = `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return fallback;
    }
  }

  // Browsers drop tabs and newlines from URLs ("/\t/evil.com" becomes "//evil.com"), so refuse any control character.
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) return fallback;
  // Belt and braces: whatever the browser makes of it must stay on this site.
  try {
    const origin = new URL(siteUrl).origin;
    if (new URL(candidate, origin).origin !== origin) return fallback;
  } catch {
    return fallback;
  }
  // Never bounce back into the auth flow itself.
  if (/^\/(auth\/|sign-in|sign-up)/.test(candidate)) return fallback;
  return candidate;
}
