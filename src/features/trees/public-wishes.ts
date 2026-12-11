import type { CatalogIndex } from "./engine/catalog-index";
import type { PublicTree, PublicWish } from "./public-tree";

/** One received wish as shown publicly: never the message, only its envelope. */
export type WishTileData = {
  id: string;
  ornament: { image: string; name: string } | null;
  /** Who it's from, as far as this visitor may know (sealed until the wish opens). */
  from: string;
  isMine: boolean;
  isPinned: boolean;
  /** Opened: its 25 December has come. */
  isUnlocked: boolean;
  unlockAt: string;
  /** This visitor can read it right now (decided by the same rules as read_wish). */
  readable: boolean;
};

const FROM: Record<PublicWish["identityMode"], string> = { signed: "", secret: "Secret admirer", guess: "Guess who?" };
export const SEALED_FROM = "Sealed until Christmas";

/**
 * Mirrors the database's read_wish so the lock icon matches what opening the wish
 * shows: the writer always; once the wish has opened (25 December), the owner, and
 * anyone else if the writer made it public. (The database still decides.)
 */
export function canRead(w: Pick<PublicWish, "isMine" | "isPublic" | "isUnlocked">, tree: Pick<PublicTree, "viewerIsOwner">) {
  return w.isMine || (w.isUnlocked && (tree.viewerIsOwner || w.isPublic));
}

/** The sender label: sealed until the wish opens (except for its own writer). */
export function fromLabel(w: Pick<PublicWish, "identityMode" | "displayName" | "isUnlocked" | "isMine">) {
  if (!w.isUnlocked && !w.isMine) return SEALED_FROM;
  return w.identityMode === "signed" ? (w.displayName ?? "A friend") : FROM[w.identityMode];
}

export function toTile(w: PublicWish, tree: Pick<PublicTree, "viewerIsOwner">, index: Pick<CatalogIndex, "decorations">): WishTileData {
  const ornament = index.decorations.get(w.decorationId);
  return {
    id: w.id,
    ornament: ornament ? { image: ornament.image, name: ornament.name } : null,
    from: fromLabel(w),
    isMine: w.isMine,
    isPinned: w.isPinned,
    isUnlocked: w.isUnlocked,
    unlockAt: w.unlockAt,
    readable: canRead(w, tree),
  };
}
