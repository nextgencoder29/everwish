"use server";

import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { getSessionUser } from "@/features/auth/dal";
import { USERNAME_MESSAGES, draftSchema, starterIdsFrom, wizardSchema, type Draft, type WizardValues } from "./wizard-schema";
import { treeConfigSchema } from "./engine/config";
import type { TreeConfig } from "./engine/types";
import { treePath } from "./urls";

export type UsernameCheck = { username: string; available: boolean; reason: string | null; suggestions: string[] };


async function registeredClient() {
  const user = await getSessionUser();
  if (!user || user.isGuest) throw new Error("REGISTERED_ACCOUNT_REQUIRED");
  return { user, supabase: await createClient() };
}

/** Live availability check (debounced by the client). Suggests alternatives when taken. */
export async function checkUsername(raw: string): Promise<UsernameCheck> {
  const { supabase } = await registeredClient();
  const { data, error } = await supabase.rpc("check_username", { p_username: raw }).single();
  if (error || !data) throw new Error("USERNAME_CHECK_FAILED");

  const suggestions: string[] = [];
  if (data.reason === "USERNAME_TAKEN" || data.reason === "USERNAME_RESERVED") {
    const base = data.username.slice(0, 16).replace(/_+$/, "");
    const candidates = [`${base}_tree`, `${base}${new Date().getFullYear() % 100}`, `${base}_${Math.floor(Math.random() * 900 + 100)}`];
    for (const c of candidates) {
      const { data: s } = await supabase.rpc("check_username", { p_username: c }).single();
      if (s?.available) suggestions.push(s.username);
    }
  }
  return { username: data.username, available: Boolean(data.available), reason: data.reason, suggestions };
}

/** "Save progress": upserts the user's single wizard draft. */
export async function saveDraft(draft: Draft): Promise<{ ok: boolean; savedAt?: string }> {
  const parsed = draftSchema.safeParse(draft);
  if (!parsed.success) return { ok: false };
  const { user, supabase } = await registeredClient();
  const { data, error } = await supabase
    .from("tree_drafts")
    .upsert({ user_id: user.id, step: parsed.data.step, data: { requestId: parsed.data.requestId, values: parsed.data.values } })
    .select("updated_at")
    .single();
  return error ? { ok: false } : { ok: true, savedAt: data.updated_at };
}

export async function discardDraft(): Promise<void> {
  const { user, supabase } = await registeredClient();
  await supabase.from("tree_drafts").delete().eq("user_id", user.id);
}

export type PublishResult =
  | { ok: true; slug: string; url: string; /** false if the tree went live but step 5's layout couldn't be stored */ customized: boolean }
  | { ok: false; code: string; message: string; step?: number };

const PUBLISH_ERRORS: Record<string, { message: string; step?: number }> = {
  USERNAME_TAKEN: { message: "Someone just took that username. Please pick another.", step: 2 },
  USERNAME_INVALID: { message: USERNAME_MESSAGES.USERNAME_INVALID, step: 2 },
  USERNAME_RESERVED: { message: USERNAME_MESSAGES.USERNAME_RESERVED, step: 2 },
  INVALID_TEMPLATE: { message: "That tree design is no longer available.", step: 3 },
  INVALID_MUSIC: { message: "That music track is no longer available.", step: 4 },
  INVALID_BACKGROUND: { message: "That background is no longer available.", step: 5 },
  INVALID_DECORATION: { message: "One of your decorations is no longer available.", step: 5 },
  TREE_LIMIT_REACHED: { message: "You've reached the limit of 10 trees." },
  REGISTERED_ACCOUNT_REQUIRED: { message: "Please sign in to publish your tree." },
};

/**
 * Validates everything again on the server, then creates the tree atomically.
 * With step 5's layout, it is then stored as the tree's customization (the
 * database checks every placement again), exactly as the editor saves it.
 */
export async function publishTree(values: WizardValues, requestId: string, layout?: TreeConfig | null): Promise<PublishResult> {
  const parsed = wizardSchema.safeParse(values);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, code: "VALIDATION", message: issue.message };
  }
  const config = layout == null ? null : treeConfigSchema.safeParse(layout);
  if (config && !config.success) {
    return { ok: false, code: "VALIDATION", message: "Some decorations couldn't be read. Check step 5 and try again.", step: 5 };
  }
  if (!draftSchema.shape.requestId.safeParse(requestId).success) {
    return { ok: false, code: "VALIDATION", message: "Please reload the page and try again." };
  }

  const { supabase } = await registeredClient();
  const v = parsed.data;
  const { data, error } = await supabase
    .rpc("publish_tree", {
      p_request_id: requestId,
      p_username: v.username,
      p_display_name: v.displayName,
      p_owner_name: v.ownerName,
      p_title: v.title,
      p_template_id: v.templateId,
      p_background_id: v.backgroundId,
      // SQL accepts null (= no music); the generated arg type is just not marked nullable.
      p_music_track_id: v.musicTrackId as string,
      p_lights_enabled: v.lightsEnabled,
      p_starter_decorations: config ? starterIdsFrom(config.data) : v.starterDecorations,
    })
    .single();

  if (error || !data) {
    const code = error?.message ?? "UNKNOWN";
    const known = PUBLISH_ERRORS[code];
    return { ok: false, code, message: known?.message ?? "We couldn't publish your tree. Please try again.", step: known?.step };
  }
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}${treePath(v.username.trim().toLowerCase(), data.slug)}`;
  if (!config) return { ok: true, slug: data.slug, url, customized: true };

  // Store the full layout over the starter one (same checks as the editor's Save).
  const { data: current } = await supabase.rpc("get_tree_customization", { p_slug: data.slug }).single();
  const saved = current
    ? await supabase.rpc("save_tree_customization", { p_slug: data.slug, p_expected_version: current.version, p_config: config.data }).single()
    : null;
  return { ok: true, slug: data.slug, url, customized: Boolean(saved && !saved.error && saved.data) };
}
