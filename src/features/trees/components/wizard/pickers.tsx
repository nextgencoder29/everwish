"use client";

import Image from "next/image";
import { Check, Music2, Pause, Play, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { RingButton } from "@/components/ui/button";
import type { CatalogItem, MusicTrack } from "../../catalog";

const tileBase =
  "group relative flex cursor-pointer flex-col items-center rounded-xl border bg-night-850 transition " +
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold-300 " +
  "has-[:checked]:border-gold-400 has-[:checked]:shadow-gold-glow has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40";

function CheckBadge() {
  return (
    <span className="absolute top-1.5 right-1.5 hidden size-5 items-center justify-center rounded-full bg-gold-400 text-ink-on-gold group-has-[:checked]:flex">
      <Check className="size-3.5" strokeWidth={3} aria-hidden />
    </span>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

/** Tree tile: illustration with its name underneath (as laid out on the sheet). */
export function TreeTile({ item, ...input }: { item: CatalogItem } & InputProps) {
  return (
    <label className={cn(tileBase, "border-white/8 px-2 pt-3 pb-2")}>
      <input type="radio" className="sr-only" value={item.id} aria-label={item.name} {...input} />
      <CheckBadge />
      <span className="relative block aspect-[1/1.05] w-full">
        <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 120px, 30vw" className="object-contain" />
      </span>
      <span className="mt-1.5 text-center text-[14px] leading-tight text-mist group-has-[:checked]:text-snow">{item.name}</span>
    </label>
  );
}

/** Ornament tile: square dark tile with the ornament centred (multi-select, or single with type="radio"). */
export function OrnamentTile({ item, type = "checkbox", ...input }: { item: CatalogItem; type?: "checkbox" | "radio" } & InputProps) {
  return (
    <label className={cn(tileBase, "aspect-square justify-center border-white/8 p-2")} title={item.name}>
      <input type={type} className="sr-only" value={item.id} aria-label={item.name} {...input} />
      <CheckBadge />
      <span className="relative block size-[78%]">
        <Image src={item.image} alt="" fill sizes="80px" className="object-contain" />
      </span>
    </label>
  );
}

/** Background thumbnail: 16:9 photo with its name underneath. */
export function BackgroundTile({ item, ...input }: { item: CatalogItem } & InputProps) {
  return (
    <label className={cn(tileBase, "border-white/8 p-1.5")}>
      <input type="radio" className="sr-only" value={item.id} aria-label={item.name} {...input} />
      <CheckBadge />
      <span className="relative block aspect-video w-full overflow-hidden rounded-lg">
        <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 180px, 45vw" className="object-cover" />
      </span>
      <span className="mt-1.5 mb-0.5 text-[14px] text-mist group-has-[:checked]:text-snow">{item.name}</span>
    </label>
  );
}

/**
 * Music row, styled like the sheet's "Music / Audio Files" list: gold play ring,
 * track name, selection. Preview uses the HTML5 Audio API.
 */
export function MusicList({
  tracks,
  value,
  onChange,
  name,
}: {
  tracks: MusicTrack[];
  value: string | null;
  onChange: (id: string | null) => void;
  name: string;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set());

  useEffect(() => () => audio.current?.pause(), []);

  function toggle(track: MusicTrack) {
    if (playing === track.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const el = new Audio();
    const src = track.ogg && el.canPlayType("audio/ogg") ? track.ogg : track.mp3;
    el.src = src;
    el.volume = 0.6;
    el.onended = () => setPlaying(null);
    el.onerror = () => {
      setPlaying(null);
      setUnavailable((s) => new Set(s).add(track.id));
    };
    audio.current = el;
    setPlaying(track.id);
    el.play().catch(() => setPlaying(null));
  }

  const rows: Array<{ id: string | null; title: string; track?: MusicTrack }> = [
    ...tracks.map((t) => ({ id: t.id, title: t.title, track: t })),
    { id: null, title: "No music" },
  ];

  return (
    <div role="radiogroup" aria-label="Background music" className="divide-y divide-white/6 rounded-xl border border-white/8 bg-night-850">
      {rows.map((row) => {
        const selected = value === row.id;
        const isPlaying = row.id !== null && playing === row.id;
        const missing = row.id !== null && unavailable.has(row.id);
        return (
          <div key={row.id ?? "none"} className="flex items-center gap-3 px-3 py-2.5">
            {row.track ? (
              <RingButton size="sm" label={isPlaying ? `Pause ${row.title}` : `Play ${row.title}`} onClick={() => toggle(row.track!)}>
                {isPlaying ? <Pause aria-hidden /> : <Play aria-hidden className="translate-x-px" />}
              </RingButton>
            ) : (
              <span className="inline-flex size-9 items-center justify-center rounded-full border-[1.5px] border-white/15 text-fog [&_svg]:size-4">
                <VolumeX aria-hidden />
              </span>
            )}
            <label className="flex flex-1 cursor-pointer items-center justify-between gap-3">
              <span>
                <span className={cn("block text-[16px]", selected ? "text-snow" : "text-mist")}>{row.title}</span>
                {missing ? <span className="block text-xs text-fog">Preview unavailable: audio file not uploaded yet</span> : null}
              </span>
              <input
                type="radio"
                name={name}
                checked={selected}
                onChange={() => onChange(row.id)}
                aria-label={row.title}
                className="size-4 accent-[#fed072]"
              />
            </label>
            {isPlaying ? <Music2 className="size-4 animate-pulse text-gold-300" aria-hidden /> : null}
          </div>
        );
      })}
    </div>
  );
}
