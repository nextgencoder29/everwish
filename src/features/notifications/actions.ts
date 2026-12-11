"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";

/**
 * Inbox and settings actions. The database only ever touches the caller's own
 * rows (auth.uid()), so these only check the input and that someone is signed in.
 */
export type ActionResult = { ok: true } | { ok: false; message: string };

const ids = z.array(z.uuid()).max(200);
const id = z.uuid();

async function registered() {
  const user = await getSessionUser();
  return user && !user.isGuest ? user : null;
}

const fail = (message = "That didn't work. Please try again.") => ({ ok: false, message }) as const;

/** Marks the given notifications (or all of them) read. */
export async function markNotificationsRead(only?: string[]): Promise<ActionResult> {
  if (only !== undefined && !ids.safeParse(only).success) return fail();
  if (!(await registered())) return fail("Please sign in.");
  const { error } = await (await createClient()).rpc("mark_notifications_read", { p_ids: only });
  if (error) return fail();
  refresh();
  return { ok: true };
}

export async function markNotificationUnread(notificationId: string): Promise<ActionResult> {
  if (!id.safeParse(notificationId).success) return fail();
  if (!(await registered())) return fail("Please sign in.");
  const { error } = await (await createClient()).rpc("mark_notification_unread", { p_id: notificationId });
  if (error) return fail();
  refresh();
  return { ok: true };
}

export async function deleteNotification(notificationId: string): Promise<ActionResult> {
  if (!id.safeParse(notificationId).success) return fail();
  if (!(await registered())) return fail("Please sign in.");
  const { error } = await (await createClient()).rpc("delete_notification", { p_id: notificationId });
  if (error) return fail();
  refresh();
  return { ok: true };
}

const preferencesSchema = z.object({
  newWishInApp: z.boolean(),
  newWishEmail: z.enum(["off", "instant", "daily"]),
  christmasInApp: z.boolean(),
  christmasEmail: z.boolean(),
  reportUpdatesInApp: z.boolean(),
});

export async function saveNotificationPreferences(input: z.input<typeof preferencesSchema>): Promise<ActionResult> {
  const p = preferencesSchema.safeParse(input);
  if (!p.success) return fail("Please choose valid options.");
  if (!(await registered())) return fail("Please sign in with your account to change notification settings.");
  const { error } = await (await createClient()).rpc("set_notification_preferences", {
    p_new_wish_in_app: p.data.newWishInApp,
    p_new_wish_email: p.data.newWishEmail,
    p_christmas_in_app: p.data.christmasInApp,
    p_christmas_email: p.data.christmasEmail,
    p_report_updates_in_app: p.data.reportUpdatesInApp,
  });
  if (error) return fail(error.message === "REGISTERED_ACCOUNT_REQUIRED" ? "Notification settings need an account with an email address." : undefined);
  return { ok: true };
}

/** Whether my name may appear on Top Fans boards (all trees). */
export async function setShowOnLeaderboards(show: boolean): Promise<ActionResult> {
  const user = await registered();
  if (!user) return fail("Please sign in.");
  const { error } = await (await createClient()).from("profiles").update({ show_on_leaderboards: Boolean(show) }).eq("id", user.id);
  if (error) return fail();
  return { ok: true };
}
