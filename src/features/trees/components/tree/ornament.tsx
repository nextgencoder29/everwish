import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BASE_DECORATION_SIZE } from "../../engine/config";
import type { DecorationAsset, Placement } from "../../engine/types";

/** Position, size and rotation of a placement, as inline style (shared by view and editor). */
export function placementStyle(p: Placement): CSSProperties {
  return {
    left: `${p.x}%`,
    top: `${p.y}%`,
    width: `${BASE_DECORATION_SIZE * p.scale}%`,
    zIndex: p.z + 1,
    transform: `translate(-50%, -50%) rotate(${p.rotation}deg)`,
  };
}

/** The decoration artwork itself (no positioning). */
export function DecorationArt({ decoration, sizes = "96px" }: { decoration: DecorationAsset; sizes?: string }) {
  return <Image src={decoration.image} alt="" fill sizes={sizes} className="pointer-events-none object-contain select-none" draggable={false} />;
}

/** One decoration placed on a tree (read-only). */
export function Ornament({
  decoration,
  placement,
  className,
  children,
}: {
  decoration: DecorationAsset;
  placement: Placement;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={decoration.name}
      data-testid="scene-ornament"
      data-decoration={decoration.id}
      data-layer={placement.layer}
      className={cn("absolute aspect-square drop-shadow-[0_3px_4px_rgb(0_0_0/0.5)]", className)}
      style={placementStyle(placement)}
    >
      <DecorationArt decoration={decoration} />
      {children}
    </div>
  );
}
