import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { AFTER_SIGN_IN } from "@/features/auth/routes";

/** OAuth (Google) return point: exchanges the PKCE code for a session cookie. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;
  const next = safeNextPath(searchParams.get("next"), site, AFTER_SIGN_IN);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, site));
  }

  const reason = searchParams.get("error_code") ?? (code ? "exchange_failed" : "missing_code");
  return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(reason)}`, site));
}
