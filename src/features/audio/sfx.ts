import { getAudioContext } from "./audio-context";
import { getPreferences } from "./preferences";

/**
 * Optional interaction sounds, synthesized in the browser with Web Audio (soft
 * bell-like tones, so there are no sound files and no licensing). Off unless the
 * listener turns them on in the music settings; silent while the music is muted
 * or before the browser allows sound.
 */
export type Sfx = "tap" | "open" | "toggle" | "success" | "copy";

type Note = { freq: number; at: number; dur: number; gain: number; type?: OscillatorType };

const SOUNDS: Record<Sfx, Note[]> = {
  tap: [{ freq: 880, at: 0, dur: 0.09, gain: 0.08, type: "sine" }],
  toggle: [
    { freq: 660, at: 0, dur: 0.07, gain: 0.07 },
    { freq: 990, at: 0.05, dur: 0.08, gain: 0.06 },
  ],
  open: [
    { freq: 784, at: 0, dur: 0.25, gain: 0.07, type: "triangle" },
    { freq: 1175, at: 0.06, dur: 0.3, gain: 0.05, type: "sine" },
  ],
  copy: [
    { freq: 1047, at: 0, dur: 0.12, gain: 0.06 },
    { freq: 1319, at: 0.08, dur: 0.16, gain: 0.05 },
  ],
  // A little rising chime (C6 E6 G6 C7)
  success: [
    { freq: 1047, at: 0, dur: 0.35, gain: 0.06, type: "triangle" },
    { freq: 1319, at: 0.09, dur: 0.35, gain: 0.055, type: "triangle" },
    { freq: 1568, at: 0.18, dur: 0.4, gain: 0.05, type: "triangle" },
    { freq: 2093, at: 0.27, dur: 0.6, gain: 0.045, type: "sine" },
  ],
};

/** Plays a sound effect if the listener enabled them. Safe to call anywhere. */
export function playSfx(name: Sfx) {
  const prefs = getPreferences();
  if (!prefs.sfx || prefs.muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state !== "running") void ctx.resume().catch(() => undefined); // effects follow a tap, so this unlocks
  const level = Math.max(0.15, prefs.volume);
  const start = ctx.currentTime + 0.01;
  for (const n of SOUNDS[name]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.value = n.freq;
    const t = start + n.at;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(n.gain * level, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + n.dur + 0.02);
    osc.onended = () => gain.disconnect();
  }
  sfxPlayed(name);
}

/** For tests: the last effects played (window.__everwishSfx). */
function sfxPlayed(name: Sfx) {
  const w = window as unknown as { __everwishSfx?: Sfx[] };
  (w.__everwishSfx ??= []).push(name);
}
