"use client";

import { MotionConfig, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";

const noSubscribe = () => () => {};

/**
 * A date in the visitor's own locale and time zone. The server (and the first
 * hydration pass) renders UTC; right after hydration React re-renders with the
 * browser's zone. A plain `typeof window` check is not enough: hydration keeps
 * the server's text, so the date would stay in UTC.
 */
export function LocalDate({ iso, withTime = false }: { iso: string; withTime?: boolean }) {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  const date = new Date(iso);
  const options: Intl.DateTimeFormatOptions = withTime
    ? { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }
    : { month: "long", day: "numeric", year: "numeric" };
  const text = inBrowser
    ? date.toLocaleString(undefined, options)
    : date.toLocaleString("en-US", { ...options, timeZone: "UTC" });
  return <time dateTime={iso}>{text}</time>;
}

/** Honours the visitor's "reduce motion" setting for every animation below it. */
export function Motion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Fades and lifts a section in as it first appears. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Re-fetches the page's server data when the visitor comes back to the tab (and,
 * with `everyMs`, periodically while it is visible), so new wishes and the
 * counter show up without a manual reload.
 */
export function RefreshOnFocus({ everyMs }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5_000) return;
      last = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = everyMs ? window.setInterval(refresh, everyMs) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      if (timer) window.clearInterval(timer);
    };
  }, [router, everyMs]);
  return null;
}
