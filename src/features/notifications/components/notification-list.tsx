"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Bell, Gift, Mail, MailOpen, ShieldAlert, Trash2, Flag } from "lucide-react";
import { RingButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { deleteNotification, markNotificationUnread, markNotificationsRead } from "../actions";
import { describeNotification, timeAgo, type NotificationItem } from "../describe";

const ICON: Record<NotificationItem["type"], React.ReactNode> = {
  new_wish: <Gift />,
  tree_revealed: <Bell />,
  report_update: <Flag />,
  system: <ShieldAlert />,
};

/** The inbox list: each notification with read/unread and delete. Opening a linked one marks it read. */
export function NotificationList({ items }: { items: NotificationItem[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await fn();
      setError(res.ok ? null : (res.message ?? "That didn't work."));
    });

  return (
    <>
      {error ? (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      ) : null}
      <ul className="space-y-2" data-testid="notification-list" aria-busy={pending}>
        {items.map((n) => {
          const view = describeNotification(n);
          const unread = !n.readAt;
          return (
            <li
              key={n.id}
              data-testid="notification-item"
              data-type={n.type}
              data-unread={unread || undefined}
              className={cn("flex gap-3 rounded-xl border px-4 py-3", unread ? "border-gold-muted/50 bg-night-850" : "border-white/5 bg-night-900/60")}
            >
              <span className="mt-0.5 text-gold-300 [&_svg]:size-5" aria-hidden>
                {ICON[n.type]}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex items-center gap-2 text-[16px] text-snow">
                  {unread ? <span className="size-2 shrink-0 rounded-full bg-gold-300" aria-label="Unread" /> : null}
                  {view.href ? (
                    <Link href={view.href} className="underline-offset-4 hover:underline" onClick={() => unread && markNotificationsRead([n.id])}>
                      {view.title}
                    </Link>
                  ) : (
                    view.title
                  )}
                </p>
                <p className="text-[14px] text-mist">{view.body}</p>
                <p className="text-[12px] text-fog">
                  <time dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
                </p>
              </div>
              <div className="flex shrink-0 items-start gap-2">
                <RingButton
                  size="sm"
                  label={unread ? "Mark as read" : "Mark as unread"}
                  disabled={pending}
                  onClick={() => run(() => (unread ? markNotificationsRead([n.id]) : markNotificationUnread(n.id)))}
                  data-testid={unread ? "notification-mark-read" : "notification-mark-unread"}
                >
                  {unread ? <MailOpen /> : <Mail />}
                </RingButton>
                <RingButton size="sm" label="Delete notification" disabled={pending} onClick={() => run(() => deleteNotification(n.id))} data-testid="notification-delete">
                  <Trash2 />
                </RingButton>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** "Mark all as read" for the inbox header. */
export function MarkAllReadButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={disabled || pending}
      onClick={() => start(async () => void (await markNotificationsRead()))}
      className="h-10 rounded-full border border-white/15 bg-night-850 px-4 text-[15px] text-snow transition hover:border-gold-muted disabled:opacity-40"
      data-testid="mark-all-read"
    >
      Mark all as read
    </button>
  );
}
