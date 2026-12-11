import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The wish card, as on the asset sheet: cream ruled paper with the chosen card
 * design's corner art, "Dear {owner}," and a "From," footer. Used by the
 * wish dialog, the composer's live preview and the owner's wish view.
 */
export function WishPaper({
  ownerName,
  designImage,
  children,
  footer,
  titleId,
  compact = false,
  className,
}: {
  ownerName: string;
  designImage?: string | null;
  children: ReactNode;
  footer?: ReactNode;
  titleId?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl bg-paper text-[#2b2b2b] shadow-[0_20px_60px_rgb(0_0_0/0.5)]",
        compact ? "min-h-[260px] px-5 pt-5 pb-4" : "min-h-[420px] px-6 pt-6 pb-5",
        className,
      )}
      style={{ backgroundImage: "repeating-linear-gradient(transparent 0 33px, rgb(0 0 0 / 0.07) 33px 34px)", backgroundPositionY: compact ? "54px" : "64px" }}
    >
      {designImage ? (
        <Image src={designImage} alt="" width={96} height={96} className="pointer-events-none absolute top-0 right-0 h-16 w-auto object-contain" />
      ) : null}
      <h2 id={titleId} className="mb-3 pr-16 text-[19px]">
        Dear {ownerName},
      </h2>
      {children}
      {footer ? <footer className="mt-auto flex items-end justify-between gap-3 pt-6 text-[16px]">{footer}</footer> : null}
    </article>
  );
}
