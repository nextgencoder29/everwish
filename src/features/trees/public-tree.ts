import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { treeConfigSchema } from "./engine/config";
import type { TreeConfig } from "./engine/types";

/**
 * Everything the public tree page shows, and nothing more. Built from the
 * database's public functions, which run with the same rules for every visitor.
 * Internal ids (tree id, owner id) never leave the server.
 */
export type PublicTree = {
  slug: string;
  username: string | null;
  title: string;
  ownerName: string;
  config: TreeConfig;
  wishCount: number;
  totalPages: number;
  /** The coming 25 December (today's while it is Christmas Day). */
  nextRevealAt: string;
  /** It is 25 December (server clock): the day all sealed wishes open. */
  isRevealDay: boolean;
  /** Visible wishes still sealed (waiting for the next 25 December) / already open. */
  sealedCount: number;
  openedCount: number;
  /** The server's clock, for countdowns. */
  serverNow: string;
  isOpen: boolean;
  musicAutoplay: boolean;
  /** The signed-in visitor owns this tree (shows the owner's shortcuts). */
  viewerIsOwner: boolean;
  /** Who sees Top Fans: everyone, only the owner, or nobody. */
  leaderboardVisibility: LeaderboardVisibility;
  /** Top Fans also counts anonymous wishes, as one "Anonymous" row. */
  leaderboardShowAnonymous: boolean;
  /** Closed by Everwish staff (only its owner and staff can still open the page). */
  isSuspended: boolean;
};

export type LeaderboardVisibility = "public" | "owner" | "hidden";

export type PublicWish = {
  id: string;
  slot: number;
  decorationId: string;
  designId: string;
  identityMode: "signed" | "secret" | "guess";
  displayName: string | null;
  isPublic: boolean;
  isPinned: boolean;
  isMine: boolean;
  /** Opened (its 25 December has come); the sender's name is null until then. */
  isUnlocked: boolean;
  unlockAt: string;
  createdAt: string;
};

/** A wish as an ornament hanging on the tree itself. */
export type TreeOrnament = {
  id: string;
  /** 1 = the oldest shown */
  ord: number;
  decorationId: string;
  isPublic: boolean;
  isPinned: boolean;
  isMine: boolean;
  isUnlocked: boolean;
  unlockAt: string;
};

/**
 * One leaderboard row. Named rows are fans who signed their opened wishes (ties
 * share a rank); the anonymous row (rank null) adds up every unsigned opened wish.
 */
export type LeaderboardRow =
  | { kind: "fan"; rank: number; displayName: string; wishCount: number; isMe: boolean }
  | { kind: "anonymous"; wishCount: number; contributors: number; isMe: boolean };

/** Resolves /tree/{username}[/{slug}] to the canonical username + tree, or null. */
export const resolveTree = cache(async (username: string, slug?: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("resolve_public_tree", { p_username: username, p_slug: slug })
    .maybeSingle();
  if (error) throw new Error(`Could not look up the tree: ${error.message}`);
  return data;
});

export const getPublicTree = cache(async (slug: string): Promise<PublicTree | null> => {
  const supabase = await createClient();
  const { data: t, error } = await supabase.rpc("get_public_tree", { p_slug: slug }).maybeSingle();
  if (error) throw new Error(`Could not load the tree: ${error.message}`);
  if (!t) return null;
  const config = treeConfigSchema.safeParse(t.config);
  if (!config.success) throw new Error(`Tree ${slug} has an invalid configuration`);
  return {
    slug: t.slug,
    username: t.owner_username,
    title: t.title,
    ownerName: t.owner_name,
    config: config.data,
    wishCount: t.wish_count,
    totalPages: t.total_pages,
    nextRevealAt: t.next_reveal_at,
    isRevealDay: t.is_reveal_day,
    sealedCount: t.sealed_count,
    openedCount: t.opened_count,
    serverNow: t.server_now,
    isOpen: t.is_open,
    musicAutoplay: t.music_autoplay,
    viewerIsOwner: t.is_owner,
    leaderboardVisibility: t.leaderboard_visibility,
    leaderboardShowAnonymous: t.leaderboard_show_anonymous,
    isSuspended: t.is_suspended,
  };
});

export async function getWishPage(slug: string, page: number): Promise<PublicWish[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_tree_wishes", { p_slug: slug, p_page: page });
  if (error) throw new Error(`Could not load wishes: ${error.message}`);
  return (data ?? []).map((w) => ({
    id: w.id,
    slot: w.slot,
    decorationId: w.decoration_id,
    designId: w.design_id,
    identityMode: w.identity_mode,
    displayName: w.display_name,
    isPublic: w.is_public,
    isPinned: w.is_pinned,
    isMine: w.is_mine,
    isUnlocked: w.is_unlocked,
    unlockAt: w.unlock_at,
    createdAt: w.created_at,
  }));
}

/** The tree's wishes as ornaments (newest `limit`), oldest first. */
export async function getTreeOrnaments(slug: string, limit = 120): Promise<TreeOrnament[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_tree_ornaments", { p_slug: slug, p_limit: limit });
  if (error) throw new Error(`Could not load the tree's ornaments: ${error.message}`);
  return (data ?? []).map((o) => ({
    id: o.id,
    ord: o.ord,
    decorationId: o.decoration_id,
    isPublic: o.is_public,
    isPinned: o.is_pinned,
    isMine: o.is_mine,
    isUnlocked: o.is_unlocked,
    unlockAt: o.unlock_at,
  }));
}

/** Top Fans as the database decides it: valid (visible, opened) wishes only, visibility rules applied. */
export async function getLeaderboard(slug: string, limit = 10): Promise<LeaderboardRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_leaderboard", { p_slug: slug, p_limit: limit });
  if (error) throw new Error(`Could not load top fans: ${error.message}`);
  return (data ?? []).map((r) =>
    r.is_anonymous
      ? { kind: "anonymous", wishCount: r.wish_count, contributors: r.contributors, isMe: r.is_me }
      : { kind: "fan", rank: r.rank, displayName: r.display_name, wishCount: r.wish_count, isMe: r.is_me },
  );
}
