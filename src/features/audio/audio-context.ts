/**
 * One Web Audio context for the whole page (music and sound effects share it).
 * Browsers create it "suspended" until the visitor interacts; resume() inside a
 * tap or key press unlocks it.
 */
let ctx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

/** Tries to unlock audio; resolves true when sound can play. */
export async function unlockAudio(waitMs = 300): Promise<boolean> {
  const c = getAudioContext();
  if (!c) return true; // no Web Audio: plain <audio> playback decides
  if (c.state === "running") return true;
  await Promise.race([c.resume().catch(() => undefined), new Promise((r) => setTimeout(r, waitMs))]);
  return (c.state as AudioContextState) === "running";
}
