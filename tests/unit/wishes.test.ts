import { describe, expect, it } from "vitest";
import { MESSAGE_MAX, spamReason, submitError, submitWishSchema, wishFormSchema } from "@/features/wishes/rules";
import { DEFAULT_QUERY, ownerQueryHref, parseOwnerQuery } from "@/features/wishes/owner-query";
import { pageHref } from "@/features/trees/urls";

const valid = { senderName: "Leo", anonymous: false, message: "Merry Christmas!", isPublic: false, designId: "holly", decorationId: "bell" };

describe("wish form rules (same as the database's)", () => {
  it("accepts a normal wish and trims it", () => {
    const parsed = wishFormSchema.parse({ ...valid, message: "  hi  ", senderName: " Leo " });
    expect(parsed).toMatchObject({ message: "hi", senderName: "Leo" });
  });

  it("needs a name unless anonymous", () => {
    expect(wishFormSchema.safeParse({ ...valid, senderName: " " }).success).toBe(false);
    expect(wishFormSchema.safeParse({ ...valid, senderName: "", anonymous: true }).success).toBe(true);
    expect(wishFormSchema.safeParse({ ...valid, senderName: "x".repeat(41) }).success).toBe(false);
  });

  it("needs a message of 1–2000 characters, a card and an ornament", () => {
    expect(MESSAGE_MAX).toBe(2000);
    expect(wishFormSchema.safeParse({ ...valid, message: "   " }).success).toBe(false);
    expect(wishFormSchema.safeParse({ ...valid, message: "a ".repeat(1000) }).success).toBe(true);
    expect(wishFormSchema.safeParse({ ...valid, message: "a ".repeat(1001) }).success).toBe(false);
    expect(wishFormSchema.safeParse({ ...valid, designId: "" }).success).toBe(false);
    expect(wishFormSchema.safeParse({ ...valid, decorationId: "" }).success).toBe(false);
  });

  it("flags spam like wish_spam_reason does", () => {
    expect(spamReason("see https://a.x and www.b.x")).toBeNull();
    expect(spamReason("https://a.x http://b.x WWW.c.x")).toBe("TOO_MANY_LINKS");
    expect(spamReason("yay" + "!".repeat(24))).toBeNull();
    expect(spamReason("yay" + "!".repeat(25))).toBe("REPEATED_CHARACTERS");
    expect(spamReason("🎄".repeat(25))).toBe("REPEATED_CHARACTERS");
    expect(wishFormSchema.safeParse({ ...valid, message: "https://a.x http://b.x www.c.x" }).success).toBe(false);
  });

  it("the server input also needs a tree, a submission key and a form token", () => {
    const base = { slug: "abcDEF23", wish: valid, submissionKey: crypto.randomUUID(), formToken: "1.x" };
    expect(submitWishSchema.safeParse(base).success).toBe(true);
    expect(submitWishSchema.safeParse({ ...base, slug: "../etc" }).success).toBe(false);
    expect(submitWishSchema.safeParse({ ...base, submissionKey: "again" }).success).toBe(false);
  });

  it("maps database codes to friendly messages and the field to fix", () => {
    expect(submitError("DUPLICATE_WISH")).toMatchObject({ ok: false, code: "DUPLICATE_WISH", field: "message" });
    expect(submitError("RATE_LIMITED").message).toMatch(/wait a few minutes/);
    expect(submitError("something odd")).toMatchObject({ code: "UNKNOWN" });
  });
});

describe("owner wish view in the URL", () => {
  it("parses search, filter, sort and page, falling back to defaults", () => {
    expect(parseOwnerQuery({})).toEqual(DEFAULT_QUERY);
    expect(parseOwnerQuery({ q: "  leo ", filter: "hidden", sort: "oldest", page: "3" })).toEqual({ q: "leo", filter: "hidden", sort: "oldest", page: 3 });
    expect(parseOwnerQuery({ filter: "drop table", sort: "random", page: "-2" })).toEqual(DEFAULT_QUERY);
    expect(parseOwnerQuery({ q: "x".repeat(300) }).q).toHaveLength(100);
  });

  it("builds one URL per view; changing what's shown resets the page", () => {
    const q = { q: "leo", filter: "signed", sort: "name", page: 3 } as const;
    expect(ownerQueryHref("/t/s/wishes", DEFAULT_QUERY)).toBe("/t/s/wishes");
    expect(ownerQueryHref("/t/s/wishes", q, { page: 4 })).toBe("/t/s/wishes?q=leo&filter=signed&sort=name&page=4");
    expect(ownerQueryHref("/t/s/wishes", q, { filter: "all" })).toBe("/t/s/wishes?q=leo&sort=name");
  });

  it("page links keep the other parameters", () => {
    expect(pageHref("/t/s/wishes", 2, { q: "a b", page: "9" })).toBe("/t/s/wishes?q=a+b&page=2");
    expect(pageHref("/tree/u/s", 1)).toBe("/tree/u/s");
  });
});
