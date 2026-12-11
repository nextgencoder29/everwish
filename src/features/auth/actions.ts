"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { authErrorMessage } from "./errors";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type SignInInput,
  type SignUpInput,
} from "./schemas";
import { AFTER_SIGN_IN } from "./routes";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const site = publicEnv.NEXT_PUBLIC_SITE_URL;

function invalid(issues: { path: PropertyKey[]; message: string }[]): ActionResult {
  const fieldErrors: Record<string, string[]> = {};
  for (const i of issues) (fieldErrors[String(i.path[0] ?? "form")] ??= []).push(i.message);
  return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
}

/** Where email links return to: /auth/callback?next=…, which signs the person in and moves on. */
const emailReturnUrl = (path: string) => `${site}/auth/callback?next=${encodeURIComponent(path)}`;

/** Email + password sign-up. Sends a confirmation email; the account is usable after confirming. */
export async function signUp(input: SignUpInput, next?: string): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  // A guest session (from leaving a wish) must not carry over into a new account.
  const { data: current } = await supabase.auth.getClaims();
  if (current?.claims?.is_anonymous) await supabase.auth.signOut({ scope: "local" });

  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      // Through /auth/callback, so the link also works with Supabase's default email
      // templates (they return ?code=…). Our own templates use /auth/confirm and unwrap it.
      emailRedirectTo: emailReturnUrl(safeNextPath(next, site, AFTER_SIGN_IN)),
    },
  });
  // An existing email gets exactly the same response as a new one → no account enumeration in the UI.
  if (error && error.code !== "user_already_exists") return { ok: false, error: authErrorMessage(error) };
  redirect(`/sign-up/check-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function signIn(input: SignInInput, next?: string): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: authErrorMessage(error) };
  redirect(safeNextPath(next, site, AFTER_SIGN_IN));
}

/** Starts Google OAuth (PKCE). Google returns to /auth/callback. */
export async function signInWithGoogle(next?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const callback = new URL("/auth/callback", site);
  callback.searchParams.set("next", safeNextPath(next, site, AFTER_SIGN_IN));

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString(), queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) return { ok: false, error: authErrorMessage(error) };
  redirect(data.url);
}

/** Always answers the same way whether or not the email exists (no account enumeration). */
export async function requestPasswordReset(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: emailReturnUrl("/reset-password"),
  });
  if (error && error.code?.startsWith("over_")) return { ok: false, error: authErrorMessage(error) };
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

/** Sets a new password. Requires the short-lived session created by the recovery link. */
export async function updatePassword(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims || data.claims.is_anonymous) {
    return { ok: false, error: "Your reset link has expired. Please request a new one." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: authErrorMessage(error) };
  redirect("/me?password=updated");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
