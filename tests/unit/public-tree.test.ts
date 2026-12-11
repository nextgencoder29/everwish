import { describe, expect, it } from "vitest";
import { canRead, fromLabel, toTile } from "@/features/trees/public-wishes";
import { leaveWishPath, ownerPath, pageHref, pageWindow, parsePage, treePath } from "@/features/trees/urls";
import type { PublicWish } from "@/features/trees/public-tree";
import type { DecorationAsset } from "@/features/trees/engine/types";

describe("public tree URLs", () => {
  it("builds canonical paths", () => {
    expect(ownerPath("ivy_tree")).toBe("/tree/ivy_tree");
    expect(treePath("ivy_tree", "Ab3dEf7h")).toBe("/tree/ivy_tree/Ab3dEf7h");
    expect(leaveWishPath("ivy_tree", "Ab3dEf7h")).toBe("/tree/ivy_tree/Ab3dEf7h/wish");
  });

  it("parses the wish page safely", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["4", "9"])).toBe(4);
    for (const bad of ["0", "-2", "2.5", "abc", "1e3", "", "9999999"]) expect(parsePage(bad)).toBe(1);
  });

  it("gives every page exactly one URL", () => {
    expect(pageHref("/tree/ivy", 1)).toBe("/tree/ivy");
    expect(pageHref("/tree/ivy", 2)).toBe("/tree/ivy?page=2");
  });

  it("windows long page lists", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    expect(pageWindow(1, 10)).toEqual([1, 2, "gap", 10]);
    expect(pageWindow(3, 10)).toEqual([1, 2, 3, 4, "gap", 10]); // a one-page gap shows the page instead of "…"
    expect(pageWindow(10, 10)).toEqual([1, "gap", 9, 10]);
  });
});

describe("wish tiles (what visitors see before opening a wish)", () => {
  const wish = (patch: Partial<PublicWish> = {}): PublicWish => ({
    id: "w1", slot: 0, decorationId: "bauble-red", designId: "holly", identityMode: "signed",
    displayName: "Leo", isPublic: false, isPinned: false, isMine: false, isUnlocked: true,
    unlockAt: "2026-12-25T00:00:00Z", createdAt: "2026-12-01T00:00:00Z", ...patch,
  });
  const visitor = { viewerIsOwner: false };
  const owner = { viewerIsOwner: true };
  const sealed = { isUnlocked: false, displayName: null };

  it("follows read_wish: writer always, owner once opened, others only public once opened", () => {
    expect(canRead(wish({ ...sealed, isMine: true }), visitor)).toBe(true);
    expect(canRead(wish({ ...sealed, isPublic: true }), visitor)).toBe(false);
    expect(canRead(wish(sealed), owner)).toBe(false);
    expect(canRead(wish(), owner)).toBe(true);
    expect(canRead(wish(), visitor)).toBe(false);
    expect(canRead(wish({ isPublic: true }), visitor)).toBe(true);
  });

  it("keeps the sender sealed until the wish opens, and never reveals anonymous writers", () => {
    expect(fromLabel(wish())).toBe("Leo");
    expect(fromLabel(wish(sealed))).toBe("Sealed until Christmas");
    expect(fromLabel(wish({ ...sealed, isMine: true, displayName: "Leo" }))).toBe("Leo");
    expect(fromLabel(wish({ identityMode: "secret", displayName: null }))).toBe("Secret admirer");
    expect(fromLabel(wish({ identityMode: "guess", displayName: null }))).toBe("Guess who?");
  });

  it("maps to a tile with its ornament, tolerating retired/unknown ornaments", () => {
    const red: DecorationAsset = { id: "bauble-red", name: "Red Bauble", image: "/assets/ornaments-hd/bauble-red.png", kind: "ornament", defaultScale: 1 };
    const index = { decorations: new Map([[red.id, red]]) };
    expect(toTile(wish(), visitor, index)).toEqual({
      id: "w1", ornament: { image: red.image, name: "Red Bauble" }, from: "Leo", isMine: false, isPinned: false,
      isUnlocked: true, unlockAt: "2026-12-25T00:00:00Z", readable: false,
    });
    expect(toTile(wish({ decorationId: "gone" }), visitor, index).ornament).toBeNull();
    expect(toTile(wish(), visitor, index)).not.toHaveProperty("message");
  });
});
