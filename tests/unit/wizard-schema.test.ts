import { describe, expect, it } from "vitest";
import {
  STEPS,
  USERNAME_PATTERN,
  draftSchema,
  usernameFromName,
  wizardSchema,
  type WizardValues,
} from "@/features/trees/wizard-schema";

const valid: WizardValues = {
  displayName: "Holly Winter",
  ownerName: "Holly",
  username: "holly_w",
  templateId: "golden-luxe",
  title: "Holly's tree",
  lightsEnabled: true,
  musicTrackId: null,
  starterDecorations: ["a"],
  backgroundId: "starry-forest",
};

const errorsFor = (patch: Partial<Record<keyof WizardValues, unknown>>) => {
  const r = wizardSchema.safeParse({ ...valid, ...patch });
  return r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
};

describe("wizard schema", () => {
  it("accepts a complete configuration and normalises the username", () => {
    const r = wizardSchema.parse({ ...valid, username: "  Holly_W " });
    expect(r.username).toBe("holly_w");
  });

  it.each([
    ["displayName", ""],
    ["ownerName", "   "],
    ["ownerName", "x".repeat(31)],
    ["title", ""],
    ["title", "x".repeat(41)],
    ["templateId", ""],
    ["backgroundId", ""],
    ["starterDecorations", []],
    ["starterDecorations", Array.from({ length: 9 }, (_, i) => `d${i}`)],
  ] as const)("rejects %s = %j", (field, value) => {
    expect(errorsFor({ [field]: value })).toContain(field);
  });

  it.each(["ab", "_holly", "holly_", "holly-w", "holly w", "a".repeat(21)])("rejects username %j", (u) => {
    expect(errorsFor({ username: u })).toContain("username");
  });

  it.each(["abc", "holly_w", "a1_b2", "x".repeat(20)])("accepts username %j", (u) => {
    expect(USERNAME_PATTERN.test(u)).toBe(true);
  });

  it("each step validates only its own fields, and all fields are covered", () => {
    const covered = STEPS.flatMap((s) => s.fields as readonly string[]);
    expect(new Set(covered)).toEqual(new Set(Object.keys(wizardSchema.shape)));
    expect(STEPS.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("draft schema", () => {
  it("accepts partial, not-yet-valid work in progress", () => {
    const r = draftSchema.safeParse({ step: 2, requestId: crypto.randomUUID(), values: { ownerName: "", username: "A" } });
    expect(r.success).toBe(true);
  });
  it("accepts a brand-new, untouched form", () => {
    const blank = { ...valid, displayName: "", ownerName: "", username: "", templateId: "", title: "", starterDecorations: [], backgroundId: "" };
    expect(draftSchema.safeParse({ step: 1, requestId: crypto.randomUUID(), values: blank }).success).toBe(true);
  });
  it("rejects bad steps, ids and oversized values", () => {
    const id = crypto.randomUUID();
    expect(draftSchema.safeParse({ step: 8, requestId: id, values: {} }).success).toBe(false);
    expect(draftSchema.safeParse({ step: 1, requestId: "nope", values: {} }).success).toBe(false);
    expect(draftSchema.safeParse({ step: 1, requestId: id, values: { title: "x".repeat(41) } }).success).toBe(false);
  });
});

describe("helpers", () => {
  it("has no opening date: every tree opens its wishes on Christmas Day", () => {
    expect(STEPS.find((st) => st.id === 4)?.fields).toEqual(["title", "lightsEnabled", "musicTrackId"]);
    expect(Object.keys(wizardSchema.shape)).not.toContain("revealDate");
    // an old draft that still carries a date is read without it
    const old = draftSchema.parse({ step: 4, requestId: crypto.randomUUID(), values: { title: "Hi", revealDate: "2027-01-01" } });
    expect(old.values).not.toHaveProperty("revealDate");
  });

  it.each([
    ["Ana López", "ana_lopez"],
    ["  Holly   Winter!! ", "holly_winter"],
    ["Jo", "jo_tree"], ["Ü", "u_tree"],
    ["", ""],
    ["Bartholomew Christopherson", "bartholomew_christop"],
  ])("usernameFromName(%j) → %j", (name, expected) => {
    const u = usernameFromName(name);
    if (expected) expect(u).toBe(expected);
    if (u.length >= 3) expect(USERNAME_PATTERN.test(u)).toBe(true);
  });
});
