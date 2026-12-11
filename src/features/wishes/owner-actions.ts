"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";

/**
 * The tree owner's actions on a wish. Authorization happens twice: here (a
 * registered account must be signed in) and in the database, which checks that
 * the caller owns the wish's tree and answers "not found" otherwise.
 */
export type OwnerActionResult = { ok: true } | { ok: false; message: string };

const wishId = z.uuid();

const COPY: Record<string, string> = {
  WISH_NOT_FOUND: "This wish doesn't exist anymore, or it isn't on your tree.",
  FORBIDDEN: "You can only manage wishes on your own tree.",
  PIN_LIMIT: "You can pin up to 12 wishes. Unpin one first.",
};

async function run(id: string, call: (db: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ error: { message: string } | null }>) {
  if (!wishId.safeParse(id).success) return { ok: false, message: COPY.WISH_NOT_FOUND } as const;
  const user = await getSessionUser();
  if (!user || user.isGuest) return { ok: false, message: "Please sign in to manage your wishes." } as const;
  const { error } = await call(await createClient());
  if (error) return { ok: false, message: COPY[error.message] ?? "That didn't work. Please try again." } as const;
  refresh();
  return { ok: true } as const;
}

export async function setWishPinned(id: string, pinned: boolean): Promise<OwnerActionResult> {
  return run(id, (db) => db.rpc("set_wish_pinned", { p_wish_id: id, p_pinned: Boolean(pinned) }));
}

export async function setWishHidden(id: string, hidden: boolean): Promise<OwnerActionResult> {
  return run(id, (db) => db.rpc("set_wish_status", { p_wish_id: id, p_status: hidden ? "hidden" : "visible" }));
}

export async function deleteWish(id: string): Promise<OwnerActionResult> {
  return run(id, (db) => db.rpc("owner_delete_wish", { p_wish_id: id }));
}
