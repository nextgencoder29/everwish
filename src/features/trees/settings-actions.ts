"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/features/auth/dal";
import { createClient } from "@/lib/supabase/server";

/**
 * The owner's tree settings. The database checks ownership again (and answers
 * TREE_NOT_FOUND to anyone else), so these actions only validate the input.
 */
export type SettingsResult = { ok: true } | { ok: false; message: string };

const slug = z.string().regex(/^[2-9a-zA-Z]{6,16}$/);
const leaderboardSchema = z.object({
  slug,
  visibility: z.enum(["public", "owner", "hidden"]),
  showAnonymous: z.boolean(),
});

const COPY: Record<string, string> = {
  TREE_NOT_FOUND: "This tree doesn't exist anymore, or it isn't yours.",
  TREE_SUSPENDED: "Everwish has closed this tree, so it can't take wishes. Check your notifications for details.",
};

async function signedIn() {
  const user = await getSessionUser();
  return Boolean(user && !user.isGuest);
}

export async function saveLeaderboardSettings(input: z.input<typeof leaderboardSchema>): Promise<SettingsResult> {
  const parsed = leaderboardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Please choose a valid option." };
  if (!(await signedIn())) return { ok: false, message: "Please sign in to change your tree." };
  const { error } = await (await createClient()).rpc("set_tree_leaderboard", {
    p_slug: parsed.data.slug,
    p_visibility: parsed.data.visibility,
    p_show_anonymous: parsed.data.showAnonymous,
  });
  if (error) return { ok: false, message: COPY[error.message] ?? "That didn't save. Please try again." };
  refresh();
  return { ok: true };
}

export async function setAcceptingWishes(treeSlug: string, accepting: boolean): Promise<SettingsResult> {
  if (!slug.safeParse(treeSlug).success) return { ok: false, message: COPY.TREE_NOT_FOUND };
  if (!(await signedIn())) return { ok: false, message: "Please sign in to change your tree." };
  const { error } = await (await createClient()).rpc("set_tree_accepting_wishes", { p_slug: treeSlug, p_accepting: Boolean(accepting) });
  if (error) return { ok: false, message: COPY[error.message] ?? "That didn't save. Please try again." };
  refresh();
  return { ok: true };
}
