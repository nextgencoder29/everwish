import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { jobsEnv } from "@/lib/env.server";
import type { OutgoingEmail } from "./email-content";

/**
 * Sends one email, through the first provider that is set up:
 *   1. Resend's HTTP API: RESEND_API_KEY and EMAIL_FROM (needs a verified domain)
 *   2. SMTP, Gmail by default: SMTP_USER and SMTP_PASSWORD (a Gmail App Password);
 *      EMAIL_FROM is optional and defaults to "Everwish <SMTP_USER>"
 * Without either, isEmailConfigured() is false and the job sends nothing.
 */
type Provider =
  | { kind: "resend"; key: string; from: string }
  | { kind: "smtp"; host: string; port: number; user: string; password: string; from: string };

function provider(): Provider | null {
  const env = jobsEnv();
  if (env.RESEND_API_KEY && env.EMAIL_FROM) return { kind: "resend", key: env.RESEND_API_KEY, from: env.EMAIL_FROM };
  if (env.SMTP_USER && env.SMTP_PASSWORD) {
    return {
      kind: "smtp",
      host: env.SMTP_HOST ?? "smtp.gmail.com",
      port: env.SMTP_PORT ?? 465,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      from: env.EMAIL_FROM ?? `Everwish <${env.SMTP_USER}>`,
    };
  }
  return null;
}

export function isEmailConfigured() {
  return provider() !== null;
}

let transport: { key: string; t: Transporter } | null = null;
function smtpTransport(p: Extract<Provider, { kind: "smtp" }>) {
  const key = `${p.host}:${p.port}:${p.user}:${p.password}`; // in memory only; a new password gets a new transport
  if (transport?.key !== key) {
    transport = {
      key,
      t: nodemailer.createTransport({
        host: p.host,
        port: p.port,
        secure: p.port === 465, // 465: TLS from the start; other ports upgrade with STARTTLS when offered
        auth: { user: p.user, pass: p.password },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 20_000,
      }),
    };
  }
  return transport.t;
}

export async function sendEmail(mail: OutgoingEmail): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = provider();
  if (!p) return { ok: false, error: "EMAIL_NOT_CONFIGURED" };
  try {
    if (p.kind === "smtp") {
      await smtpTransport(p).sendMail({ from: p.from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
      return { ok: true };
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json", "Idempotency-Key": mail.ids.join(",").slice(0, 256) },
      body: JSON.stringify({ from: p.from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}` };
  } catch (e) {
    // Never echo credentials: nodemailer errors carry the server's reply, not the password.
    return { ok: false, error: (e instanceof Error ? e.message : "send failed").slice(0, 300) };
  }
}
