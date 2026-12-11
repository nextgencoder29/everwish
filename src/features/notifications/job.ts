import "server-only";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { composeEmails, type ClaimedEmail } from "./email-content";
import { isEmailConfigured, sendEmail } from "./email-driver";

export type JobReport = { christmasAlerts: number; emailConfigured: boolean; batch: "instant" | "daily"; sent: number; failed: number };

/**
 * The notification job, run by the scheduler:
 *  1. on Christmas Day, queue one "your wishes are open" alert per tree (idempotent);
 *  2. send due emails (instant ones every run; the daily summary once a day).
 * Claimed emails are locked, so two overlapping runs never send the same one.
 */
export async function runNotificationJob(batch: "instant" | "daily", limit = 100): Promise<JobReport> {
  const db = createAdminClient();
  const { data: christmasAlerts, error: xmasError } = await db.rpc("queue_christmas_notifications");
  if (xmasError) throw new Error(`queue_christmas_notifications: ${xmasError.message}`);

  const report: JobReport = { christmasAlerts: christmasAlerts ?? 0, emailConfigured: isEmailConfigured(), batch, sent: 0, failed: 0 };
  if (!report.emailConfigured) return report;

  const { data: rows, error } = await db.rpc("claim_notification_emails", { p_frequency: batch, p_limit: limit });
  if (error) throw new Error(`claim_notification_emails: ${error.message}`);

  for (const mail of composeEmails((rows ?? []) as ClaimedEmail[], batch, publicEnv.NEXT_PUBLIC_SITE_URL)) {
    const res = await sendEmail(mail);
    await db.rpc("complete_notification_emails", { p_ids: mail.ids, p_ok: res.ok, p_error: res.ok ? undefined : res.error });
    if (res.ok) report.sent += mail.ids.length;
    else report.failed += mail.ids.length;
  }
  return report;
}
