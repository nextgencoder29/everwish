"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Opens one wish on a public tree. The database's read_wish decides what this
 * visitor may see:
 *   - the writer: always
 *   - the tree owner: once the wish has opened (the first 25 December after it was written)
 *   - anyone else: once opened, and only if the writer made it public
 * The sender's name is sealed until the wish opens, too.
 * Otherwise only the lock reason comes back, never the message.
 */
export type OpenedWish =
  | {
      ok: true;
      canRead: boolean;
      lockedReason: "NOT_REVEALED" | "PRIVATE" | null;
      revealAt: string;
      identityMode: "signed" | "secret" | "guess";
      displayName: string | null;
      designId: string;
      decorationId: string;
      message: string | null;
      signature: string | null;
      isMine: boolean;
      createdAt: string;
    }
  | { ok: false; message: string };

const id = z.uuid();

export async function openWish(wishId: string): Promise<OpenedWish> {
  if (!id.safeParse(wishId).success) return { ok: false, message: "This wish doesn't exist." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("read_wish", { p_wish_id: wishId }).maybeSingle();
  if (error?.message === "WISH_NOT_FOUND" || (!error && !data)) {
    return { ok: false, message: "This wish was removed or doesn't exist anymore." };
  }
  if (error || !data) return { ok: false, message: "We couldn't open this wish. Please try again." };
  return {
    ok: true,
    canRead: data.can_read,
    lockedReason: data.locked_reason === "NOT_REVEALED" || data.locked_reason === "PRIVATE" ? data.locked_reason : null,
    revealAt: data.reveal_at,
    identityMode: data.identity_mode,
    displayName: data.display_name,
    designId: data.design_id,
    decorationId: data.decoration_id,
    message: data.can_read ? data.message : null,
    signature: data.can_read ? data.signature : null,
    isMine: data.is_mine,
    createdAt: data.created_at,
  };
}
