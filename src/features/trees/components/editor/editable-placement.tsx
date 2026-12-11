"use client";

import { useRef, type Dispatch, type RefObject } from "react";
import { cn } from "@/lib/cn";
import type { EditorAction, EditorPlacement } from "../../engine/editor-state";
import type { DecorationAsset } from "../../engine/types";
import { DecorationArt, placementStyle } from "../tree/ornament";

/**
 * A placed decoration in the editor: drag with mouse/touch/pen, or focus it and
 * use the keyboard (arrows move, Shift = bigger steps, Delete removes,
 * [ and ] change the stacking order, + and − resize, Esc deselects).
 */
export function EditablePlacement({
  placement,
  asset,
  selected,
  stageRef,
  dispatch,
  onDragChange,
}: {
  placement: EditorPlacement;
  asset: DecorationAsset;
  selected: boolean;
  stageRef: RefObject<HTMLDivElement | null>;
  dispatch: Dispatch<EditorAction>;
  onDragChange: (dragging: boolean) => void;
}) {
  const drag = useRef<{ dx: number; dy: number; moved: boolean; id: number } | null>(null);
  const uid = placement.uid;

  const toPercent = (clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return [((clientX - rect.left) / rect.width) * 100, ((clientY - rect.top) / rect.height) * 100] as const;
  };

  return (
    <button
      type="button"
      data-testid="editable-ornament"
      data-decoration={asset.id}
      data-layer={placement.layer}
      data-uid={uid}
      aria-label={`${asset.name}${placement.layer === "back" ? ", behind the tree" : ""}`}
      aria-pressed={selected}
      className={cn(
        "absolute aspect-square cursor-grab touch-none rounded-full outline-none active:cursor-grabbing",
        "drop-shadow-[0_3px_4px_rgb(0_0_0/0.5)] focus-visible:ring-2 focus-visible:ring-gold-300",
        selected && "ring-2 ring-gold-300 ring-offset-2 ring-offset-transparent",
      )}
      style={placementStyle(placement)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const [px, py] = toPercent(e.clientX, e.clientY);
        drag.current = { dx: px - placement.x, dy: py - placement.y, moved: false, id: e.pointerId };
        dispatch({ type: "select", uid });
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const [px, py] = toPercent(e.clientX, e.clientY);
        if (!d.moved) {
          if (Math.hypot(px - d.dx - placement.x, py - d.dy - placement.y) < 0.8) return; // ignore jitter on click
          d.moved = true;
          dispatch({ type: "checkpoint" }); // whole drag = one undo step
          onDragChange(true);
        }
        dispatch({ type: "move", uid, x: px - d.dx, y: py - d.dy, transient: true });
      }}
      onPointerUp={(e) => {
        if (drag.current?.moved) onDragChange(false);
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        if (drag.current?.moved) onDragChange(false);
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 5 : 1;
        const keys: Record<string, EditorAction | undefined> = {
          ArrowLeft: { type: "nudge", uid, dx: -step, dy: 0 },
          ArrowRight: { type: "nudge", uid, dx: step, dy: 0 },
          ArrowUp: { type: "nudge", uid, dx: 0, dy: -step },
          ArrowDown: { type: "nudge", uid, dx: 0, dy: step },
          Delete: { type: "remove", uid },
          Backspace: { type: "remove", uid },
          "]": { type: "order", uid, to: "forward" },
          "[": { type: "order", uid, to: "backward" },
          "+": { type: "scale", uid, scale: placement.scale + 0.1 },
          "=": { type: "scale", uid, scale: placement.scale + 0.1 },
          "-": { type: "scale", uid, scale: placement.scale - 0.1 },
          Escape: { type: "select", uid: null },
        };
        const action = keys[e.key];
        if (!action || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        if (action.type !== "select" && action.type !== "remove") dispatch({ type: "select", uid });
        dispatch(action);
      }}
    >
      <DecorationArt decoration={asset} />
    </button>
  );
}
