import "server-only";
import { createClient } from "@/lib/supabase/server";
import { OWNER_PAGE_SIZE, type OwnerQuery } from "./owner-query";

/** One wish as the tree's owner sees it in their manager. */
export type OwnerWish = {
  id: string;
  decorationId: string;
  designId: string;
  /** null for anonymous (secret / guess-who) wishes, and for every wish until it opens on 25 December. */
  senderName: string | null;
  identityMode: "signed" | "secret" | "guess";
  isPublic: boolean;
  status: "visible" | "hidden";
  isPinned: boolean;
  createdAt: string;
  /** Only once the wish has opened on 25 December (the database decides). */
  message: string | null;
  signature: string | null;
  isUnlocked: boolean;
  /** When this wish opens (or opened): the first 25 December on or after it was written. */
  unlockAt: string;
};

export type OwnerWishSummary = {
  total: number;
  visible: number;
  hidden: number;
  pinned: number;
  signed: number;
  anonymous: number;
  /** Still waiting for their 25 December. */
  sealed: number;
  /** Opened, readable for good. */
  opened: number;
  nextRevealAt: string;
  isRevealDay: boolean;
  serverNow: string;
};

/** Every query runs as the signed-in user; the database checks they own the tree. */
export async function getOwnerWishes(slug: string, query: OwnerQuery): Promise<{ wishes: OwnerWish[]; total: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_owner_wishes", {
    p_slug: slug,
    p_search: query.q || undefined,
    p_filter: query.filter,
    p_sort: query.sort,
    p_page: query.page,
    p_per_page: OWNER_PAGE_SIZE,
  });
  if (error) throw new Error(`Could not load your wishes: ${error.message}`);
  const rows = data ?? [];
  return {
    total: rows[0]?.total_count ?? 0,
    wishes: rows.map((w) => ({
      id: w.id,
      decorationId: w.decoration_id,
      designId: w.design_id,
      senderName: w.identity_mode === "signed" ? w.display_name : null,
      identityMode: w.identity_mode,
      isPublic: w.is_public,
      status: w.status === "hidden" ? "hidden" : "visible",
      isPinned: w.is_pinned,
      createdAt: w.created_at,
      message: w.message,
      signature: w.signature,
      isUnlocked: w.is_unlocked,
      unlockAt: w.unlock_at,
    })),
  };
}

export async function getOwnerWishSummary(slug: string): Promise<OwnerWishSummary> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_owner_wish_summary", { p_slug: slug }).single();
  if (error || !data) throw new Error(`Could not load your wish counts: ${error?.message}`);
  return {
    total: data.total,
    visible: data.visible,
    hidden: data.hidden,
    pinned: data.pinned,
    signed: data.signed,
    anonymous: data.anonymous,
    sealed: data.sealed,
    opened: data.opened,
    nextRevealAt: data.next_reveal_at,
    isRevealDay: data.is_reveal_day,
    serverNow: data.server_now,
  };
}
