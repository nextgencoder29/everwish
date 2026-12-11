import Image from "next/image";
import { cn } from "@/lib/cn";
import type { TreeDesign } from "../../engine/types";

/** The tree artwork for a design, filling its stage. */
export function TreeIllustration({ design, glowing, className }: { design: TreeDesign; glowing?: boolean; className?: string }) {
  return (
    <Image
      src={design.image}
      alt={`${design.name} tree`}
      fill
      sizes="(min-width: 1024px) 360px, 75vw"
      draggable={false}
      className={cn(
        "pointer-events-none object-contain select-none",
        glowing && "drop-shadow-[0_0_22px_rgb(248_183_78/0.45)]",
        className,
      )}
      priority
    />
  );
}
