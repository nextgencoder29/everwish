import { describe, expect, it } from "vitest";
import { resetPasswordSchema, signInSchema, signUpSchema } from "@/features/auth/schemas";

describe("auth schemas", () => {
  it("normalises email and accepts a valid sign-up", () => {
    const r = signUpSchema.parse({ displayName: "  Akshu ", email: " Akshu@Example.COM ", password: "snowfall25" });
    expect(r).toEqual({ displayName: "Akshu", email: "akshu@example.com", password: "snowfall25" });
  });

  it.each([
    ["short1", "Use at least 8 characters"],
    ["onlyletters", "Include at least one number"],
    ["12345678", "Include at least one letter"],
  ])("rejects weak password %s", (password, message) => {
    const r = signUpSchema.safeParse({ displayName: "A", email: "a@b.co", password });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain(message);
  });

  it("rejects invalid email and empty name", () => {
    const r = signUpSchema.safeParse({ displayName: " ", email: "nope", password: "snowfall25" });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["displayName", "email"]);
  });

  it("sign-in only requires a non-empty password", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });

  it("reset requires matching passwords", () => {
    const r = resetPasswordSchema.safeParse({ password: "snowfall25", confirmPassword: "snowfall26" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["confirmPassword"], message: "Passwords don't match" });
  });
});
