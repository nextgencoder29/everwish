import "server-only";
import { z } from "zod";

/** Server-only secrets. Importing this file from a Client Component is a build error. */
const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(20),
});

export function serverEnv() {
  return serverSchema.parse({ SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY });
}

/**
 * Optional settings for notification emails and scheduled jobs. Everything
 * works without them: emails are then logged and marked skipped instead of sent,
 * and the job route refuses every call.
 */
const jobsSchema = z.object({
  /** Bearer secret the scheduler sends to /api/jobs/* (at least 32 characters). */
  JOBS_SECRET: z.string().min(32).optional(),
  /** Set by Vercel for its scheduler, which sends it as "Authorization: Bearer …"; accepted like JOBS_SECRET. */
  CRON_SECRET: z.string().min(32).optional(),
  /** Resend API key: set it to send real emails. */
  RESEND_API_KEY: z.string().min(10).optional(),
  /** Sender, e.g. "Everwish <hello@your-domain.com>" (a domain verified with the provider). With Gmail it defaults to the Gmail address. */
  EMAIL_FROM: z.string().min(3).optional(),
  /** SMTP login, e.g. a Gmail address: used when RESEND_API_KEY isn't set. */
  SMTP_USER: z.string().min(3).optional(),
  /** SMTP password; for Gmail an App Password (Google Account → Security → App passwords). */
  SMTP_PASSWORD: z.string().min(8).optional(),
  /** Defaults to Gmail's server: smtp.gmail.com, port 465. */
  SMTP_HOST: z.string().min(3).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
});

export function jobsEnv() {
  const blank = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);
  return jobsSchema.parse({
    JOBS_SECRET: blank(process.env.JOBS_SECRET),
    CRON_SECRET: blank(process.env.CRON_SECRET),
    RESEND_API_KEY: blank(process.env.RESEND_API_KEY),
    EMAIL_FROM: blank(process.env.EMAIL_FROM),
    SMTP_USER: blank(process.env.SMTP_USER),
    SMTP_PASSWORD: blank(process.env.SMTP_PASSWORD)?.replace(/\s+/g, ""), // Google shows app passwords in groups of four
    SMTP_HOST: blank(process.env.SMTP_HOST),
    SMTP_PORT: blank(process.env.SMTP_PORT),
  });
}
