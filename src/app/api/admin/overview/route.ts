import { NextResponse } from "next/server";
import { getSessionUser } from "@/features/auth/dal";
import { getStaffRole } from "@/features/auth/staff";
import { getDailyActivity, getOverview } from "@/features/admin/queries";

/**
 * GET /api/admin/overview: dashboard totals and the last 14 days as JSON, for
 * staff only (401 without a session, 403 without a staff role). The database
 * checks the role again inside admin_overview().
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user || user.isGuest) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
  const role = await getStaffRole();
  if (!role) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers });
  try {
    const [overview, activity] = await Promise.all([getOverview(), getDailyActivity(14)]);
    return NextResponse.json({ role, overview, activity }, { headers });
  } catch {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503, headers });
  }
}
