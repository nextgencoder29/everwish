"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getStaffRole, type StaffRole } from "@/features/auth/staff";
import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Administrative actions. Three layers check every call:
 *   1. here: the caller's staff role, read from the database (never the browser);
 *   2. the database function: require_staff() again, inside the same transaction;
 *   3. RLS: staff have no direct table access; everything goes through those functions.
 * Every change is written to the audit log by the database.
 */
export type AdminResult = { ok: true; message?: string } | { ok: false; message: string };

const uuid = z.uuid();
const reason = z.string().trim().max(300).optional();

const COPY: Record<string, string> = {
  FORBIDDEN: "You don't have permission to do that.",
  CANNOT_CHANGE_SELF: "You can't do that to your own account.",
  USER_NOT_FOUND: "That account doesn't exist anymore.",
  TREE_NOT_FOUND: "That tree doesn't exist anymore.",
  WISH_NOT_FOUND: "That wish doesn't exist anymore.",
  REPORT_NOT_FOUND: "That report doesn't exist anymore.",
  CANNOT_SUSPEND_ADMIN: "Admins can't be suspended. Change their role first.",
  CANNOT_DELETE_ADMIN: "Admins can't be deleted. Change their role first.",
  REPORT_CLOSED: "That report was already closed.",
};

const fail = (message: string): AdminResult => ({ ok: false, message });

async function as(min: StaffRole, run: (db: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: { message: string } | null; data?: unknown }>) {
  const role = await getStaffRole();
  if (!role || (min === "admin" && role !== "admin")) return { result: fail(COPY.FORBIDDEN), data: undefined };
  const { error, data } = await run(await createClient());
  if (error) return { result: fail(COPY[error.message] ?? "That didn't work. Please try again."), data: undefined };
  refresh();
  return { result: { ok: true } as AdminResult, data };
}

// ── Users (admins) ──────────────────────────────────────────────────────────

export async function setUserRole(userId: string, role: string): Promise<AdminResult> {
  const r = z.enum(["user", "moderator", "admin"]).safeParse(role);
  if (!uuid.safeParse(userId).success || !r.success) return fail("Invalid input.");
  return (await as("admin", (db) => db.rpc("admin_set_user_role", { p_user_id: userId, p_role: r.data }))).result;
}

export async function setUserSuspended(userId: string, suspended: boolean, why?: string): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success || !reason.safeParse(why).success) return fail("Invalid input.");
  return (await as("admin", (db) => db.rpc("admin_set_user_suspended", { p_user_id: userId, p_suspended: Boolean(suspended), p_reason: why || undefined }))).result;
}

export async function removeUserWishes(userId: string, why?: string): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success || !reason.safeParse(why).success) return fail("Invalid input.");
  const { result, data } = await as("admin", (db) => db.rpc("admin_remove_user_wishes", { p_user_id: userId, p_reason: why || undefined }));
  return result.ok ? { ok: true, message: `${data ?? 0} wishes removed.` } : result;
}

/**
 * Deletes an account for good: the database checks the caller and records it
 * (admin_prepare_user_deletion), then the auth user is deleted with the
 * service key, which removes their profile, trees and wishes with it.
 */
export async function deleteUser(userId: string): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success) return fail("Invalid input.");
  const me = await getSessionUser();
  if (me?.id === userId) return fail(COPY.CANNOT_CHANGE_SELF);
  const { result } = await as("admin", (db) => db.rpc("admin_prepare_user_deletion", { p_user_id: userId }));
  if (!result.ok) return result;
  const { error } = await createAdminClient().auth.admin.deleteUser(userId);
  if (error) return fail("The account couldn't be deleted. Please try again.");
  return { ok: true, message: "Account deleted." };
}

// ── Trees (admins) ──────────────────────────────────────────────────────────

export async function setTreeSuspended(treeId: string, suspended: boolean, why?: string): Promise<AdminResult> {
  if (!uuid.safeParse(treeId).success || !reason.safeParse(why).success) return fail("Invalid input.");
  return (await as("admin", (db) => db.rpc("admin_set_tree_suspended", { p_tree_id: treeId, p_suspended: Boolean(suspended), p_reason: why || undefined }))).result;
}

export async function setTreeAccepting(treeId: string, accepting: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(treeId).success) return fail("Invalid input.");
  return (await as("admin", (db) => db.rpc("admin_set_tree_accepting", { p_tree_id: treeId, p_accepting: Boolean(accepting) }))).result;
}

export async function deleteTree(treeId: string, why?: string): Promise<AdminResult> {
  if (!uuid.safeParse(treeId).success || !reason.safeParse(why).success) return fail("Invalid input.");
  return (await as("admin", (db) => db.rpc("admin_delete_tree", { p_tree_id: treeId, p_reason: why || undefined }))).result;
}

// ── Wishes, reports, spam (moderators and admins) ───────────────────────────

export async function setWishStatus(wishId: string, status: string, why?: string): Promise<AdminResult> {
  const s = z.enum(["visible", "hidden", "removed"]).safeParse(status);
  if (!uuid.safeParse(wishId).success || !s.success || !reason.safeParse(why).success) return fail("Invalid input.");
  return (await as("moderator", (db) => db.rpc("admin_set_wish_status", { p_wish_id: wishId, p_status: s.data, p_reason: why || undefined }))).result;
}

export async function resolveReport(reportId: string, action: string, note?: string): Promise<AdminResult> {
  const a = z.enum(["reviewing", "dismiss", "hide", "remove"]).safeParse(action);
  if (!uuid.safeParse(reportId).success || !a.success || !reason.safeParse(note).success) return fail("Invalid input.");
  return (await as("moderator", (db) => db.rpc("admin_resolve_report", { p_report_id: reportId, p_action: a.data, p_note: note || undefined }))).result;
}

export async function removeRepeatedText(sample: string, days: number): Promise<AdminResult> {
  if (!z.string().min(1).max(200).safeParse(sample).success) return fail("Invalid input.");
  const d = Math.min(90, Math.max(1, Math.trunc(Number(days) || 7)));
  const { result, data } = await as("moderator", (db) => db.rpc("admin_remove_repeated_text", { p_sample: sample, p_days: d }));
  return result.ok ? { ok: true, message: `${data ?? 0} copies removed.` } : result;
}
