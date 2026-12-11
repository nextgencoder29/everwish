import { useSyncExternalStore } from "react";
import { z } from "zod";

/**
 * A listener's music settings. Kept in this browser (localStorage, shared across
 * tabs) for everyone, and saved to the account of signed-in listeners so they
 * follow them to other devices (profiles.music_preferences, validated by the
 * database). The most recently changed copy wins.
 */
export const LOOP_MODES = ["all", "one", "off"] as const;
export type LoopMode = (typeof LOOP_MODES)[number];

export const musicPreferencesSchema = z.object({
  volume: z.number().min(0).max(1),
  muted: z.boolean(),
  /** all: loop the playlist · one: repeat the track · off: stop after the playlist */
  loop: z.enum(LOOP_MODES),
  /** Start music when a tree opens (if its owner turned music on and the browser allows it). */
  autoplay: z.boolean(),
  /** Soft interaction sounds (buttons, opening a wish, sending a wish). Off by default. */
  sfx: z.boolean(),
  /** Fade between tracks instead of cutting. */
  crossfade: z.boolean(),
  updatedAt: z.number().min(0),
});
export type MusicPreferences = z.infer<typeof musicPreferencesSchema>;

export const DEFAULT_PREFERENCES: MusicPreferences = {
  volume: 0.6,
  muted: false,
  loop: "all",
  autoplay: true,
  sfx: false,
  crossfade: true,
  updatedAt: 0,
};

const KEY = "everwish:music-preferences";

/** Fills gaps and drops anything invalid, field by field. */
export function sanitizePreferences(raw: unknown): MusicPreferences {
  const out: MusicPreferences = { ...DEFAULT_PREFERENCES };
  if (!raw || typeof raw !== "object") return out;
  const shape = musicPreferencesSchema.shape;
  for (const key of Object.keys(shape) as Array<keyof MusicPreferences>) {
    const parsed = shape[key].safeParse((raw as Record<string, unknown>)[key]);
    if (parsed.success) (out as Record<string, unknown>)[key] = parsed.data;
  }
  return out;
}

/** The newer of two copies (local vs. saved on the account). */
export function newestPreferences(a: MusicPreferences, b: MusicPreferences): MusicPreferences {
  return b.updatedAt > a.updatedAt ? b : a;
}

// ── store ────────────────────────────────────────────────────────────────────
let current: MusicPreferences | null = null;
const listeners = new Set<() => void>();
let remoteSave: ((p: MusicPreferences) => void) | null = null;
let remoteTimer: ReturnType<typeof setTimeout> | undefined;

function load(): MusicPreferences {
  try {
    return sanitizePreferences(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function emit() {
  for (const l of listeners) l();
}

export function getPreferences(): MusicPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  current ??= load();
  return current;
}

function persist(next: MusicPreferences) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  emit();
}

export function setPreferences(patch: Partial<Omit<MusicPreferences, "updatedAt">>) {
  const next = { ...getPreferences(), ...patch, updatedAt: Date.now() };
  persist(next);
  if (remoteSave) {
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => remoteSave?.(next), 800);
  }
}

/** Adopts the account's copy when it is newer than this browser's. */
export function adoptSavedPreferences(saved: unknown) {
  const remote = sanitizePreferences(saved);
  if (remote.updatedAt > getPreferences().updatedAt) persist(remote);
}

/** Signed-in listeners: where changes are also saved (debounced). */
export function setPreferencesSaver(save: ((p: MusicPreferences) => void) | null) {
  remoteSave = save;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      current = load();
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useMusicPreferences(): MusicPreferences {
  return useSyncExternalStore(subscribe, getPreferences, () => DEFAULT_PREFERENCES);
}
