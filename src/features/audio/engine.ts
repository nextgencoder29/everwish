import { getAudioContext, unlockAudio } from "./audio-context";

export type EngineTrack = { id: string; title: string; mp3: string; ogg: string | null };
export type EngineStatus = "idle" | "loading" | "playing" | "paused" | "blocked" | "unavailable";

type Deck = { el: HTMLAudioElement; gain: GainNode | null; trackId: string | null };

type Events = {
  onStatus: (status: EngineStatus, trackId: string | null) => void;
  /** A track finished by itself. */
  onEnded: (trackId: string) => void;
  /** A track's file is missing or can't be decoded. */
  onUnavailable: (trackId: string) => void;
  onTime: (current: number, duration: number) => void;
};

export const FADE_IN_MS = 500;
export const FADE_OUT_MS = 350;
export const CROSSFADE_MS = 1200;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Background music with smooth transitions. Two "decks" (HTML5 Audio elements)
 * run through Web Audio gain nodes into one master volume, so play and pause
 * fade, and changing track crossfades (old fades out while the new fades in).
 * Gain nodes also work on iPhones, where an audio element's own volume is
 * read-only. Without Web Audio, it falls back to the elements' volume.
 *
 * Autoplay: browsers only allow sound after the visitor interacts. play() with
 * { gesture: false } reports "blocked" instead of playing silently; call it again
 * from a tap/click/key press.
 */
export class MusicEngine {
  private decks: [Deck, Deck];
  private active = 0;
  private master: GainNode | null = null;
  private graph = false;
  private volume = 0.6;
  private muted = false;
  private crossfade = true;
  private request = 0;
  private failed = new Set<string>();
  private status: EngineStatus = "idle";

  constructor(private events: Events) {
    this.decks = [this.makeDeck(), this.makeDeck()];
  }

  private makeDeck(): Deck {
    const el = new Audio();
    el.preload = "none";
    const deck: Deck = { el, gain: null, trackId: null };
    el.addEventListener("error", () => deck.trackId && this.fail(deck.trackId));
    el.addEventListener("ended", () => {
      if (deck === this.decks[this.active] && deck.trackId) this.events.onEnded(deck.trackId);
    });
    const time = () => deck === this.decks[this.active] && this.events.onTime(el.currentTime, el.duration);
    el.addEventListener("timeupdate", time);
    el.addEventListener("durationchange", time);
    el.addEventListener("waiting", () => deck === this.decks[this.active] && this.status === "playing" && this.set("loading"));
    el.addEventListener("playing", () => deck === this.decks[this.active] && this.status === "loading" && this.set("playing"));
    return deck;
  }

  private set(status: EngineStatus) {
    this.status = status;
    this.events.onStatus(status, this.decks[this.active].trackId);
  }

  private fail(trackId: string) {
    if (this.failed.has(trackId)) return;
    this.failed.add(trackId);
    if (this.decks[this.active].trackId === trackId) this.set("unavailable");
    this.events.onUnavailable(trackId);
  }

  isUnavailable(trackId: string) {
    return this.failed.has(trackId);
  }

  private source(track: EngineTrack, el: HTMLAudioElement) {
    return track.ogg && el.canPlayType("audio/ogg") ? track.ogg : track.mp3;
  }

  /** Wires the decks through Web Audio (once). Must not run during server rendering. */
  private ensureGraph() {
    if (this.graph) return;
    this.graph = true;
    const ctx = getAudioContext();
    if (!ctx) return;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    for (const deck of this.decks) {
      deck.gain = ctx.createGain();
      ctx.createMediaElementSource(deck.el).connect(deck.gain).connect(this.master);
    }
    this.master.gain.value = this.level();
  }

  private level() {
    return this.muted ? 0 : this.volume;
  }

  /** Ramp one deck to `value` (0–1) over `ms`. */
  private ramp(deck: Deck, value: number, ms: number) {
    const ctx = getAudioContext();
    if (deck.gain && ctx) {
      const t = ctx.currentTime;
      deck.gain.gain.cancelScheduledValues(t);
      deck.gain.gain.setValueAtTime(deck.gain.gain.value, t);
      if (ms > 0) deck.gain.gain.linearRampToValueAtTime(value, t + ms / 1000);
      else deck.gain.gain.setValueAtTime(value, t);
      return;
    }
    // Fallback: no Web Audio, so no fades: set the element's own volume.
    deck.el.volume = Math.max(0, Math.min(1, value * this.level()));
  }

  private applyMaster() {
    const ctx = getAudioContext();
    if (this.master && ctx) {
      this.master.gain.setTargetAtTime(this.level(), ctx.currentTime, 0.04);
    } else {
      this.decks[this.active].el.volume = this.level();
    }
  }

  /** Loads a track without playing it, so a missing file shows up straight away. */
  cue(track: EngineTrack) {
    const deck = this.decks[this.active];
    if (deck.trackId === track.id) return;
    deck.el.pause();
    deck.trackId = track.id;
    if (this.failed.has(track.id)) return this.set("unavailable"); // already known to be missing: no second request
    deck.el.preload = "metadata";
    deck.el.src = this.source(track, deck.el);
    this.set("idle");
  }

  /**
   * Plays `track` (crossfading from the current one) or resumes the current track.
   * `gesture`: called from a tap / key press, so the browser will allow sound.
   */
  async play(track?: EngineTrack, { gesture = false }: { gesture?: boolean } = {}) {
    const id = ++this.request;
    const current = this.decks[this.active];
    const switching = Boolean(track && current.trackId !== track.id);
    const deck = switching ? this.decks[1 - this.active] : current;
    const trackId = switching ? track!.id : current.trackId;
    if (!trackId) return;
    if (this.failed.has(trackId)) {
      if (switching) this.active = 1 - this.active;
      deck.trackId = trackId;
      return this.set("unavailable");
    }

    this.ensureGraph();
    const unlocked = await unlockAudio(gesture ? 1500 : 300);
    if (id !== this.request) return;

    if (switching) {
      deck.el.pause();
      deck.trackId = track!.id;
      deck.el.preload = "auto";
      deck.el.src = this.source(track!, deck.el);
    }
    if (!unlocked) {
      if (switching) this.swap();
      return this.set("blocked");
    }

    if (switching) this.swap();
    this.set("loading");
    this.ramp(deck, 0, 0);
    try {
      await deck.el.play();
    } catch (e) {
      if (id !== this.request) return;
      const name = (e as DOMException)?.name;
      if (name === "NotAllowedError") return this.set("blocked");
      if (name === "AbortError") return;
      return this.fail(trackId);
    }
    if (id !== this.request) return;

    const fade = switching ? (this.crossfade ? CROSSFADE_MS : 0) : FADE_IN_MS;
    this.ramp(deck, 1, fade);
    if (!this.master) deck.el.volume = this.level();
    const other = this.decks[1 - this.active];
    if (!other.el.paused) {
      this.ramp(other, 0, fade);
      void sleep(fade + 50).then(() => {
        if (this.decks[this.active] !== other) other.el.pause();
      });
    }
    this.set("playing");
  }

  private swap() {
    this.active = 1 - this.active;
  }

  async pause(ms = FADE_OUT_MS) {
    this.request++;
    const deck = this.decks[this.active];
    if (deck.el.paused) return this.status === "playing" || this.status === "loading" ? this.set("paused") : undefined;
    this.ramp(deck, 0, ms);
    this.set("paused");
    await sleep(ms);
    if (this.status === "paused") deck.el.pause();
  }

  seek(seconds: number) {
    const el = this.decks[this.active].el;
    if (Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration, seconds));
  }

  /** Plays the current track again from the start (repeat one). */
  restart() {
    const el = this.decks[this.active].el;
    el.currentTime = 0;
    void el.play().catch(() => undefined);
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyMaster();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyMaster();
  }

  setCrossfade(on: boolean) {
    this.crossfade = on;
  }

  get currentTrackId() {
    return this.decks[this.active].trackId;
  }

  get isPlaying() {
    return this.status === "playing" || this.status === "loading";
  }

  destroy() {
    this.request++;
    for (const deck of this.decks) {
      deck.el.pause();
      deck.el.removeAttribute("src");
      deck.el.load();
      deck.gain?.disconnect();
    }
    this.master?.disconnect();
  }
}
