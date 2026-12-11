/**
 * End-to-end authentication flows in a real browser against the production build,
 * the local Supabase stack and Mailpit.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { SECRET, PUBLISHABLE } from "../support/local-env.mjs";

// The machine's preinstalled Playwright is resolved like CommonJS (it lives on NODE_PATH).
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SUPABASE = "http://127.0.0.1:54321";
const MAILPIT = "http://127.0.0.1:54324";
const PASSWORD = "snowfall2026";

const email = (tag) => `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@everwish.test`;

async function admin(path, body, method = "POST") {
  const res = await fetch(`${SUPABASE}${path}`, {
    method,
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json)}`);
  return json;
}

const createConfirmedUser = async (tag, name = tag) => {
  const address = email(tag);
  const user = await admin("/auth/v1/admin/users", {
    email: address, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name },
  });
  return { id: user.id, email: address };
};

async function latestLink(to, subject) {
  for (let i = 0; i < 60; i++) {
    const { messages = [] } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json();
    const m = messages.find((x) => x.Subject.includes(subject));
    if (m) {
      const { HTML } = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
      return /href="([^"]+)"/.exec(HTML)[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no "${subject}" email for ${to}`);
}

async function signInViaUi(page, address, password = PASSWORD, next) {
  await page.goto(`${BASE}/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

let browser;
before(async () => (browser = await chromium.launch()));
after(async () => browser?.close());

const fresh = async () => {
  const context = await browser.newContext();
  context.setDefaultTimeout(15_000);
  return { context, page: await context.newPage() };
};

describe("protected owner routes", () => {
  test("signed-out visitors are sent to sign-in with a return path", async () => {
    const { context, page } = await fresh();
    await page.goto(`${BASE}/me`);
    assert.equal(new URL(page.url()).pathname, "/sign-in");
    assert.equal(new URL(page.url()).searchParams.get("next"), "/me");
    await context.close();
  });

  test("owner opens settings; another user is bounced to the public tree; sign-in returns to settings", async () => {
    const owner = await createConfirmedUser("owner", "Olive");
    const other = await createConfirmedUser("other", "Otto");
    const [tree] = await admin("/rest/v1/trees", { owner_id: owner.id, template_id: "classic-pine", title: "Olive's tree", owner_name: "Olive" });

    const o = await fresh();
    await o.page.goto(`${BASE}/t/${tree.slug}/settings`);
    assert.equal(new URL(o.page.url()).searchParams.get("next"), `/t/${tree.slug}/settings`);
    await signInViaUi(o.page, owner.email, PASSWORD, `/t/${tree.slug}/settings`);
    await o.page.waitForURL(`**/t/${tree.slug}/settings`);
    assert.equal(await o.page.getByTestId("settings-heading").textContent(), "Olive's tree");
    await o.context.close();

    const x = await fresh();
    await signInViaUi(x.page, other.email);
    await x.page.waitForURL("**/me");
    await x.page.goto(`${BASE}/t/${tree.slug}/settings`);
    await x.page.waitForURL(`**/t/${tree.slug}`);
    assert.equal(await x.page.getByTestId("tree-title").textContent(), "Olive's tree");
    assert.equal(await x.page.getByTestId("owner-badge").count(), 0);
    await x.context.close();
  });

  test("guests with an anonymous session still cannot reach owner pages", async () => {
    const { context, page } = await fresh();
    // Create an anonymous (guest) session — what ensureGuestSession() does in the wish flow —
    // and install it as the cookie @supabase/ssr would write.
    const anon = await (await fetch(`${SUPABASE}/auth/v1/signup`, {
      method: "POST", headers: { apikey: PUBLISHABLE, "Content-Type": "application/json" }, body: "{}",
    })).json();
    assert.equal(anon.user.is_anonymous, true);
    const value = "base64-" + Buffer.from(JSON.stringify(anon)).toString("base64url");
    await context.addCookies([{ name: "sb-127-auth-token", value, url: BASE }]);
    await page.goto(`${BASE}/me`);
    assert.equal(new URL(page.url()).pathname, "/sign-in");
    await context.close();
  });
});

describe("public guest access", () => {
  test("anyone can open a tree link without an account; unknown links 404", async () => {
    const owner = await createConfirmedUser("pub");
    const [tree] = await admin("/rest/v1/trees", { owner_id: owner.id, template_id: "snowy-pine", title: "Public tree", owner_name: "P" });
    const { context, page } = await fresh();
    await page.goto(`${BASE}/t/${tree.slug}`);
    await page.getByTestId("tree-title").waitFor();
    assert.equal(await page.getByTestId("tree-title").textContent(), "Public tree");
    assert.equal(await page.getByTestId("tree-wish-count").textContent(), "0 wishes · Page 1 of 1");
    await page.goto(`${BASE}/t/noSuchTree`);
    assert.match(await page.locator("body").innerText(), /404|could not be found/i);
    await context.close();
  });
});

describe("email sign-up, confirmation, session persistence, logout", () => {
  test("full journey through the UI", async () => {
    const address = email("journey");
    const { context, page } = await fresh();

    await page.goto(`${BASE}/sign-up`);
    // client-side validation (React Hook Form + Zod)
    await page.getByRole("button", { name: "Create account" }).click();
    assert.equal(await page.getByText("Tell us your name").count(), 1);
    await page.getByLabel("Your name").fill("Juniper");
    await page.getByLabel("Email").fill(address);
    await page.getByLabel("Password").fill("allletters");
    await page.getByRole("button", { name: "Create account" }).click();
    assert.equal(await page.getByText("Include at least one number").count(), 1);

    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/sign-up/check-email**");
    assert.equal(await page.getByTestId("check-email-address").textContent(), address);

    // unconfirmed accounts cannot sign in yet
    await signInViaUi(page, address);
    await page.getByText("Please confirm your email first").waitFor();

    // open the confirmation email link (works in any browser: token_hash flow)
    const link = await latestLink(address, "Confirm your Everwish account");
    await page.goto(link);
    await page.waitForURL("**/me");
    assert.equal(await page.getByTestId("me-heading").textContent(), "Hi, Juniper");

    // session persists across reloads and new tabs
    await page.reload();
    assert.equal(await page.getByTestId("me-email").textContent(), address);
    const tab2 = await context.newPage();
    await tab2.goto(`${BASE}/me`);
    assert.equal(await tab2.getByTestId("me-email").textContent(), address);

    // signed-in users skip the sign-in page
    await tab2.goto(`${BASE}/sign-in`);
    assert.equal(new URL(tab2.url()).pathname, "/me");

    // logout
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${BASE}/`);
    await page.goto(`${BASE}/me`);
    assert.equal(new URL(page.url()).pathname, "/sign-in");
    await context.close();
  });

  test("duplicate sign-up shows the same screen (no account enumeration)", async () => {
    const existing = await createConfirmedUser("dup");
    const { context, page } = await fresh();
    await page.goto(`${BASE}/sign-up`);
    await page.getByLabel("Your name").fill("Someone");
    await page.getByLabel("Email").fill(existing.email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/sign-up/check-email**");
    await context.close();
  });
});

describe("email login", () => {
  test("wrong password shows an error; correct password signs in; open redirects are ignored", async () => {
    const user = await createConfirmedUser("login", "Lumi");
    const { context, page } = await fresh();
    await signInViaUi(page, user.email, "wrongpass1");
    await page.getByText("That email and password don't match.").waitFor();
    await signInViaUi(page, user.email, PASSWORD, "//evil.example/steal");
    await page.waitForURL("**/me");
    assert.equal(new URL(page.url()).host, new URL(BASE).host);
    // A tab inside the path: browsers drop it, which would turn "/\t/evil" into "//evil"
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${BASE}/`);
    await signInViaUi(page, user.email, PASSWORD, "/\t/evil.example/steal");
    await page.waitForURL("**/me");
    assert.equal(new URL(page.url()).host, new URL(BASE).host);
    // The email-link and OAuth return points apply the same rule
    for (const route of ["/auth/confirm?token_hash=x&type=email&next=", "/auth/callback?code=x&next="]) {
      const res = await fetch(`${BASE}${route}${encodeURIComponent("/\t/evil.example")}`, { redirect: "manual" });
      assert.equal(new URL(res.headers.get("location"), BASE).host, new URL(BASE).host, route);
    }
    await context.close();
  });
});

describe("password reset", () => {
  test("request → email → choose new password → sign in with it; link can't be reused", async () => {
    const user = await createConfirmedUser("reset", "Remy");
    const { context, page } = await fresh();
    await page.goto(`${BASE}/forgot-password`);
    await page.getByLabel("Email").fill(user.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByText("If an account exists for that email").waitFor();

    const link = await latestLink(user.email, "Reset your Everwish password");
    await page.goto(link);
    await page.waitForURL("**/reset-password");
    await page.getByLabel("New password", { exact: true }).fill("newsnow2026");
    await page.getByLabel("Confirm new password").fill("newsnow2027");
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.getByText("Passwords don't match").waitFor();
    await page.getByLabel("Confirm new password").fill("newsnow2026");
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.waitForURL("**/me?password=updated");
    await page.getByText("Your password has been updated.").waitFor();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(`${BASE}/`);

    await signInViaUi(page, user.email, PASSWORD);
    await page.getByText("That email and password don't match.").waitFor();
    await signInViaUi(page, user.email, "newsnow2026");
    await page.waitForURL("**/me");

    const second = await fresh();
    await second.page.goto(link);
    await second.page.waitForURL("**/auth/error**");
    await second.context.close();
    await context.close();
  });

  test("unknown emails get the same answer", async () => {
    const { context, page } = await fresh();
    await page.goto(`${BASE}/forgot-password`);
    await page.getByLabel("Email").fill(email("nobody"));
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByText("If an account exists for that email").waitFor();
    await context.close();
  });

  test("opening /reset-password without a recovery session shows 'link expired'", async () => {
    const { context, page } = await fresh();
    await page.goto(`${BASE}/reset-password`);
    await page.getByTestId("reset-expired").waitFor();
    await context.close();
  });
});

describe("Google login", () => {
  test("button sends the browser to Google with PKCE via Supabase", async () => {
    const { context, page } = await fresh();
    // Redirect chains can't be intercepted, so record the request to Google's consent screen
    // and abort it (the local OAuth client id is a placeholder that Google would reject).
    let googleUrl;
    page.on("request", (req) => {
      if (req.url().startsWith("https://accounts.google.com/o/oauth2/")) googleUrl ??= new URL(req.url());
    });
    await page.goto(`${BASE}/sign-in?next=/t/abc/settings`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await page.waitForURL(/accounts\.google\.com/);
    assert.ok(googleUrl, "browser was sent to Google");
    assert.equal(googleUrl.searchParams.get("client_id"), "local-test-client.apps.googleusercontent.com");
    assert.equal(googleUrl.searchParams.get("redirect_uri"), `${SUPABASE}/auth/v1/callback`);
    const cookies = await context.cookies(BASE);
    assert.ok(cookies.some((c) => c.name.endsWith("-auth-token-code-verifier")), "PKCE verifier cookie set");
    await context.close();
  });

  test("callback without a valid code shows a friendly error", async () => {
    const { context, page } = await fresh();
    await page.goto(`${BASE}/auth/callback?code=bogus`);
    await page.waitForURL("**/auth/error**");
    await page.getByTestId("auth-error-reason").waitFor();
    await context.close();
  });
});
