import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AFTER_SIGN_IN, SIGN_IN, isAuthOnlyPath, isProtectedPath } from "@/features/auth/routes";
import type { Database } from "@/types/database";

/**
 * Runs before every page request:
 *  1. refreshes an expiring session and writes the new cookies (session persistence);
 *  2. makes OPTIMISTIC redirects for protected/auth-only pages.
 * Real authorisation still happens next to the data (see features/auth/dal.ts and RLS).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Do not put code between createServerClient and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const isRegistered = Boolean(claims && !claims.is_anonymous);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c)); // keep refreshed cookies
    return redirect;
  };

  if (isProtectedPath(pathname) && !isRegistered) {
    return redirectTo(`${SIGN_IN}?next=${encodeURIComponent(pathname + search)}`);
  }
  if (isAuthOnlyPath(pathname) && isRegistered) {
    return redirectTo(AFTER_SIGN_IN);
  }
  return response;
}
