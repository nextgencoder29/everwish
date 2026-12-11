import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { AFTER_SIGN_IN } from "@/features/auth/routes";

const EMAIL_TYPES: EmailOtpType[] = ["email", "signup", "recovery", "email_change", "invite", "magiclink"];

/**
 * Sign-up links carry the app's return address, /auth/callback?next=/somewhere
 * (see emailReturnUrl). Here the token is verified directly, so go straight to
 * /somewhere.
 */
function unwrapCallback(next: string | null, site: string): string | null {
  if (!next) return next;
  try {
    const url = new URL(next, site);
    if (url.origin === new URL(site).origin && url.pathname === "/auth/callback") return url.searchParams.get("next");
  } catch {}
  return next;
}

/**
 * Email link landing (sign-up confirmation, password recovery). Uses token_hash,
 * so links work even when opened on a different device or browser.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const fallback = type === "recovery" ? "/reset-password" : AFTER_SIGN_IN;
  const next = type === "recovery" ? "/reset-password" : safeNextPath(unwrapCallback(searchParams.get("next"), site), site, fallback);

  if (tokenHash && type && EMAIL_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, site));
    return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(error.code ?? "verify_failed")}`, site));
  }
  return NextResponse.redirect(new URL("/auth/error?reason=invalid_link", site));
}
