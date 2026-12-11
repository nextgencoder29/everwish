/**
 * Site audit: every route, as a visitor, an owner and an admin, on a phone, a
 * tablet and a desktop. For each page it records:
 *   - JavaScript errors and console errors
 *   - failed requests (HTTP 4xx/5xx or network failures) other than the expected 404s
 *   - images that didn't load
 *   - sideways scrolling (content wider than the screen)
 *   - security headers
 *   - timings (first byte, DOM ready, largest contentful paint) and JavaScript transferred
 * The report is written to E2E_AUDIT_REPORT (JSON) when set; assertions fail on any problem.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { SECRET, PUBLISHABLE } from "../support/local-env.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SUPABASE = "http://127.0.0.1:54321";
const PASSWORD = "snowfall2026";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function rest(path, { method = "GET", body, token = SECRET, key = SECRET } = {}) {
  const res = await fetch(`${SUPABASE}${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${text}`);
  return text ? JSON.parse(text) : null;
}
async function account(name, role) {
  const email = `audit-${uid()}@everwish.test`;
  await rest("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } } });
  const session = await rest("/auth/v1/token?grant_type=password", { method: "POST", key: PUBLISHABLE, token: PUBLISHABLE, body: { email, password: PASSWORD } });
  if (role) await rest(`/rest/v1/profiles?id=eq.${session.user.id}`, { method: "PATCH", body: { role } });
  const rpc = (fn, body) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", key: PUBLISHABLE, token: session.access_token, body });
  return { email, id: session.user.id, rpc };
}

const VIEWPORTS = {
  phone: { width: 375, height: 740, isMobile: true, hasTouch: true },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  desktop: { width: 1366, height: 900 },
};

// Expected failures: missing music files (none delivered yet) and the 404 page itself.
const EXPECTED_FAILURE = [/\/audio\//, /\/does-not-exist/, /\/tree\/nobody_/];

let browser;
const report = [];
let fx;

before(async () => {
  browser = await chromium.launch();
  const owner = await account("Audrey");
  const admin = await account("Ada", "admin");
  const fans = await Promise.all(["Finn", "Gail", "Hugo"].map((n) => account(n)));
  const username = `audrey_${uid()}`.slice(0, 20);
  const [tree] = await owner.rpc("publish_tree", {
    p_request_id: crypto.randomUUID(), p_username: username, p_display_name: "Audrey", p_owner_name: "Audrey",
    p_title: "Audrey's Tree", p_template_id: "golden-luxe", p_background_id: "aurora-sky", p_music_track_id: "winter-night",
    p_lights_enabled: true, p_starter_decorations: ["bauble-red", "bell", "star-gold"],
  });
  for (let i = 0; i < 14; i++) {
    await rest("/rest/v1/rpc/submit_wish", { method: "POST", body: {
      p_author_id: fans[i % 3].id, p_slug: tree.slug, p_message: `Audit wish ${i} ${uid()}`, p_decoration_id: ["bauble-gold", "heart", "gift-red"][i % 3],
      p_design_id: "holly", p_identity_mode: i % 2 ? "signed" : "secret", p_signature: i % 2 ? ["Finn", "Gail", "Hugo"][i % 3] : null, p_is_public: true,
    } });
  }
  fx = { owner, admin, username, slug: tree.slug };
});

after(async () => {
  await browser?.close();
  if (process.env.E2E_AUDIT_REPORT) writeFileSync(process.env.E2E_AUDIT_REPORT, JSON.stringify(report, null, 2));
});

async function signedIn(email, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch });
  const page = await context.newPage();
  if (email) {
    await page.goto(`${BASE}/sign-in`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
  }
  return { context, page };
}

/** Opens one page and collects every problem on it. */
async function audit(page, path, { device, who, expectStatus = 200 }) {
  const problems = [];
  const failed = [];
  // A failed load the browser logs for a request we expect to fail (missing music files, the 404 test pages) is not a problem.
  const onConsole = (m) =>
    m.type() === "error" &&
    !(/Failed to load resource/.test(m.text()) && EXPECTED_FAILURE.some((re) => re.test(m.location().url ?? ""))) &&
    problems.push(`console: ${m.text().slice(0, 200)}`);
  const onError = (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`);
  const onResponse = (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`);
  const onFailed = (r) => !/net::ERR_ABORTED/.test(r.failure()?.errorText ?? "") && failed.push(`failed ${r.url()} ${r.failure()?.errorText}`);
  page.on("console", onConsole);
  page.on("pageerror", onError);
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);

  const res = await page.goto(`${BASE}${path}`, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(400);

  if (res.status() !== expectStatus) problems.push(`status ${res.status()} (expected ${expectStatus})`);
  const h = res.headers();
  const metrics = await page.evaluate(async () => {
    const nav = performance.getEntriesByType("navigation")[0];
    const lcp = await new Promise((resolve) => {
      let last = 0;
      try {
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (last = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {}
      setTimeout(() => resolve(last), 100);
    });
    const js = performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".js")).reduce((n, r) => n + (r.transferSize || 0), 0);
    const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.currentSrc || i.src);
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const wide = overflow > 1 ? [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed").slice(0, 3).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`) : [];
    return { ttfb: Math.round(nav.responseStart), domReady: Math.round(nav.domContentLoadedEventEnd), lcp: Math.round(lcp), jsKB: Math.round(js / 1024), broken, overflow, wide };
  });
  if (metrics.broken.length) problems.push(`broken images: ${metrics.broken.join(", ")}`);
  if (metrics.overflow > 1) problems.push(`sideways scroll ${metrics.overflow}px: ${metrics.wide.join(" | ")}`);
  for (const f of failed) if (!EXPECTED_FAILURE.some((re) => re.test(f)) && !(f.includes(path) && expectStatus === 404)) problems.push(`request ${f}`);
  const headers = {
    frame: Boolean(h["x-frame-options"] || /frame-ancestors/.test(h["content-security-policy"] ?? "")),
    nosniff: h["x-content-type-options"] === "nosniff",
    referrer: Boolean(h["referrer-policy"]),
    poweredBy: Boolean(h["x-powered-by"]),
  };
  if (!headers.frame) problems.push("header: no clickjacking protection");
  if (!headers.nosniff) problems.push("header: no X-Content-Type-Options");
  if (!headers.referrer) problems.push("header: no Referrer-Policy");
  if (headers.poweredBy) problems.push("header: X-Powered-By leaks the framework");

  page.off("console", onConsole);
  page.off("pageerror", onError);
  page.off("response", onResponse);
  page.off("requestfailed", onFailed);
  report.push({ path, device, who, status: res.status(), ...metrics, problems });
  return problems;
}

const PUBLIC = () => [
  ["/"], ["/sign-in"], ["/sign-up"], ["/sign-up/check-email"], ["/forgot-password"], ["/reset-password"], ["/auth/error"],
  [`/tree/${fx.username}`], [`/tree/${fx.username}/${fx.slug}`], [`/tree/${fx.username}/${fx.slug}?page=2`], [`/tree/${fx.username}/${fx.slug}/wish`],
  ["/does-not-exist", 404], [`/tree/nobody_${uid()}`.slice(0, 26), 200],
];
const OWNER = () => [["/"], ["/me"], ["/me/notifications"], ["/me/settings"], ["/create"], [`/t/${fx.slug}/edit`], [`/t/${fx.slug}/wishes`], [`/t/${fx.slug}/settings`], [`/tree/${fx.username}/${fx.slug}`]];
const ADMIN = () => ["/admin", "/admin/reports", "/admin/wishes", "/admin/spam", "/admin/users", "/admin/trees", "/admin/audit"].map((p) => [p]);

describe("site audit", () => {
  for (const [device, viewport] of Object.entries(VIEWPORTS)) {
    test(`${device}: visitor pages`, async () => {
      const { context, page } = await signedIn(null, viewport);
      const all = [];
      for (const [path, status] of PUBLIC()) all.push(...(await audit(page, path, { device, who: "visitor", expectStatus: status ?? 200 })).map((p) => `${path}: ${p}`));
      await context.close();
      assert.deepEqual(all, []);
    });
    test(`${device}: owner pages`, async () => {
      const { context, page } = await signedIn(fx.owner.email, viewport);
      const all = [];
      for (const [path] of OWNER()) all.push(...(await audit(page, path, { device, who: "owner" })).map((p) => `${path}: ${p}`));
      await context.close();
      assert.deepEqual(all, []);
    });
    test(`${device}: admin pages`, async () => {
      const { context, page } = await signedIn(fx.admin.email, viewport);
      const all = [];
      for (const [path] of ADMIN()) all.push(...(await audit(page, path, { device, who: "admin" })).map((p) => `${path}: ${p}`));
      await context.close();
      assert.deepEqual(all, []);
    });
  }

  test("API routes answer with the right status and never leak errors", async () => {
    const checks = [
      ["GET", "/api/notifications", 200],
      ["GET", "/api/admin/overview", 401],
      ["GET", "/api/jobs/notifications", 401],
      ["POST", "/api/jobs/notifications", 401],
      ["POST", "/api/jobs/notifications/daily", 401],
      ["GET", `/tree/${fx.username}/${fx.slug}/image`, 200],
      ["GET", `/tree/${fx.username}/${fx.slug}/image?format=story`, 200],
      ["GET", "/auth/confirm?token_hash=x&type=email", 307],
      ["GET", "/auth/callback", 307],
    ];
    const bad = [];
    for (const [method, path, want] of checks) {
      const res = await fetch(`${BASE}${path}`, { method, redirect: "manual" });
      const body = await res.text();
      if (res.status !== want) bad.push(`${method} ${path}: ${res.status} (expected ${want})`);
      if (/stack|at \w+ \(|PGRST|postgres/i.test(body) && !path.includes("/image")) bad.push(`${method} ${path}: leaks internals`);
    }
    assert.deepEqual(bad, []);
  });
});
