import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { timeoutFetch } from "@/lib/supabase/timeout-fetch";
import type { Database } from "@/types/database";
import { DEFAULT_GEOMETRY, geometrySchema } from "./engine/config";
import type { BackgroundAsset, DecorationAsset, TreeDesign, TreeGeometry } from "./engine/types";

export type CatalogItem = { id: string; name: string; image: string };
export type TreeTemplate = TreeDesign;
export type MusicTrack = { id: string; title: string; mp3: string; ogg: string | null; duration: number | null };
/** A named set of catalog tracks, in play order. */
export type MusicPlaylist = { id: string; name: string; description: string | null; trackIds: string[] };
/** A wish card design; `image` is the card's corner art (the paper is drawn in CSS). */
export type WishDesign = { id: string; name: string; image: string; placeholder: string };
export type Catalog = {
  templates: TreeDesign[];
  backgrounds: BackgroundAsset[];
  decorations: DecorationAsset[];
  music: MusicTrack[];
  playlists: MusicPlaylist[];
  wishDesigns: WishDesign[];
};

/** Geometry is validated by the database; parse again so a bad row can never crash rendering. */
function parseGeometry(raw: unknown): TreeGeometry {
  const parsed = geometrySchema.safeParse(raw);
  return parsed.success ? (parsed.data as TreeGeometry) : DEFAULT_GEOMETRY;
}

/**
 * The asset catalog (your trees, backgrounds, ornaments, music and wish cards) from
 * the database. Public, identical for every user and rarely changes → cached.
 *
 * By default only active items: what people can pick in the wizard and editor.
 * `includeRetired` also returns retired items (is_active = false), so trees and
 * wishes that already use them keep rendering on public pages.
 */
export async function getCatalog(includeRetired = false): Promise<Catalog> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");

  const db = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
    global: { fetch: timeoutFetch() },
  });
  const active = includeRetired ? [true, false] : [true];
  const [templates, backgrounds, decorations, music, wishDesigns, playlists] = await Promise.all([
    db.from("tree_templates").select("id, name, category, image_path, geometry").in("is_active", active).order("sort_order"),
    db.from("backgrounds").select("id, name, image_path").in("is_active", active).order("sort_order"),
    db.from("decorations").select("id, name, image_path, kind, default_scale").in("is_active", active).order("sort_order"),
    db.from("music_tracks").select("id, title, mp3_path, ogg_path, duration_sec").in("is_active", active).order("sort_order"),
    db.from("wish_designs").select("id, name, image_path, placeholder").in("is_active", active).order("sort_order"),
    db
      .from("playlists")
      .select("id, name, description, playlist_tracks(track_id, position)")
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  const failed = [templates, backgrounds, decorations, music, wishDesigns, playlists].find((r) => r.error);
  if (failed?.error) throw new Error(`Catalog unavailable: ${failed.error.message}`);

  return {
    templates: templates.data!.map((t) => ({
      id: t.id,
      name: t.name,
      image: t.image_path,
      category: t.category as "classic" | "themed",
      geometry: parseGeometry(t.geometry),
    })),
    backgrounds: backgrounds.data!.map((b) => ({ id: b.id, name: b.name, image: b.image_path })),
    decorations: decorations.data!.map((d) => ({
      id: d.id,
      name: d.name,
      image: d.image_path,
      kind: d.kind as DecorationAsset["kind"],
      defaultScale: Number(d.default_scale),
    })),
    music: music.data!.map((m) => ({ id: m.id, title: m.title, mp3: m.mp3_path, ogg: m.ogg_path, duration: m.duration_sec })),
    playlists: playlists.data!.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      trackIds: [...p.playlist_tracks].sort((a, b) => a.position - b.position).map((t) => t.track_id),
    })),
    wishDesigns: wishDesigns.data!.map((w) => ({ id: w.id, name: w.name, image: w.image_path, placeholder: w.placeholder })),
  };
}
