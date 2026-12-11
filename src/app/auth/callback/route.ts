import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { AFTER_SIGN_IN } from "@/features/auth/routes";

/**
 * Return point for Google sign-in and for email links sent with Supabase's
 * default templates: exchanges the PKCE code for a session cookie. The code only
 * works in the browser that started the flow (it holds the matching verifier).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;
  const next = safeNextPath(searchParams.get("next"), site, AFTER_SIGN_IN);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, site));
    return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(error.code ?? "exchange_failed")}`, site));
  }

  const reason = searchParams.get("error_code") ?? "missing_code";
  return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(reason)}`, site));
}
