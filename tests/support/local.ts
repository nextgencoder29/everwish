import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { PUBLISHABLE, SECRET, SUPABASE_URL } from "./local-env.mjs";

/** Local `supabase start` endpoints; keys come from the environment or .env.local. */
export const LOCAL = {
  url: SUPABASE_URL,
  publishableKey: PUBLISHABLE,
  secretKey: SECRET,
  mailpit: process.env.MAILPIT_URL ?? "http://127.0.0.1:54324",
  site: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
};

export function anonClient(): SupabaseClient<Database> {
  return createClient<Database>(LOCAL.url, LOCAL.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function adminClient(): SupabaseClient<Database> {
  return createClient<Database>(LOCAL.url, LOCAL.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@everwish.test`;

export const PASSWORD = "snowfall2026";

type MailpitSummary = { ID: string; Subject: string; Created: string };

/** Waits for the newest email to `to` (optionally matching a subject) and returns its HTML. */
export async function waitForEmail(to: string, subjectIncludes?: string, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${LOCAL.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages = [] } = (await res.json()) as { messages?: MailpitSummary[] };
    const match = messages.find((m) => !subjectIncludes || m.Subject.includes(subjectIncludes));
    if (match) {
      const full = (await (await fetch(`${LOCAL.mailpit}/api/v1/message/${match.ID}`)).json()) as { HTML: string; Subject: string };
      return full;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email to ${to} (${subjectIncludes ?? "any subject"}) within ${timeoutMs}ms`);
}

/** Pulls the first link out of an email body. */
export function firstLink(html: string): URL {
  const href = /href="([^"]+)"/.exec(html)?.[1];
  if (!href) throw new Error("No link in email");
  return new URL(href.replaceAll("&amp;", "&"));
}
