import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SIGN_IN } from "./routes";
import { getSessionUser, type SessionUser } from "./dal";

export type StaffRole = "moderator" | "admin";

/**
 * The signed-in person's staff role, as the DATABASE reports it (staff_role()
 * reads the profile and ignores suspended accounts). Never from the JWT or the
 * browser. null for everyone else.
 */
export const getStaffRole = cache(async (): Promise<StaffRole | null> => {
  const user = await getSessionUser();
  if (!user || user.isGuest) return null;
  const { data, error } = await (await createClient()).rpc("staff_role");
  if (error || (data !== "moderator" && data !== "admin")) return null;
  return data;
});

/**
 * Guard for the admin area. Visitors go to sign in; signed-in people without
 * the role get a 404 (the area doesn't advertise itself). Every admin database
 * function checks the role again, so this is not the only line of defence.
 */
export async function requireStaff(min: StaffRole, returnTo: string): Promise<{ user: SessionUser; role: StaffRole }> {
  const user = await getSessionUser();
  if (!user || user.isGuest) redirect(`${SIGN_IN}?next=${encodeURIComponent(returnTo)}`);
  const role = await getStaffRole();
  if (!role || (min === "admin" && role !== "admin")) notFound();
  return { user, role };
}
