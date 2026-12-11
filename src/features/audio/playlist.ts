import type { LoopMode } from "./preferences";

export type Playlist = { id: string; name: string; description: string | null; trackIds: string[] };

/**
 * The track to play after `index` in a playlist of `length` tracks, skipping
 * tracks that can't be played. null = stop.
 *   loop "one":  the same track again (when it finished by itself)
 *   loop "all":  wraps around to the start
 *   loop "off":  stops after the last track
 * A manual skip (`manual`) always moves on, wrapping around, even in "one"/"off".
 */
export function nextIndex(
  index: number,
  length: number,
  loop: LoopMode,
  { direction = 1, manual = false, skip = () => false }: { direction?: 1 | -1; manual?: boolean; skip?: (i: number) => boolean } = {},
): number | null {
  if (length <= 0) return null;
  if (!manual && loop === "one") return skip(index) ? null : index;
  for (let step = 1; step <= length; step++) {
    const raw = index + direction * step;
    if (!manual && loop === "off" && (raw >= length || raw < 0)) return null;
    const i = ((raw % length) + length) % length;
    if (!skip(i)) return i;
  }
  return null;
}

/** Where a tree's own song starts: the first playlist that has it, else the first playlist. */
export function startingPoint(playlists: Playlist[], trackId: string | null): { playlistId: string; index: number } | null {
  if (!playlists.length) return null;
  const holder = trackId ? playlists.find((p) => p.trackIds.includes(trackId)) : undefined;
  if (holder) return { playlistId: holder.id, index: holder.trackIds.indexOf(trackId!) };
  return { playlistId: playlists[0].id, index: 0 };
}

export const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
