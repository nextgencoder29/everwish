/**
 * Authentication against the real local Supabase Auth server.
 * Requires `npm run db:start`. Emails are captured by Mailpit.
 */
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { PASSWORD, adminClient, anonClient, firstLink, uniqueEmail, waitForEmail, LOCAL } from "../support/local";

async function signUpAndConfirm(tag: string) {
  const email = uniqueEmail(tag);
  const client = anonClient();
  const { error } = await client.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { display_name: `User ${tag}` }, emailRedirectTo: `${LOCAL.site}/me` },
  });
  expect(error).toBeNull();
  const mail = await waitForEmail(email, "Confirm your Everwish account");
  const link = firstLink(mail.HTML);
  const { error: verifyError } = await client.auth.verifyOtp({
    type: "email",
    token_hash: link.searchParams.get("token_hash")!,
  });
  expect(verifyError).toBeNull();
  return { email, client };
}

describe("email sign-up", () => {
  it("sends a confirmation email whose link points at /auth/confirm and preserves next", async () => {
    const email = uniqueEmail("signup");
    const { data, error } = await anonClient().auth.signUp({
      email,
      password: PASSWORD,
      options: { emailRedirectTo: `${LOCAL.site}/t/abc/settings` },
    });
    expect(error).toBeNull();
    expect(data.session).toBeNull(); // email confirmation is required

    const link = firstLink((await waitForEmail(email, "Confirm your Everwish account")).HTML);
    expect(link.origin + link.pathname).toBe(`${LOCAL.site}/auth/confirm`);
    expect(link.searchParams.get("type")).toBe("email");
    expect(link.searchParams.get("token_hash")).toMatch(/^pkce_|^[a-f0-9]+$/);
    expect(link.searchParams.get("next")).toBe(`${LOCAL.site}/t/abc/settings`);
  });

  it("cannot sign in before confirming", async () => {
    const email = uniqueEmail("unconfirmed");
    await anonClient().auth.signUp({ email, password: PASSWORD });
    const { error } = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(error?.code).toBe("email_not_confirmed");
  });

  it("confirming the email creates a session and a profile with the chosen name", async () => {
    const { client } = await signUpAndConfirm("confirm");
    const { data } = await client.auth.getClaims();
    expect(data?.claims.is_anonymous).toBe(false);
    const { data: profile } = await client.from("profiles").select("display_name, is_anonymous").single();
    expect(profile).toEqual({ display_name: "User confirm", is_anonymous: false });
  });

  it("enforces the password policy server-side", async () => {
    const { error } = await anonClient().auth.signUp({ email: uniqueEmail("weak"), password: "abcdefgh" });
    expect(error?.code).toBe("weak_password");
  });

  it("reports duplicates as user_already_exists (the app masks this; see actions.signUp)", async () => {
    const { email } = await signUpAndConfirm("dupe");
    const { error } = await anonClient().auth.signUp({ email, password: PASSWORD });
    expect(error?.code).toBe("user_already_exists");
  });
});

describe("email login / logout / session", () => {
  it("signs in with the right password and rejects the wrong one", async () => {
    const { email } = await signUpAndConfirm("login");
    const ok = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(ok.error).toBeNull();
    expect(ok.data.session?.access_token).toBeTruthy();

    const bad = await anonClient().auth.signInWithPassword({ email, password: "wrongpass1" });
    expect(bad.error?.code).toBe("invalid_credentials");
  });

  it("refreshes a session (persistence) and revokes it on sign-out", async () => {
    const { email } = await signUpAndConfirm("session");
    const client = anonClient();
    const { data } = await client.auth.signInWithPassword({ email, password: PASSWORD });
    const refreshToken = data.session!.refresh_token;

    const refreshed = await anonClient().auth.refreshSession({ refresh_token: refreshToken });
    expect(refreshed.error).toBeNull();

    const other = anonClient();
    await other.auth.setSession(refreshed.data.session!);
    expect((await other.auth.signOut({ scope: "global" })).error).toBeNull();

    const afterLogout = await anonClient().auth.refreshSession({ refresh_token: refreshed.data.session!.refresh_token });
    expect(afterLogout.error).not.toBeNull();
  });
});

describe("password reset", () => {
  it("emails a recovery link that lets the user set a new password", async () => {
    const { email } = await signUpAndConfirm("reset");
    const client = anonClient();
    expect((await client.auth.resetPasswordForEmail(email, { redirectTo: `${LOCAL.site}/reset-password` })).error).toBeNull();

    const link = firstLink((await waitForEmail(email, "Reset your Everwish password")).HTML);
    expect(link.pathname).toBe("/auth/confirm");
    expect(link.searchParams.get("type")).toBe("recovery");
    expect(link.searchParams.get("next")).toBe("/reset-password");

    const { error: verifyError } = await client.auth.verifyOtp({
      type: "recovery",
      token_hash: link.searchParams.get("token_hash")!,
    });
    expect(verifyError).toBeNull();
    expect((await client.auth.updateUser({ password: "newsnow2026" })).error).toBeNull();

    expect((await anonClient().auth.signInWithPassword({ email, password: PASSWORD })).error?.code).toBe("invalid_credentials");
    expect((await anonClient().auth.signInWithPassword({ email, password: "newsnow2026" })).error).toBeNull();
  });

  it("recovery links are single-use", async () => {
    const { email } = await signUpAndConfirm("reuse");
    await anonClient().auth.resetPasswordForEmail(email);
    const tokenHash = firstLink((await waitForEmail(email, "Reset your Everwish password")).HTML).searchParams.get("token_hash")!;
    expect((await anonClient().auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error).toBeNull();
    expect((await anonClient().auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error).not.toBeNull();
  });
});

describe("Google login", () => {
  it("builds a Google OAuth URL with PKCE that returns through Supabase to /auth/callback", async () => {
    // The app's @supabase/ssr clients always use PKCE; mirror that here.
    const pkce = createClient(LOCAL.url, LOCAL.publishableKey, { auth: { flowType: "pkce", persistSession: false } });
    const { data, error } = await pkce.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${LOCAL.site}/auth/callback?next=/me`, skipBrowserRedirect: true },
    });
    expect(error).toBeNull();
    const authorize = new URL(data.url!);
    expect(authorize.pathname).toBe("/auth/v1/authorize");
    expect(authorize.searchParams.get("provider")).toBe("google");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("s256");

    // Supabase then redirects to Google's consent screen with our client id.
    const res = await fetch(authorize, { redirect: "manual" });
    const google = new URL(res.headers.get("location")!);
    expect(google.host).toBe("accounts.google.com");
    expect(google.searchParams.get("client_id")).toBe("local-test-client.apps.googleusercontent.com");
    expect(google.searchParams.get("redirect_uri")).toBe(`${LOCAL.url}/auth/v1/callback`);
  });

  it("an OAuth user gets a profile from their Google name", async () => {
    // Simulate what Supabase stores after a successful Google login.
    const admin = adminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email: uniqueEmail("google"),
      email_confirm: true,
      user_metadata: { full_name: "Gia Google", avatar_url: "https://lh3.googleusercontent.com/a/x" },
      app_metadata: { provider: "google", providers: ["google"] },
    });
    expect(error).toBeNull();
    const { data: profile } = await admin.from("profiles").select("display_name, avatar_url").eq("id", data.user!.id).single();
    expect(profile).toEqual({ display_name: "Gia Google", avatar_url: "https://lh3.googleusercontent.com/a/x" });
  });
});

describe("public guest access", () => {
  it("guests get an anonymous session and an anonymous profile", async () => {
    const client = anonClient();
    const { data, error } = await client.auth.signInAnonymously();
    expect(error).toBeNull();
    expect(data.user?.is_anonymous).toBe(true);
    const { data: profile } = await client.from("profiles").select("is_anonymous").single();
    expect(profile?.is_anonymous).toBe(true);
  });
});
