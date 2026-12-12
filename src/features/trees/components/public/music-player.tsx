"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Settings2,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { RingButton } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { useAccountMusicPreferences } from "@/features/audio/account-sync";
import { MusicEngine, type EngineStatus } from "@/features/audio/engine";
import { formatTime, nextIndex, startingPoint, type Playlist } from "@/features/audio/playlist";
import { getPreferences, setPreferences, useMusicPreferences, type LoopMode } from "@/features/audio/preferences";
import { playSfx } from "@/features/audio/sfx";
import type { MusicPlaylist, MusicTrack } from "../../catalog";

const LOOP_NEXT: Record<LoopMode, LoopMode> = { all: "one", one: "off", off: "all" };
const LOOP_LABEL: Record<LoopMode, string> = {
  all: "Loop: playlist",
  one: "Loop: this track",
  off: "Loop: off",
};

/**
 * The tree's background music, styled after the sheet's audio row (play circle,
 * track name, gold waveform), with track and playlist selection, volume, mute,
 * loop modes and listening settings in a panel that unfolds below.
 *
 * Music starts on the tree's own song. It starts by itself only when the owner
 * turned autoplay on, the listener's "Play music automatically" setting allows
 * it AND the browser allows sound; when the browser blocks it, the player says
 * so and starts on the visitor's first tap or key press on the page.
 */
export function MusicPlayer({
  tracks,
  playlists: catalogPlaylists,
  trackId,
  autoplay,
  treeTitle,
}: {
  tracks: MusicTrack[];
  playlists: MusicPlaylist[];
  trackId: string;
  autoplay: boolean;
  treeTitle: string;
}) {
  useAccountMusicPreferences();
  const prefs = useMusicPreferences();
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  // Playlists, limited to tracks that exist. A tree song that's in no playlist gets its own.
  const playlists = useMemo<Playlist[]>(() => {
    const lists = catalogPlaylists
      .map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => byId.has(id)) }))
      .filter((p) => p.trackIds.length > 0);
    if (!lists.some((p) => p.trackIds.includes(trackId)) && byId.has(trackId)) {
      lists.unshift({ id: "this-tree", name: "This tree", description: null, trackIds: [trackId] });
    }
    return lists;
  }, [catalogPlaylists, byId, trackId]);

  const start = useMemo(() => startingPoint(playlists, trackId), [playlists, trackId]);
  const [playlistId, setPlaylistId] = useState(start?.playlistId ?? "");
  const [index, setIndex] = useState(start?.index ?? 0);
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [time, setTime] = useState({ current: 0, duration: byId.get(trackId)?.duration ?? 0 });
  const [unavailable, setUnavailable] = useState<ReadonlySet<string>>(new Set());
  const [panel, setPanel] = useState<"tracks" | "settings" | null>(null);

  const engine = useRef<MusicEngine | null>(null);
  const root = useRef<HTMLElement | null>(null);
  /** The listener wants music playing (used to move past missing files). */
  const wantPlay = useRef(false);
  /** Where a run of skips over missing files began, to return to if nothing can play. */
  const skipFrom = useRef<{ list: Playlist; index: number } | null>(null);

  const playlist = playlists.find((p) => p.id === playlistId) ?? playlists[0];
  const currentId = playlist?.trackIds[index] ?? trackId;
  const current = byId.get(currentId)!;

  // Latest values for the engine's callbacks.
  const live = useRef({ playlist, index, unavailable });
  useLayoutEffect(() => {
    live.current = { playlist, index, unavailable };
  });

  const playAt = useCallback(
    (list: Playlist, i: number, gesture: boolean) => {
      const track = byId.get(list.trackIds[i]);
      if (!track || !engine.current) return;
      setPlaylistId(list.id);
      setIndex(i);
      setTime({ current: 0, duration: track.duration ?? 0 });
      wantPlay.current = true;
      void engine.current.play(track, { gesture });
    },
    [byId],
  );

  /** Moves along the playlist; null when it should stop. */
  const advance = useCallback(
    (direction: 1 | -1, manual: boolean, gesture: boolean) => {
      const { playlist: list, index: i, unavailable: missing } = live.current;
      if (!list || !engine.current) return;
      const loop = getPreferences().loop;
      const next = nextIndex(i, list.trackIds.length, loop, {
        direction,
        manual,
        skip: (j) => missing.has(list.trackIds[j]) || engine.current!.isUnavailable(list.trackIds[j]),
      });
      if (next === null) {
        wantPlay.current = false;
        const back = skipFrom.current;
        skipFrom.current = null;
        if (back) {
          // Nothing in the playlist can play: go back to the song we started from.
          const track = byId.get(back.list.trackIds[back.index]);
          setPlaylistId(back.list.id);
          setIndex(back.index);
          if (track) engine.current.cue(track);
          return;
        }
        setStatus(engine.current.isPlaying ? "paused" : "idle");
        void engine.current.pause(0);
        return;
      }
      if (next === i && !manual) return engine.current.restart();
      playAt(list, next, gesture);
    },
    [playAt, byId],
  );

  // ── engine lifecycle ──────────────────────────────────────────────────────
  useEffect(() => {
    const e = new MusicEngine({
      onStatus: (s) => {
        if (s === "playing") skipFrom.current = null;
        setStatus(s);
      },
      onEnded: () => advance(1, false, false),
      onTime: (c, d) => setTime({ current: c, duration: Number.isFinite(d) ? d : 0 }),
      onUnavailable: (id) => {
        setUnavailable((prev) => new Set(prev).add(id));
        // Playing and this file is missing: move on to the next one that works.
        if (wantPlay.current && e.currentTrackId === id) {
          const { playlist: list, index: at } = live.current;
          if (list) skipFrom.current ??= { list, index: at };
          live.current.unavailable = new Set(live.current.unavailable).add(id);
          queueMicrotask(() => advance(1, true, false));
        }
      },
    });
    engine.current = e;
    const p = getPreferences();
    e.setVolume(p.volume);
    e.setMuted(p.muted);
    e.setCrossfade(p.crossfade);
    const first = byId.get(trackId);
    if (first) {
      e.cue(first);
      if (autoplay && p.autoplay) {
        wantPlay.current = true;
        void e.play(first, { gesture: false });
      }
    }
    return () => {
      e.destroy();
      engine.current = null;
    };
    // The tree's song and autoplay are fixed for the page; the engine lives as long as it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Settings → engine
  useEffect(() => engine.current?.setVolume(prefs.volume), [prefs.volume]);
  useEffect(() => engine.current?.setMuted(prefs.muted), [prefs.muted]);
  useEffect(() => engine.current?.setCrossfade(prefs.crossfade), [prefs.crossfade]);

  // Autoplay blocked by the browser: start on the visitor's very first touch, press or key
  // anywhere on the page. Listening to the earliest events the browser accepts as a
  // gesture (not only "click") means a tap on a phone starts the music at once.
  useEffect(() => {
    if (status !== "blocked") return;
    let trying = false;
    const start = async (ev: Event) => {
      if (trying || !wantPlay.current) return;
      if (root.current?.contains(ev.target as Node)) return; // the player's own buttons handle themselves
      if (ev instanceof KeyboardEvent && (ev.key === "Escape" || ev.repeat)) return;
      // Only events browsers count as a gesture: a mouse press, the end of a touch, a key.
      if (ev instanceof PointerEvent && (ev.type === "pointerdown") !== (ev.pointerType === "mouse")) return;
      trying = true;
      await engine.current?.play(undefined, { gesture: true });
      trying = false; // still blocked (e.g. the touch was a scroll): the next touch tries again
    };
    const events = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;
    for (const name of events) document.addEventListener(name, start, { capture: true, passive: true });
    return () => {
      for (const name of events) document.removeEventListener(name, start, { capture: true });
    };
  }, [status]);

  // Phone lock screens and media keys (Media Session API).
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !current) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: "Everwish", album: treeTitle });
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ["play", () => toggle()],
      ["pause", () => toggle()],
      ["nexttrack", () => advance(1, true, true)],
      ["previoustrack", () => advance(-1, true, true)],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    }
  });

  useEffect(() => {
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      navigator.mediaSession.playbackState = status === "playing" ? "playing" : status === "paused" ? "paused" : "none";
    }
  }, [status]);

  // ── actions ───────────────────────────────────────────────────────────────
  const playing = status === "playing" || status === "loading";

  function toggle() {
    const e = engine.current;
    if (!e || !current) return;
    playSfx("tap");
    if (playing) {
      wantPlay.current = false;
      return void e.pause();
    }
    if (unavailable.has(current.id) || e.isUnavailable(current.id)) {
      wantPlay.current = true;
      return advance(1, true, true);
    }
    wantPlay.current = true;
    void e.play(e.currentTrackId === current.id ? undefined : current, { gesture: true });
  }

  function choose(list: Playlist, i: number) {
    playSfx("tap");
    playAt(list, i, true);
  }

  function choosePlaylist(id: string) {
    const list = playlists.find((p) => p.id === id);
    if (!list || list.id === playlist?.id) return;
    playSfx("toggle");
    const keep = list.trackIds.indexOf(currentId);
    if (keep >= 0) {
      setPlaylistId(list.id);
      setIndex(keep);
      return;
    }
    if (playing) return playAt(list, 0, true);
    setPlaylistId(list.id);
    setIndex(0);
    const track = byId.get(list.trackIds[0]);
    if (track) {
      engine.current?.cue(track);
      setTime({ current: 0, duration: track.duration ?? 0 });
    }
  }

  function setVolume(volume: number) {
    setPreferences({ volume, muted: volume === 0 ? true : false });
  }

  function toggleMute() {
    setPreferences({ muted: !prefs.muted, ...(prefs.muted && prefs.volume === 0 ? { volume: 0.5 } : {}) });
    playSfx("toggle");
  }

  function cycleLoop() {
    setPreferences({ loop: LOOP_NEXT[prefs.loop] });
    playSfx("toggle");
  }

  function togglePanel(which: "tracks" | "settings") {
    setPanel((p) => (p === which ? null : which));
    playSfx("open");
  }

  if (!current || !playlist) return null;

  const isMissing = unavailable.has(current.id);
  const allMissing = playlist.trackIds.every((id) => unavailable.has(id));
  const message =
    status === "unavailable" || isMissing
      ? allMissing && playlist.trackIds.length > 1
        ? "Music unavailable: these audio files haven't been uploaded yet."
        : "Music unavailable: the audio file hasn't been uploaded yet."
      : status === "blocked"
        ? "Your browser paused autoplay. Tap anywhere to start the music."
        : status === "loading"
          ? "Loading…"
          : playing
            ? `Now playing · ${playlist.name}`
            : "Tap play to listen";
  const VolumeIcon = prefs.muted || prefs.volume === 0 ? VolumeX : prefs.volume < 0.5 ? Volume1 : Volume2;
  const LoopIcon = prefs.loop === "one" ? Repeat1 : Repeat;
  const duration = time.duration || current.duration || 0;

  return (
    <section
      ref={root}
      aria-label="Music"
      data-testid="music-player"
      data-status={isMissing && status !== "playing" ? "unavailable" : status}
      data-track={current.id}
      data-playlist={playlist.id}
      className="rounded-2xl border border-line bg-night-900/90"
    >
      {/* ── Audio row (as on the sheet) ───────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-3">
        <RingButton
          label={playing ? `Pause ${current.title}` : `Play ${current.title}`}
          onClick={toggle}
          data-testid="music-toggle"
          className={cn(status === "blocked" && "animate-pulse")}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden className="translate-x-px" />}
        </RingButton>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-[16px] text-snow">
            <Music className="size-4 shrink-0 text-gold-300" aria-hidden />
            <span className="truncate" data-testid="music-title">{current.title}</span>
          </p>
          <p className="text-[13px] text-fog" aria-live="polite" data-testid="music-status">
            {message}
          </p>
        </div>
        <Waveform active={status === "playing"} />
        <RingButton size="sm" label={prefs.muted ? "Unmute" : "Mute"} aria-pressed={prefs.muted} onClick={toggleMute} data-testid="music-mute">
          <VolumeIcon aria-hidden />
        </RingButton>
      </div>

      {/* ── Progress ──────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-4 pb-2 text-[12px] text-fog tabular-nums">
        <span data-testid="music-time">{formatTime(time.current)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.floor(duration))}
          step={1}
          value={Math.min(Math.floor(time.current), Math.max(1, Math.floor(duration)))}
          onChange={(e) => engine.current?.seek(Number(e.target.value))}
          disabled={!duration || isMissing}
          aria-label="Seek"
          aria-valuetext={`${formatTime(time.current)} of ${formatTime(duration)}`}
          className="h-1 flex-1 accent-gold-400"
        />
        <span>{formatTime(duration)}</span>
      </div>

      {/* ── Controls ──────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        <RingButton size="sm" label="Previous track" onClick={() => (playSfx("tap"), advance(-1, true, true))} data-testid="music-prev">
          <SkipBack aria-hidden />
        </RingButton>
        <RingButton size="sm" label="Next track" onClick={() => (playSfx("tap"), advance(1, true, true))} data-testid="music-next">
          <SkipForward aria-hidden />
        </RingButton>
        <RingButton
          size="sm"
          label={LOOP_LABEL[prefs.loop]}
          onClick={cycleLoop}
          data-testid="music-loop"
          data-loop={prefs.loop}
          className={cn(prefs.loop === "off" && "border-line text-fog")}
        >
          <LoopIcon aria-hidden />
        </RingButton>
        <label className="ml-auto flex min-w-[120px] flex-1 items-center gap-2 sm:max-w-[180px]">
          <span className="sr-only">Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round((prefs.muted ? 0 : prefs.volume) * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            aria-valuetext={`${Math.round((prefs.muted ? 0 : prefs.volume) * 100)}%`}
            data-testid="music-volume"
            className="h-1 w-full accent-gold-400"
          />
        </label>
        <PanelButton open={panel === "tracks"} onClick={() => togglePanel("tracks")} label="Tracks and playlists" testId="music-tracks-toggle">
          <ListMusic aria-hidden />
        </PanelButton>
        <PanelButton open={panel === "settings"} onClick={() => togglePanel("settings")} label="Music settings" testId="music-settings-toggle">
          <Settings2 aria-hidden />
        </PanelButton>
      </div>

      {/* ── Tracks & playlists ────────────────────────────────────────── */}
      {panel === "tracks" ? (
        <div id="music-panel-tracks" className="space-y-3 border-t border-line px-4 py-3" data-testid="music-tracks">
          <div role="radiogroup" aria-label="Playlist" className="flex flex-wrap gap-2">
            {playlists.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === playlist.id}
                onClick={() => choosePlaylist(p.id)}
                data-testid={`music-playlist-${p.id}`}
                className={cn(
                  "rounded-full border px-3 py-1 text-[14px] transition",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
                  p.id === playlist.id ? "border-gold-400 bg-gold-400/15 text-gold-100" : "border-line text-mist hover:border-gold-400/60",
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
          {playlist.description ? <p className="text-[13px] text-fog">{playlist.description}</p> : null}
          <ol className="space-y-1" aria-label={`${playlist.name} tracks`}>
            {playlist.trackIds.map((id, i) => {
              const t = byId.get(id)!;
              const isCurrent = i === index;
              const missing = unavailable.has(id);
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => choose(playlist, i)}
                    aria-current={isCurrent ? "true" : undefined}
                    data-testid={`music-track-${id}`}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
                      isCurrent ? "bg-gold-400/10 text-gold-100" : "text-mist hover:bg-night-800/70",
                    )}
                  >
                    <span className="w-5 text-center text-[13px] text-fog tabular-nums">
                      {isCurrent && status === "playing" ? <Waveform active compact /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[15px]">{t.title}</span>
                    {missing ? <span className="text-[12px] text-fog">Not uploaded</span> : null}
                    {t.duration ? <span className="text-[12px] text-fog tabular-nums">{formatTime(t.duration)}</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {/* ── Listening settings ────────────────────────────────────────── */}
      {panel === "settings" ? (
        <div id="music-panel-settings" className="space-y-3 border-t border-line px-4 py-3" data-testid="music-settings">
          <Switch
            checked={prefs.autoplay}
            onChange={(v) => setPreferences({ autoplay: v })}
            label="Play music automatically"
            hint="When a tree with music opens (your browser may still ask for a tap first)."
            data-testid="pref-autoplay"
          />
          <Switch
            checked={prefs.crossfade}
            onChange={(v) => setPreferences({ crossfade: v })}
            label="Smooth transitions"
            hint="Fade between songs instead of cutting."
            data-testid="pref-crossfade"
          />
          <Switch
            checked={prefs.sfx}
            onChange={(v) => {
              setPreferences({ sfx: v });
              if (v) playSfx("success");
            }}
            label="Interaction sounds"
            hint="Soft chimes for buttons, opening wishes and sending a wish."
            data-testid="pref-sfx"
          />
          <p className="text-[12px] text-fog">Saved on this device{" "}and, when you&apos;re signed in, to your account.</p>
        </div>
      ) : null}
    </section>
  );
}

function PanelButton({ open, onClick, label, testId, children }: { open: boolean; onClick: () => void; label: string; testId: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={label}
      title={label}
      data-testid={testId}
      className={cn(
        "inline-flex h-9 items-center gap-1 rounded-full border-[1.5px] px-2.5 transition [&_svg]:size-4",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
        open ? "border-gold-400 bg-gold-400/15 text-gold-100" : "border-line text-gold-300 hover:border-gold-400/60",
      )}
    >
      {children}
      <ChevronDown aria-hidden className={cn("transition", open && "rotate-180")} />
    </button>
  );
}

const BARS = [5, 9, 14, 8, 12, 18, 11, 7, 15, 10, 6, 13, 9, 16, 8, 5];

/** The gold waveform from the sheet's audio rows; it moves while music plays. */
function Waveform({ active, compact = false }: { active: boolean; compact?: boolean }) {
  const bars = compact ? BARS.slice(0, 4) : BARS;
  return (
    <span aria-hidden className={cn("items-center gap-[2px]", compact ? "inline-flex h-3" : "hidden h-6 sm:flex")}>
      {bars.map((h, i) => (
        <span
          key={i}
          className={cn("w-[2px] origin-center rounded-full bg-gold-400/80", active && "animate-wave")}
          style={{ height: compact ? Math.max(4, h * 0.6) : h, animationDelay: `${(i % 5) * 120}ms` }}
        />
      ))}
    </span>
  );
}
