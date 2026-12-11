import { describe, expect, it } from "vitest";
import { pointInPolygon, wishOrnamentPoints } from "@/features/trees/engine/geometry";
import { DEFAULT_GEOMETRY } from "@/features/trees/engine/config";
import { REVEAL_LABEL, countdownLabel, daysUntil, formatRevealDate } from "@/features/wishes/reveal";
import { OWNER_FILTERS, parseOwnerQuery } from "@/features/wishes/owner-query";

describe("reveal wording", () => {
  it("names one universal day, shown in UTC so it never slips to 24 December", () => {
    expect(REVEAL_LABEL).toBe("Christmas Day");
    expect(formatRevealDate("2026-12-25T00:00:00Z")).toBe("December 25, 2026");
    expect(formatRevealDate("2027-12-25T00:00:00+00:00")).toBe("December 25, 2027");
  });

  it("counts whole days on the server's clock", () => {
    expect(daysUntil("2026-12-25T00:00:00Z", "2026-12-09T10:00:00Z")).toBe(16);
    expect(daysUntil("2026-12-25T00:00:00Z", "2026-12-24T23:59:00Z")).toBe(1);
    expect(daysUntil("2026-12-25T00:00:00Z", "2026-12-25T08:00:00Z")).toBe(0);
    expect(countdownLabel("2026-12-25T00:00:00Z", "2026-12-24T10:00:00Z")).toBe("1 day to go");
    expect(countdownLabel("2026-12-25T00:00:00Z", "2026-12-20T00:00:00Z")).toBe("5 days to go");
    expect(countdownLabel("2026-12-25T00:00:00Z", "2026-12-25T12:00:00Z")).toBe("today");
  });
});

describe("wish ornaments on the tree", () => {
  const g = DEFAULT_GEOMETRY;

  it("hangs every wish inside the foliage", () => {
    const pts = wishOrnamentPoints(g, 60);
    expect(pts).toHaveLength(60);
    for (const p of pts) expect(pointInPolygon(p, g.area)).toBe(true);
  });

  it("is deterministic, and a new wish never moves the ones already hanging", () => {
    const a = wishOrnamentPoints(g, 25);
    expect(wishOrnamentPoints(g, 25)).toEqual(a);
    expect(wishOrnamentPoints(g, 26).slice(0, 25)).toEqual(a);
    expect(wishOrnamentPoints(g, 120).slice(0, 25)).toEqual(a);
  });

  it("spreads the first wishes out and keeps clear of the owner's decorations", () => {
    const avoid = [{ x: 50, y: 50 }];
    const pts = wishOrnamentPoints(g, 8, avoid);
    for (let i = 0; i < pts.length; i += 1) {
      expect(Math.hypot(pts[i][0] - 50, pts[i][1] - 50)).toBeGreaterThanOrEqual(8);
      for (let j = i + 1; j < pts.length; j += 1) expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])).toBeGreaterThanOrEqual(10);
    }
  });

  it("still hangs every wish on a crowded tree, and copes with nothing to hang", () => {
    expect(wishOrnamentPoints(g, 400)).toHaveLength(400);
    expect(wishOrnamentPoints(g, 0)).toEqual([]);
    expect(wishOrnamentPoints({ area: [] }, 3)).toEqual([]);
  });
});

describe("owner manager filters", () => {
  it("can show sealed and opened wishes", () => {
    expect(OWNER_FILTERS.map((f) => f.id)).toEqual(expect.arrayContaining(["sealed", "opened"]));
    expect(parseOwnerQuery({ filter: "sealed" }).filter).toBe("sealed");
    expect(parseOwnerQuery({ filter: "opened" }).filter).toBe("opened");
  });
});
