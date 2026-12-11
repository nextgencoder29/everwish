import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { NotificationItem } from "./describe";

export const INBOX_PAGE_SIZE = 20;

type Row = {
  id: string;
  type: NotificationItem["type"];
  created_at: string;
  read_at: string | null;
  tree_slug: string | null;
  tree_title: string | null;
  owner_username: string | null;
  payload: unknown;
};

export const toItem = (r: Row): NotificationItem => ({
  id: r.id,
  type: r.type,
  createdAt: r.created_at,
  readAt: r.read_at,
  treeSlug: r.tree_slug,
  treeTitle: r.tree_title,
  ownerUsername: r.owner_username,
  payload: r.payload && typeof r.payload === "object" && !Array.isArray(r.payload) ? (r.payload as Record<string, unknown>) : {},
});

/** The signed-in person's notifications, newest first (the database only returns their own). */
export async function getNotifications(opts: { unreadOnly?: boolean; limit?: number; before?: string } = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_notifications", {
    p_unread_only: opts.unreadOnly ?? false,
    p_limit: opts.limit ?? INBOX_PAGE_SIZE,
    p_before: opts.before,
  });
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  return (data ?? []).map(toItem);
}

export async function getUnreadCount(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_unread_notification_count");
  if (error) throw new Error(`Could not count notifications: ${error.message}`);
  return data ?? 0;
}

export type NotificationPreferences = {
  newWishInApp: boolean;
  newWishEmail: "off" | "instant" | "daily";
  christmasInApp: boolean;
  christmasEmail: boolean;
  reportUpdatesInApp: boolean;
  hasEmail: boolean;
};

export async function getPreferences(): Promise<NotificationPreferences> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_notification_preferences").single();
  if (error || !data) throw new Error(`Could not load notification settings: ${error?.message}`);
  return {
    newWishInApp: data.new_wish_in_app,
    newWishEmail: data.new_wish_email,
    christmasInApp: data.christmas_in_app,
    christmasEmail: data.christmas_email,
    reportUpdatesInApp: data.report_updates_in_app,
    hasEmail: data.has_email,
  };
}
