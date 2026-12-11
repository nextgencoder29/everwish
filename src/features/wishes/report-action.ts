"use server";

import { z } from "zod";
import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { REPORT_REASONS, type ReportReason } from "./report-reasons";

/**
 * Reports a wish to Everwish moderators. Anyone with a session may report a
 * wish they can see (not their own); once per wish. The database checks all of
 * it again and records nothing about the reporter beyond their account id,
 * which moderators never see.
 */
export type ReportResult = { ok: true } | { ok: false; message: string };

const schema = z.object({
  wishId: z.uuid(),
  reason: z.enum(REPORT_REASONS.map((r) => r.value) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(500, "Please keep it under 500 characters.").optional(),
});

const COPY: Record<string, string> = {
  ALREADY_REPORTED: "You've already reported this wish. Thank you, our team will look at it.",
  OWN_WISH: "You can't report your own wish. You can delete it instead.",
  WISH_NOT_FOUND: "This wish was already removed.",
  INVALID_DETAILS: "Please keep it under 500 characters.",
};

export async function reportWish(input: z.input<typeof schema>): Promise<ReportResult> {
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Please choose a reason." };
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please reload the page and try again." };
  const { error } = await (await createClient()).rpc("report_wish", {
    p_wish_id: p.data.wishId,
    p_reason: p.data.reason,
    p_details: p.data.details || undefined,
  });
  if (error) return { ok: false, message: COPY[error.message] ?? "We couldn't send your report. Please try again." };
  return { ok: true };
}
