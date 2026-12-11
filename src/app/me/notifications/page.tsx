import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BellOff, Inbox } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { buttonClass } from "@/components/ui/button";
import { requireRegisteredUser } from "@/features/auth/dal";
import { getStaffRole } from "@/features/auth/staff";
import { LoadingBlock } from "@/features/auth/components/loading";
import { AccountNav } from "@/features/account/components/account-nav";
import { MarkAllReadButton, NotificationList } from "@/features/notifications/components/notification-list";
import { INBOX_PAGE_SIZE, getNotifications, getUnreadCount } from "@/features/notifications/queries";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

type Props = PageProps<"/me/notifications">;

/** The in-app inbox: new-wish alerts, Christmas, report updates and messages from Everwish. */
export default function NotificationsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 pt-8 pb-28 sm:pb-8">
      <Suspense fallback={<LoadingBlock />}>
        <InboxView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function InboxView({ searchParams }: Pick<Props, "searchParams">) {
  await requireRegisteredUser("/me/notifications");
  const sp = await searchParams;
  const unreadOnly = sp.filter === "unread";
  const before = typeof sp.before === "string" && !Number.isNaN(Date.parse(sp.before)) ? sp.before : undefined;
  const [items, unread, role] = await Promise.all([
    getNotifications({ unreadOnly, before, limit: INBOX_PAGE_SIZE + 1 }),
    getUnreadCount(),
    getStaffRole(),
  ]);
  const hasMore = items.length > INBOX_PAGE_SIZE;
  const shown = items.slice(0, INBOX_PAGE_SIZE);
  const base = unreadOnly ? "/me/notifications?filter=unread" : "/me/notifications";
  const tab = (active: boolean) =>
    cn("inline-flex h-9 items-center rounded-full border px-4 text-[15px]", active ? "border-gold-300 text-snow" : "border-line text-mist hover:text-snow");

  return (
    <>
      <AccountNav current="notifications" isStaff={Boolean(role)} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[30px] leading-tight font-semibold text-snow">Notifications</h1>
          <p className="text-[15px] text-mist" data-testid="unread-count">
            {unread === 0 ? "No unread notifications" : `${unread} unread`}
          </p>
        </div>
        <MarkAllReadButton disabled={unread === 0} />
      </header>

      <div className="flex gap-2" role="tablist" aria-label="Show">
        <Link href="/me/notifications" className={tab(!unreadOnly)} role="tab" aria-selected={!unreadOnly}>
          All
        </Link>
        <Link href="/me/notifications?filter=unread" className={tab(unreadOnly)} role="tab" aria-selected={unreadOnly} data-testid="filter-unread">
          Unread
        </Link>
      </div>

      <Panel>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-[15px] text-mist" data-testid="notifications-empty">
            {unreadOnly ? <Inbox className="size-7 text-gold-muted" aria-hidden /> : <BellOff className="size-7 text-gold-muted" aria-hidden />}
            <p className="text-[18px] text-snow">{unreadOnly ? "You're all caught up" : before ? "No older notifications" : "No notifications yet"}</p>
            <p>When someone hangs a wish on your tree, you&apos;ll hear about it here.</p>
            <Link href="/me/settings" className={buttonClass("outline", "mt-2 h-10 px-5 text-[15px]")}>
              Notification settings
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <NotificationList items={shown} />
            <div className="flex justify-between text-[15px]">
              {before ? (
                <Link href={base} className="text-gold-300 underline-offset-4 hover:underline">
                  Newest
                </Link>
              ) : (
                <span />
              )}
              {hasMore ? (
                <Link
                  href={`${base}${base.includes("?") ? "&" : "?"}before=${encodeURIComponent(shown[shown.length - 1].createdAt)}`}
                  className="text-gold-300 underline-offset-4 hover:underline"
                  data-testid="notifications-older"
                >
                  Older
                </Link>
              ) : null}
            </div>
          </div>
        )}
      </Panel>
    </>
  );
}
