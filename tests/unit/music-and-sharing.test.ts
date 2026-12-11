import { describe, expect, it } from "vitest";
import { formatTime, nextIndex, startingPoint, type Playlist } from "@/features/audio/playlist";
import { DEFAULT_PREFERENCES, newestPreferences, sanitizePreferences } from "@/features/audio/preferences";
import { shareFileName, shareText, whatsappHref } from "@/features/sharing/share-text";

describe("playlist order", () => {
  it("loop all wraps around; off stops at the end; one repeats", () => {
    expect(nextIndex(0, 3, "all")).toBe(1);
    expect(nextIndex(2, 3, "all")).toBe(0);
    expect(nextIndex(2, 3, "off")).toBeNull();
    expect(nextIndex(1, 3, "off")).toBe(2);
    expect(nextIndex(1, 3, "one")).toBe(1);
  });

  it("manual skips always move on, wrapping, in every loop mode", () => {
    for (const loop of ["all", "one", "off"] as const) {
      expect(nextIndex(2, 3, loop, { manual: true })).toBe(0);
      expect(nextIndex(0, 3, loop, { manual: true, direction: -1 })).toBe(2);
    }
  });

  it("skips tracks that can't be played, and gives up when none can", () => {
    const missing = new Set([1, 2]);
    expect(nextIndex(0, 4, "all", { skip: (i) => missing.has(i) })).toBe(3);
    expect(nextIndex(0, 3, "all", { skip: () => true })).toBeNull();
    expect(nextIndex(0, 3, "one", { skip: () => true })).toBeNull();
    expect(nextIndex(0, 0, "all")).toBeNull();
  });

  it("starts on the tree's own song, in the first playlist that has it", () => {
    const lists: Playlist[] = [
      { id: "a", name: "A", description: null, trackIds: ["x", "y"] },
      { id: "b", name: "B", description: null, trackIds: ["z", "y"] },
    ];
    expect(startingPoint(lists, "y")).toEqual({ playlistId: "a", index: 1 });
    expect(startingPoint(lists, "z")).toEqual({ playlistId: "b", index: 0 });
    expect(startingPoint(lists, "nope")).toEqual({ playlistId: "a", index: 0 });
    expect(startingPoint([], "y")).toBeNull();
  });

  it("formats times", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(NaN)).toBe("0:00");
    expect(formatTime(-3)).toBe("0:00");
  });
});

describe("music preferences", () => {
  it("fills gaps with defaults and drops invalid values field by field", () => {
    expect(sanitizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences({ volume: 2, loop: "shuffle", muted: true, sfx: "yes", extra: 1 })).toEqual({
      ...DEFAULT_PREFERENCES,
      muted: true,
    });
    expect(sanitizePreferences({ volume: 0.25, loop: "one", autoplay: false })).toMatchObject({ volume: 0.25, loop: "one", autoplay: false });
  });

  it("defaults: sound effects off, autoplay allowed, smooth transitions on", () => {
    expect(DEFAULT_PREFERENCES).toMatchObject({ sfx: false, autoplay: true, crossfade: true, loop: "all" });
  });

  it("the most recently changed copy wins", () => {
    const local = { ...DEFAULT_PREFERENCES, volume: 0.2, updatedAt: 10 };
    const saved = { ...DEFAULT_PREFERENCES, volume: 0.9, updatedAt: 20 };
    expect(newestPreferences(local, saved).volume).toBe(0.9);
    expect(newestPreferences(saved, { ...local, updatedAt: 30 }).volume).toBe(0.2);
  });
});

describe("share text", () => {
  it("makes safe file names", () => {
    expect(shareFileName("Mara's Winter Wishes")).toBe("everwish-mara-s-winter-wishes.png");
    expect(shareFileName("Crème brûlée ✨", "qr")).toBe("everwish-creme-brulee-qr.png");
    expect(shareFileName("🎄🎄")).toBe("everwish-tree.png");
    expect(shareFileName("x".repeat(100)).length).toBeLessThanOrEqual("everwish-.png".length + 48);
  });

  it("WhatsApp link carries the message and the tree URL", () => {
    const url = "https://everwish.app/tree/mara/vkq7sp75";
    const href = whatsappHref(shareText("Mara", "Winter & Wishes"), url);
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href.split("text=")[1])).toBe(`Leave a wish on Mara's Everwish tree, "Winter & Wishes"! ${url}`);
  });
});
