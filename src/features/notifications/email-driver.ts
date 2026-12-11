import "server-only";
import { jobsEnv } from "@/lib/env.server";
import type { OutgoingEmail } from "./email-content";

/**
 * Sends one email. Provider: Resend's HTTP API when RESEND_API_KEY and
 * EMAIL_FROM are set. Swap this file to use another provider; nothing else
 * changes. Without a provider, isEmailConfigured() is false and the job sends nothing.
 */
export function isEmailConfigured() {
  const env = jobsEnv();
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export async function sendEmail(mail: OutgoingEmail): Promise<{ ok: true } | { ok: false; error: string }> {
  const env = jobsEnv();
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { ok: false, error: "EMAIL_NOT_CONFIGURED" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": mail.ids.join(",").slice(0, 256) },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "send failed" };
  }
}
