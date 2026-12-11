/**
 * Email links with Supabase's DEFAULT templates (what a hosted project sends
 * until custom SMTP is set up and the templates in supabase/templates/ are pasted in).
 * Their links return with ?code=…, handled by /auth/callback.
 *
 * Skipped unless E2E_DEFAULT_TEMPLATES=1: the local stack normally uses the custom
 * templates (supabase/config.jsonc → auth.email.template). To run it, remove that
 * "template" block, restart Supabase (`npx supabase stop && npx supabase start`),
 * then run with E2E_DEFAULT_TEMPLATES=1.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000", MAILPIT = "http://127.0.0.1:54324", PW = "snowfall2026";
async function mail(to, subjectRe) {
  for (let i = 0; i < 60; i++) {
    const { messages = [] } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json();
    const m = messages.find((x) => subjectRe.test(x.Subject));
    if (m) { const { HTML, Subject } = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json(); return { subject: Subject, link: /href="([^"]+)"/.exec(HTML)[1].replaceAll("&amp;", "&") }; }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no mail " + subjectRe);
}

let b;
before(async () => (b = await chromium.launch()));
after(async () => b?.close());

test("default templates: confirm, reset password, and a link opened in another browser", { skip: process.env.E2E_DEFAULT_TEMPLATES !== "1" }, async () => {
  const ctx = await b.newContext(); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  const email = `deftpl-${Date.now()}@everwish.test`;

  // 1. sign up → default confirmation email → same browser → signed in on /me
  await p.goto(`${BASE}/sign-up`);
  await p.getByLabel("Your name").fill("Dee"); await p.getByLabel("Email").fill(email); await p.getByLabel("Password").fill(PW);
  await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL("**/sign-up/check-email**");
  const c = await mail(email, /confirm/i);
  console.log("confirm email:", c.subject, "→", new URL(c.link).pathname, "redirect_to:", new URL(c.link).searchParams.get("redirect_to"));
  assert.match(c.link, /\/auth\/v1\/verify/, "default template link");
  await p.goto(c.link); await p.waitForURL("**/me");
  assert.equal(await p.getByTestId("me-heading").textContent(), "Hi, Dee");
  console.log("1 OK: confirmed and signed in on /me");

  // 2. reset password (signed out) → default recovery email → /reset-password → new password works
  await p.getByRole("button", { name: "Sign out" }).click(); await p.waitForURL(`${BASE}/`);
  await p.goto(`${BASE}/forgot-password`); await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Send reset link" }).click(); await p.getByText("If an account exists for that email").waitFor();
  const r = await mail(email, /reset/i);
  console.log("reset email:", r.subject);
  await p.goto(r.link); await p.waitForURL("**/reset-password");
  await p.getByLabel("New password", { exact: true }).fill("newsnow2026"); await p.getByLabel("Confirm new password").fill("newsnow2026");
  await p.getByRole("button", { name: /new password|save|update/i }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/reset-password"));
  console.log("2 OK: password changed, now at", new URL(p.url()).pathname);
  await ctx.close();
  const c2 = await b.newContext(); const p2 = await c2.newPage(); p2.setDefaultTimeout(15000);
  await p2.goto(`${BASE}/sign-in`); await p2.getByLabel("Email").fill(email); await p2.getByLabel("Password").fill("newsnow2026");
  await p2.getByRole("button", { name: "Sign in" }).click(); await p2.waitForURL("**/me");
  console.log("2 OK: signs in with the new password");

  // 3. sign-up link opened in a different browser → clear message, account still confirmed
  const email3 = `deftpl3-${Date.now()}@everwish.test`;
  const c3 = await b.newContext(); const p3 = await c3.newPage(); p3.setDefaultTimeout(15000);
  await p3.goto(`${BASE}/sign-up`);
  await p3.getByLabel("Your name").fill("Eve"); await p3.getByLabel("Email").fill(email3); await p3.getByLabel("Password").fill(PW);
  await p3.getByRole("button", { name: "Create account" }).click(); await p3.waitForURL("**/sign-up/check-email**");
  const l3 = (await mail(email3, /confirm/i)).link;
  const other = await (await b.newContext()).newPage(); other.setDefaultTimeout(15000);
  await other.goto(l3); await other.waitForURL("**/auth/error**");
  const msg = await other.getByTestId("auth-error-reason").textContent();
  console.log("3 message:", msg);
  assert.match(msg, /same browser/);
  await other.goto(`${BASE}/sign-in`); await other.getByLabel("Email").fill(email3); await other.getByLabel("Password").fill(PW);
  await other.getByRole("button", { name: "Sign in" }).click(); await other.waitForURL("**/me");
  console.log("3 OK: email was confirmed; signing in works in the other browser");
});
