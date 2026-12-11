import { describe, expect, it } from "vitest";
import { isAuthOnlyPath, isProtectedPath } from "@/features/auth/routes";
import { authErrorMessage, GENERIC_AUTH_ERROR } from "@/features/auth/errors";

describe("route rules", () => {
  it.each(["/me", "/me/wishes", "/t/abc123/settings", "/t/abc123/edit", "/t/abc123/settings/danger"])(
    "%s is protected",
    (p) => expect(isProtectedPath(p)).toBe(true),
  );
  it.each(["/", "/t/abc123", "/t/abc123/wish", "/meet", "/sign-in", "/t/settings"])("%s is public", (p) =>
    expect(isProtectedPath(p)).toBe(false),
  );
  it("auth-only pages", () => {
    expect(isAuthOnlyPath("/sign-in")).toBe(true);
    expect(isAuthOnlyPath("/sign-up")).toBe(true);
    expect(isAuthOnlyPath("/sign-up/check-email")).toBe(false);
  });
});

describe("authErrorMessage", () => {
  it("maps known codes", () =>
    expect(authErrorMessage({ code: "invalid_credentials" })).toBe("That email and password don't match."));
  it("never leaks raw server messages", () =>
    expect(authErrorMessage({ code: "unexpected_failure", message: "pq: relation does not exist" })).toBe(
      GENERIC_AUTH_ERROR,
    ));
});
