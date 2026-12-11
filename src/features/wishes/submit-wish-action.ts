"use server";

import { headers } from "next/headers";
import { getSessionUser } from "@/features/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkFormToken, clientAddress, clientHash } from "./form-token";
import { submitError, submitWishSchema, type SubmitWishInput, type SubmitWishResult } from "./rules";

/**
 * Hangs a wish on a tree. The only way a wish gets written:
 *
 *  1. validate every field again on the server (the browser's checks are a courtesy)
 *  2. honeypot field empty, form token genuine and not too fresh / too old
 *  3. the visitor has a session: a registered account, or the anonymous guest
 *     session the browser starts first (so they can find their wish again)
 *  4. submit_wish (server-only in the database) re-checks everything, applies the
 *     rate limits (per writer and per hashed client address), spam and duplicate
 *     rules, saves the wish with its tree and updates the tree's counter.
 */
export async function submitWish(input: SubmitWishInput): Promise<SubmitWishResult> {
  const parsed = submitWishSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0] === "wish" ? (issue.path[1] as keyof SubmitWishInput["wish"]) : undefined;
    return { ok: false, code: "INVALID_INPUT", message: issue?.message ?? "Some details need another look.", field };
  }
  const { slug, wish, submissionKey, formToken, website } = parsed.data;
  const hash = clientHash(clientAddress(await headers())) ?? undefined;

  if (website) return refuse("BOT_SUSPECTED", slug, null, hash);
  const token = checkFormToken(formToken, slug);
  if (token === "expired") return refuse("FORM_EXPIRED", slug, null, hash);
  if (token !== "ok") return refuse("BOT_SUSPECTED", slug, null, hash);

  const user = await getSessionUser();
  if (!user) return submitError("SESSION_REQUIRED");

  const signed = !wish.anonymous;
  const { data, error } = await createAdminClient()
    .rpc("submit_wish", {
      p_author_id: user.id,
      p_slug: slug,
      p_message: wish.message,
      p_decoration_id: wish.decorationId,
      p_design_id: wish.designId,
      p_identity_mode: signed ? "signed" : "secret",
      p_signature: signed ? wish.senderName : undefined,
      p_is_public: wish.isPublic,
      p_submission_key: submissionKey,
      p_client_hash: hash,
    })
    .single();

  if (error || !data) return refuse(error?.message ?? "UNKNOWN", slug, user.id, hash);
  return {
    ok: true,
    wishId: data.wish_id,
    page: data.page,
    wishNumber: data.wish_number,
    wishCount: data.wish_count,
    replayed: data.replayed,
  };
}

/** Refused attempts the staff spam monitor counts (never the message, never an address). */
const ABUSE_KIND = {
  SPAM_DETECTED: "spam",
  RATE_LIMITED: "rate_limited",
  DUPLICATE_WISH: "duplicate",
  BOT_SUSPECTED: "bot",
  FORM_EXPIRED: "form_expired",
  ACCOUNT_SUSPENDED: "suspended",
} as const;

async function refuse(code: string, slug: string, userId: string | null, hash: string | undefined) {
  const kind = ABUSE_KIND[code as keyof typeof ABUSE_KIND];
  if (kind) {
    // Monitoring must never block or slow the visitor's answer much; failures are ignored.
    await createAdminClient()
      .rpc("log_abuse_event", { p_kind: kind, p_slug: slug, p_user_id: userId ?? undefined, p_client_hash: hash })
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return submitError(code);
}
