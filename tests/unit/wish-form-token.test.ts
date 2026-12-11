import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
beforeAll(() => {
  process.env.SUPABASE_SECRET_KEY = "test-secret-key-0123456789";
});

describe("wish form token and client hash", async () => {
  const { checkFormToken, clientAddress, clientHash, issueFormToken } = await import("@/features/wishes/form-token");
  const t0 = 1_800_000_000_000;

  it("accepts a genuine token after a human pause", () => {
    expect(checkFormToken(issueFormToken("treeAB23", t0), "treeAB23", t0 + 5_000)).toBe("ok");
  });
  it("refuses instant posts, old tokens, other trees and forgeries", () => {
    const token = issueFormToken("treeAB23", t0);
    expect(checkFormToken(token, "treeAB23", t0 + 500)).toBe("too_fast");
    expect(checkFormToken(token, "treeAB23", t0 + 25 * 3600e3)).toBe("expired");
    expect(checkFormToken(token, "otherT23", t0 + 5_000)).toBe("invalid");
    expect(checkFormToken(`${t0 - 60_000}.${token.split(".")[1]}`, "treeAB23", t0)).toBe("invalid");
    expect(checkFormToken("garbage", "treeAB23", t0)).toBe("invalid");
  });
  it("hashes addresses (never stores them) and reads the proxy header", () => {
    expect(clientHash("203.0.113.7")).toMatch(/^[0-9a-f]{64}$/);
    expect(clientHash("203.0.113.7")).not.toBe(clientHash("203.0.113.8"));
    expect(clientHash(null)).toBeNull();
    expect(clientAddress(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientAddress(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientAddress(new Headers())).toBeNull();
  });
});
