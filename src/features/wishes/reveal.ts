/**
 * The one universal reveal: every wish opens on the first 25 December on or after
 * the day it was written (00:00 UTC), and stays open for good. The database
 * decides who may read what (public.wish_unlock_at / wish_is_unlocked); these
 * helpers only word it for people. Dates are shown in UTC so "25 December" never
 * turns into "24 December" in the Americas.
 */
export const REVEAL_LABEL = "Christmas Day";

/** "December 25, 2026" */
export function formatRevealDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Whole days left until `targetIso`, counted on the server's clock (`nowIso`). */
export function daysUntil(targetIso: string, nowIso: string): number {
  return Math.max(0, Math.ceil((Date.parse(targetIso) - Date.parse(nowIso)) / 86_400_000));
}

/** "18 days to go", "1 day to go", "today". */
export function countdownLabel(targetIso: string, nowIso: string): string {
  const days = daysUntil(targetIso, nowIso);
  return days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"} to go`;
}
