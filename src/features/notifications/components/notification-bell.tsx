"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { Bell, CheckCheck, Settings } from "lucide-react";
import { cn } from "@/lib/cn";
import { markNotificationsRead } from "../actions";
import { timeAgo } from "../describe";

type BellItem = { id: string; type: string; createdAt: string; read: boolean; title: string; body: string; href: string | null };
type BellData = { signedIn: boolean; unread: number; latest: BellItem[] };

const POLL_MS = 60_000;

/**
 * The in-app notification bell: unread badge plus the five latest alerts.
 * Polls every minute (and when the tab comes back), only while the page is
 * visible. Renders nothing for visitors and guests.
 */
export function NotificationBell({ className }: { className?: string }) {
  const [data, setData] = useState<BellData | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } catch {
      /* offline: keep the last state */
    }
  }, []);

  useEffect(() => {
    // Defer the first fetch so it never competes with the page's own loading.
    const first = setTimeout(load, 0);
    const tick = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!data?.signedIn) return null;

  const markAll = () =>
    start(async () => {
      const res = await markNotificationsRead();
      if (res.ok) setData((d) => d && { ...d, unread: 0, latest: d.latest.map((n) => ({ ...n, read: true })) });
    });

  const label = data.unread ? `Notifications, ${data.unread} unread` : "Notifications";

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        data-testid="notification-bell"
        className="relative inline-flex size-10 items-center justify-center rounded-full border border-white/15 bg-night-850 text-gold-300 transition hover:border-gold-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300"
      >
        <Bell className="size-5" aria-hidden />
        {data.unread > 0 ? (
          <span
            className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[linear-gradient(180deg,#ffdf94,#f3b24c)] px-1 text-[12px] font-semibold text-ink-on-gold"
            data-testid="notification-badge"
          >
            {data.unread > 99 ? "99+" : data.unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line bg-night-900 p-3 shadow-2xl"
          data-testid="notification-panel"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-[16px] font-medium text-snow">Notifications</p>
            <button
              type="button"
              onClick={markAll}
              disabled={pending || data.unread === 0}
              className="flex items-center gap-1 text-[13px] text-gold-300 disabled:opacity-40"
              data-testid="bell-mark-all"
            >
              <CheckCheck className="size-4" aria-hidden /> Mark all read
            </button>
          </div>
          {data.latest.length === 0 ? (
            <p className="px-2 py-6 text-center text-[14px] text-mist">You&apos;re all caught up.</p>
          ) : (
            <ul className="space-y-1">
              {data.latest.map((n) => {
                const inner = (
                  <>
                    <span className="flex items-center gap-2">
                      {!n.read ? <span className="size-2 shrink-0 rounded-full bg-gold-300" aria-label="Unread" /> : null}
                      <span className="truncate text-[14px] text-snow">{n.title}</span>
                    </span>
                    <span className="line-clamp-2 text-[13px] text-mist">{n.body}</span>
                    <span className="text-[12px] text-fog">{timeAgo(n.createdAt)}</span>
                  </>
                );
                const cls = cn("flex flex-col gap-0.5 rounded-xl px-3 py-2", n.read ? "" : "bg-night-850");
                return (
                  <li key={n.id} data-testid="bell-item">
                    {n.href ? (
                      <Link href={n.href} className={cn(cls, "hover:bg-night-850")} onClick={() => setOpen(false)}>
                        {inner}
                      </Link>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-white/10 px-1 pt-2 text-[14px]">
            <Link href="/me/notifications" className="text-gold-300 underline-offset-4 hover:underline" onClick={() => setOpen(false)} data-testid="bell-see-all">
              See all
            </Link>
            <Link href="/me/settings" className="flex items-center gap-1 text-mist hover:text-snow" onClick={() => setOpen(false)}>
              <Settings className="size-4" aria-hidden /> Settings
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
