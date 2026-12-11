import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

const site = "https://everwish.app";

describe("safeNextPath", () => {
  it.each([
    [undefined, "/me"],
    ["", "/me"],
    ["/t/abc123/settings", "/t/abc123/settings"],
    ["/me?tab=wishes#top", "/me?tab=wishes#top"],
    ["https://everwish.app/t/abc", "/t/abc"],
  ])("allows %s → %s", (input, expected) => expect(safeNextPath(input, site)).toBe(expected));

  it.each([
    "//evil.com",
    "https://evil.com/me",
    "http://everwish.app.evil.com/",
    "/\\evil.com",
    "javascript:alert(1)",
    "me",
    "/auth/callback?code=x",
    "/sign-in",
    // Browsers strip tabs and newlines, turning these into //evil.com
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r\n/evil.com",
    " /\t/evil.com",
    "https://everwish.app/\t/evil.com",
    "/%09/evil.com/../x\u0000",
  ])("blocks %s", (input) => expect(safeNextPath(input, site)).toBe("/me"));

  it("uses the provided fallback", () => expect(safeNextPath("//x", site, "/")).toBe("/"));
});
