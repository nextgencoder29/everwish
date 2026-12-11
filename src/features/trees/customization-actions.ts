"use server";

import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { treeConfigSchema } from "./engine/config";
import type { TreeConfig } from "./engine/types";

/**
 * Save / restore for the customization editor. Every call acts as the signed-in
 * owner; the database functions re-check ownership, validate the whole config
 * and reject stale saves (VERSION_CONFLICT).
 */

export type HistoryEntry = { version: number; savedAt: string; templateId: string; decorationCount: number };

export type SaveResult =
  | { ok: true; version: number; savedAt: string; history: HistoryEntry[] }
  | { ok: false; code: string; message: string };

const MESSAGES: Record<string, string> = {
  VERSION_CONFLICT: "This tree was changed in another window or device since you opened it.",
  TREE_NOT_FOUND: "This tree doesn't exist or isn't yours.",
  INVALID_TEMPLATE: "That tree design is no longer available. Please choose another.",
  INVALID_BACKGROUND: "That background is no longer available. Please choose another.",
  INVALID_MUSIC: "That music track is no longer available. Please choose another.",
  INVALID_DECORATION: "One of the decorations is no longer available. Remove it and try again.",
  INVALID_PLACEMENT: "A decoration has an invalid position or size.",
  PLACEMENT_OUTSIDE_TREE: "A decoration is outside the tree. Move it onto the branches.",
  TOO_MANY_DECORATIONS: "Trees can hold up to 40 decorations.",
  TOO_MANY_TOPPERS: "A tree can only have one topper.",
  INVALID_OPTIONS: "Some options are invalid.",
  INVALID_CONFIG: "The customization couldn't be read. Reload and try again.",
  REGISTERED_ACCOUNT_REQUIRED: "Please sign in to customize your tree.",
};

const fail = (code: string): SaveResult => ({ ok: false, code, message: MESSAGES[code] ?? "Something went wrong. Please try again." });

async function ownerClient() {
  const user = await getSessionUser();
  if (!user || user.isGuest) return null;
  return createClient();
}

async function history(supabase: Awaited<ReturnType<typeof createClient>>, slug: string): Promise<HistoryEntry[]> {
  const { data } = await supabase.rpc("get_tree_customization_history", { p_slug: slug });
  return (data ?? []).map((h) => ({
    version: h.version,
    savedAt: h.saved_at,
    templateId: h.template_id,
    decorationCount: h.decoration_count,
  }));
}

export async function saveCustomization(slug: string, expectedVersion: number, config: TreeConfig): Promise<SaveResult> {
  const parsed = treeConfigSchema.safeParse(config);
  if (!parsed.success) return fail("INVALID_CONFIG");
  const supabase = await ownerClient();
  if (!supabase) return fail("REGISTERED_ACCOUNT_REQUIRED");

  const { data, error } = await supabase
    .rpc("save_tree_customization", { p_slug: slug, p_expected_version: expectedVersion, p_config: parsed.data })
    .single();
  if (error || !data) return fail(error?.message ?? "UNKNOWN");
  return { ok: true, version: data.version, savedAt: data.updated_at, history: await history(supabase, slug) };
}

/** The live (last saved) configuration, e.g. to resolve a version conflict. */
export async function loadCurrent(slug: string): Promise<{ ok: true; version: number; config: TreeConfig } | { ok: false; message: string }> {
  const supabase = await ownerClient();
  if (!supabase) return { ok: false, message: MESSAGES.REGISTERED_ACCOUNT_REQUIRED };
  const { data, error } = await supabase.rpc("get_tree_customization", { p_slug: slug }).single();
  const parsed = treeConfigSchema.safeParse(data?.config);
  if (error || !data || !parsed.success) return { ok: false, message: MESSAGES[error?.message ?? ""] ?? "Couldn't load the tree." };
  return { ok: true, version: data.version, config: parsed.data };
}

/** A previously saved configuration (restore). */
export async function loadVersion(slug: string, version: number): Promise<{ ok: true; config: TreeConfig } | { ok: false; message: string }> {
  const supabase = await ownerClient();
  if (!supabase) return { ok: false, message: MESSAGES.REGISTERED_ACCOUNT_REQUIRED };
  const { data, error } = await supabase.rpc("get_tree_customization_version", { p_slug: slug, p_version: version });
  const parsed = treeConfigSchema.safeParse(data);
  if (error || !parsed.success) return { ok: false, message: "That saved version couldn't be loaded." };
  return { ok: true, config: parsed.data };
}
