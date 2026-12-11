import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PAGE_SIZE } from "./list-params";

export { parseListParams, totalPages } from "./list-params";

/**
 * Read side of the admin dashboard. Every function here calls a database
 * function that checks the caller's staff role itself; with no role it fails
 * with FORBIDDEN, so these are safe even if a page forgets its guard.
 */

async function call<T>(fn: (db: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{ data: T | null; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await fn(await createClient());
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data as T;
}

export const getOverview = async () =>
  (await call((db) => db.rpc("admin_overview"), "the overview"))[0];

export const getDailyActivity = (days = 14) => call((db) => db.rpc("admin_daily_activity", { p_days: days }), "activity");

export const getRecentActions = (limit = 50) => call((db) => db.rpc("admin_recent_actions", { p_limit: limit }), "the audit log");

export const listUsers = (search: string | undefined, status: string, page: number) =>
  call((db) => db.rpc("admin_list_users", { p_search: search, p_status: status, p_page: page, p_per_page: ADMIN_PAGE_SIZE }), "users");

export const listTrees = (search: string | undefined, status: string, page: number) =>
  call((db) => db.rpc("admin_list_trees", { p_search: search, p_status: status, p_page: page, p_per_page: ADMIN_PAGE_SIZE }), "trees");

export const listWishes = (filter: string, search: string | undefined, page: number) =>
  call((db) => db.rpc("admin_list_wishes", { p_filter: filter, p_search: search, p_page: page, p_per_page: ADMIN_PAGE_SIZE }), "wishes");

export const listReports = (status: string, page: number) =>
  call((db) => db.rpc("admin_list_reports", { p_status: status, p_page: page, p_per_page: ADMIN_PAGE_SIZE }), "reports");

export const getAbuseByKind = (days: number) => call((db) => db.rpc("admin_abuse_by_kind", { p_days: days }), "refused attempts");
export const getAbuseSources = (days: number) => call((db) => db.rpc("admin_abuse_sources", { p_days: days, p_limit: 20 }), "sources");
export const getAbuseTargets = (days: number) => call((db) => db.rpc("admin_abuse_targets", { p_days: days, p_limit: 20 }), "targets");
export const getSpamSignals = (days: number) => call((db) => db.rpc("admin_spam_signals", { p_days: days }), "spam signals");
