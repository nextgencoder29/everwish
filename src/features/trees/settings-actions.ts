"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

/**
 * Deletes one of the owner's published trees for good, with everything on it
 * (wishes, decorations, music, visits; the database cascades). Row-level
 * security only lets owners delete their own trees, and the owner types
 * "delete" to confirm, checked here too. Frees a place under the 10-tree limit.
 */
export async function deleteMyTree(treeSlug: string, confirmation: string): Promise<SettingsResult> {
  if (!slug.safeParse(treeSlug).success) return { ok: false, message: COPY.TREE_NOT_FOUND };
  if (confirmation.trim().toLowerCase() !== "delete") return { ok: false, message: 'Type "delete" to confirm.' };
  if (!(await signedIn())) return { ok: false, message: "Please sign in to change your tree." };
  const { data, error } = await (await createClient()).from("trees").delete().eq("slug", treeSlug).select("id");
  if (error) return { ok: false, message: "We couldn't delete this tree. Please try again." };
  if (!data?.length) return { ok: false, message: COPY.TREE_NOT_FOUND };
  revalidatePath("/me");
  redirect("/me?deleted=1");
}

const nameSchema = z.object({
  slug,
  title: z.string().trim().min(1, "Give your tree a title").max(40, "Use at most 40 characters"),
  ownerName: z.string().trim().min(1, "Add the name friends will see").max(30, "Use at most 30 characters"),
});

/**
 * Renames a published tree: its title and the name shown on it. The link stays
 * the same (it uses the tree's id, not its name). Row-level security only lets
 * owners change their own trees.
 */
export async function renameTree(input: z.input<typeof nameSchema>): Promise<SettingsResult> {
  const parsed = nameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  if (!(await signedIn())) return { ok: false, message: "Please sign in to change your tree." };
  const { data, error } = await (await createClient())
    .from("trees")
    .update({ title: parsed.data.title, owner_name: parsed.data.ownerName })
    .eq("slug", parsed.data.slug)
    .select("id");
  if (error) return { ok: false, message: "That didn't save. Please try again." };
  if (!data?.length) return { ok: false, message: COPY.TREE_NOT_FOUND };
  revalidatePath("/me");
  return { ok: true };
}
