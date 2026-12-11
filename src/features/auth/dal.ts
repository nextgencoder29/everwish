import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SIGN_IN } from "./routes";
import { treePath } from "@/features/trees/urls";

export type SessionUser = {
  id: string;
  email: string | null;
  isGuest: boolean;
};

/**
 * Data Access Layer: the single place pages, actions and route handlers ask
 * "who is this?". getClaims() verifies the JWT, so the result can be trusted.
 * Memoised per request with React cache().
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const c = data.claims;
  return { id: c.sub, email: (c.email as string | undefined) || null, isGuest: Boolean(c.is_anonymous) };
});

/** Requires a registered (non-guest) account, otherwise sends the visitor to sign in. */
export async function requireRegisteredUser(returnTo: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.isGuest) redirect(`${SIGN_IN}?next=${encodeURIComponent(returnTo)}`);
  return user;
}

/**
 * Owner-only route guard. RLS only lets owners select their own trees, so a
 * non-owner gets no row: we then send them to the public tree page (or 404).
 */
export async function requireTreeOwner(slug: string, returnTo: string) {
  const user = await requireRegisteredUser(returnTo);
  const supabase = await createClient();

  const { data: tree } = await supabase
    .from("trees")
    .select("id, slug, title, owner_name, closes_at, accepting_wishes, created_at, leaderboard_visibility, leaderboard_show_anonymous, suspended_at, suspended_reason, wish_count")
    .eq("slug", slug)
    .maybeSingle();

  if (tree) return { user, tree };

  const { data: publicTree } = await supabase.rpc("get_public_tree", { p_slug: slug }).maybeSingle();
  if (publicTree) redirect(publicTree.owner_username ? treePath(publicTree.owner_username, slug) : `/t/${slug}`);
  notFound();
}
