import { z } from "zod";
import { treeConfigSchema } from "./engine/config";

/**
 * Tree creation wizard: one schema, validated step by step on the client
 * (React Hook Form) and in full on the server before publishing.
 */

export const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9_]{1,18}[a-z0-9])$/;
export const MAX_STARTER_DECORATIONS = 8;
export const wizardSchema = z.object({
  // Step 1 · personal details
  displayName: z.string().trim().min(1, "Tell us your name").max(50, "Use at most 50 characters"),
  ownerName: z.string().trim().min(1, "Add the name friends will see").max(30, "Use at most 30 characters"),
  // Step 2 · username
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 characters")
    .max(20, "Use at most 20 characters")
    .regex(USERNAME_PATTERN, "Use letters, numbers and _ (not at the start or end)"),
  // Step 3 · tree design
  templateId: z.string().min(1, "Choose a tree"),
  // Step 4 · customise
  title: z.string().trim().min(1, "Give your tree a title").max(40, "Use at most 40 characters"),
  lightsEnabled: z.boolean(),
  musicTrackId: z.string().min(1).nullable(),
  // Step 5 · decorations & background
  starterDecorations: z
    .array(z.string().min(1))
    .min(1, "Add at least one decoration")
    .max(MAX_STARTER_DECORATIONS, `Pick up to ${MAX_STARTER_DECORATIONS} decorations`),
  backgroundId: z.string().min(1, "Choose a background"),
});

export type WizardValues = z.infer<typeof wizardSchema>;
export type WizardField = keyof WizardValues;

export const STEPS = [
  { id: 1, key: "details", label: "Your details", fields: ["displayName", "ownerName"] },
  { id: 2, key: "username", label: "Username", fields: ["username"] },
  { id: 3, key: "design", label: "Tree design", fields: ["templateId"] },
  { id: 4, key: "customize", label: "Customize", fields: ["title", "lightsEnabled", "musicTrackId"] },
  { id: 5, key: "decorate", label: "Decorate", fields: ["starterDecorations", "backgroundId"] },
  { id: 6, key: "preview", label: "Preview", fields: [] },
  { id: 7, key: "publish", label: "Publish", fields: [] },
] as const satisfies ReadonlyArray<{ id: number; key: string; label: string; fields: readonly WizardField[] }>;

export type StepId = (typeof STEPS)[number]["id"];

/** Saved progress: any subset of the values, plus the idempotency key for publishing. */
export const draftSchema = z.object({
  step: z.number().int().min(1).max(7),
  requestId: z.uuid(),
  values: wizardSchema.partial().extend({
    // drafts may hold work-in-progress values that don't validate yet
    displayName: z.string().max(50).optional(),
    ownerName: z.string().max(30).optional(),
    username: z.string().max(20).optional(),
    title: z.string().max(40).optional(),
    templateId: z.string().max(40).optional(),
    backgroundId: z.string().max(40).optional(),
    musicTrackId: z.string().max(40).nullable().optional(),
    starterDecorations: z.array(z.string().max(40)).max(MAX_STARTER_DECORATIONS).optional(),
    // Step 5's full layout (positions, sizes, layers, lights, snow), once the owner has decorated
    customConfig: treeConfigSchema.nullable().optional(),
  }),
});
export type Draft = z.infer<typeof draftSchema>;

/** The starter list publish_tree takes as a fallback: the layout's decorations, each once, at most 8. */
export function starterIdsFrom(config: { decorations: { decorationId: string }[] }): string[] {
  return [...new Set(config.decorations.map((d) => d.decorationId))].slice(0, MAX_STARTER_DECORATIONS);
}

/** Username suggestions derived from a name ("Ana López" → "ana_lopez"). */
export function usernameFromName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20)
    .replace(/_+$/, "");
  if (!base) return "";
  return base.length >= 3 ? base : `${base}_tree`;
}

export const USERNAME_MESSAGES: Record<string, string> = {
  USERNAME_INVALID: "Use 3–20 letters, numbers or _ (not at the start or end).",
  USERNAME_RESERVED: "That username is reserved. Try another.",
  USERNAME_TAKEN: "That username is taken. Try one of the suggestions.",
};
