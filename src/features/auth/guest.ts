"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * Public guest access: visitors can browse trees with no session at all. When a
 * guest performs a write (e.g. hanging a wish) we give them an anonymous Supabase
 * session so the database can attribute the wish to them (to edit/delete it
 * before the reveal) without asking them to register.
 */
export async function ensureGuestSession(): Promise<{ userId: string; isGuest: boolean }> {
  const supabase = createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) return { userId: data.claims.sub, isGuest: Boolean(data.claims.is_anonymous) };

  const { data: signIn, error } = await supabase.auth.signInAnonymously();
  if (error || !signIn.user) throw error ?? new Error("Could not start a guest session");
  return { userId: signIn.user.id, isGuest: true };
}
