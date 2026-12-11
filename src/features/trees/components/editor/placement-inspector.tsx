"use client";

import Image from "next/image";
import { useRef, type Dispatch } from "react";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, Copy, Trash2, X } from "lucide-react";
import { Button, RingButton } from "@/components/ui/button";
import { LIMITS } from "../../engine/config";
import type { EditorAction, EditorPlacement } from "../../engine/editor-state";
import type { DecorationAsset } from "../../engine/types";

/** Controls for the selected decoration: size, rotation, layer, stacking order. */
export function PlacementInspector({
  placement,
  asset,
  layerCount,
  dispatch,
}: {
  placement: EditorPlacement;
  asset: DecorationAsset;
  /** number of decorations in this placement's layer */
  layerCount: number;
  dispatch: Dispatch<EditorAction>;
}) {
  const uid = placement.uid;
  // A pointer drag on a slider is one undo step (checkpoint once, then transient
  // updates). Any other change (keys, assistive tech) is its own undo step.
  const sliding = useRef(false);
  const startSlide = () => {
    sliding.current = true;
    dispatch({ type: "checkpoint" });
    window.addEventListener("pointerup", () => (sliding.current = false), { once: true });
  };
  const isTopper = asset.kind === "topper";

  return (
    <section
      aria-label={`Selected decoration: ${asset.name}`}
      data-testid="placement-inspector"
      className="rounded-2xl border border-gold-muted/40 bg-night-850 p-4"
    >
      <div className="flex items-center gap-3">
        <span className="relative size-10 shrink-0 rounded-lg bg-night-900">
          <Image src={asset.image} alt="" fill sizes="40px" className="object-contain p-1" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] text-snow" data-testid="inspector-name">{asset.name}</p>
          <p className="text-sm text-fog">
            {placement.layer === "front" ? "In front of the tree" : "Behind the tree"} · {placement.z + 1} of {layerCount}
          </p>
        </div>
        <RingButton size="sm" label="Deselect" onClick={() => dispatch({ type: "select", uid: null })}>
          <X aria-hidden />
        </RingButton>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="flex justify-between text-sm text-mist">
            Size <span className="text-snow" data-testid="inspector-size">{Math.round(placement.scale * 100)}%</span>
          </span>
          <input
            type="range"
            aria-label="Size"
            min={LIMITS.scale.min * 100}
            max={LIMITS.scale.max * 100}
            step={5}
            value={Math.round(placement.scale * 100)}
            onPointerDown={startSlide}
            onChange={(e) => dispatch({ type: "scale", uid, scale: Number(e.target.value) / 100, transient: sliding.current })}
            className="w-full accent-gold-400"
          />
        </label>
        <label className="space-y-1.5">
          <span className="flex justify-between text-sm text-mist">
            Rotation <span className="text-snow" data-testid="inspector-rotation">{placement.rotation}°</span>
          </span>
          <input
            type="range"
            aria-label="Rotation"
            min={LIMITS.rotation.min}
            max={LIMITS.rotation.max}
            step={1}
            value={placement.rotation}
            onPointerDown={startSlide}
            onChange={(e) => dispatch({ type: "rotate", uid, rotation: Number(e.target.value), transient: sliding.current })}
            className="w-full accent-gold-400"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Layer" className="flex gap-2">
          <Button
            variant="outline"
            className="h-9 px-4 text-[15px]"
            aria-pressed={placement.layer === "front"}
            onClick={() => dispatch({ type: "layer", uid, layer: "front" })}
          >
            In front
          </Button>
          <Button
            variant="outline"
            className="h-9 px-4 text-[15px]"
            aria-pressed={placement.layer === "back"}
            disabled={isTopper}
            onClick={() => dispatch({ type: "layer", uid, layer: "back" })}
          >
            Behind tree
          </Button>
        </div>
        <span className="mx-1 hidden h-6 w-px bg-night-800/70 sm:block" />
        <RingButton size="sm" label="Bring to front" onClick={() => dispatch({ type: "order", uid, to: "front" })}>
          <ArrowUpToLine aria-hidden />
        </RingButton>
        <RingButton size="sm" label="Bring forward" onClick={() => dispatch({ type: "order", uid, to: "forward" })}>
          <ChevronUp aria-hidden />
        </RingButton>
        <RingButton size="sm" label="Send backward" onClick={() => dispatch({ type: "order", uid, to: "backward" })}>
          <ChevronDown aria-hidden />
        </RingButton>
        <RingButton size="sm" label="Send to back" onClick={() => dispatch({ type: "order", uid, to: "back" })}>
          <ArrowDownToLine aria-hidden />
        </RingButton>
        <span className="flex-1" />
        {!isTopper ? (
          <RingButton size="sm" label="Duplicate" onClick={() => dispatch({ type: "duplicate", uid })}>
            <Copy aria-hidden />
          </RingButton>
        ) : null}
        <RingButton size="sm" label="Remove" onClick={() => dispatch({ type: "remove", uid })}>
          <Trash2 aria-hidden />
        </RingButton>
      </div>
    </section>
  );
}
