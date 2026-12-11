import { NextResponse } from "next/server";
import { getSessionUser } from "@/features/auth/dal";
import { describeNotification } from "@/features/notifications/describe";
import { getNotifications, getUnreadCount } from "@/features/notifications/queries";

/**
 * GET /api/notifications: the bell's data for the signed-in person: the unread
 * count and the five latest notifications. Visitors and guests get zero.
 * Never cached (it is personal).
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user || user.isGuest) return NextResponse.json({ signedIn: false, unread: 0, latest: [] }, { headers });
  try {
    const [unread, latest] = await Promise.all([getUnreadCount(), getNotifications({ limit: 5 })]);
    return NextResponse.json(
      {
        signedIn: true,
        unread,
        latest: latest.map((n) => ({ id: n.id, type: n.type, createdAt: n.createdAt, read: Boolean(n.readAt), ...describeNotification(n) })),
      },
      { headers },
    );
  } catch {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503, headers });
  }
}
