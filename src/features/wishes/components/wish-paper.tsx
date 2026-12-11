import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Where the writing goes on each letter design, as a share of the card
 * (top, right, bottom, left, in %), so text never runs over the artwork.
 * Keyed by image path: the layout belongs to the artwork itself.
 */
type Layout = { ratio: number; inset: [number, number, number, number]; ruled: boolean };

const LAYOUTS: Record<string, Layout> = {
  "/assets/wish-cards/ribbon-bow.jpg": { ratio: 675 / 1015, inset: [20, 19, 28, 19], ruled: false },
  "/assets/wish-cards/north-pole.jpg": { ratio: 736 / 1039, inset: [26.5, 10, 29, 10], ruled: false },
  "/assets/wish-cards/candy-stripe.jpg": { ratio: 736 / 981, inset: [17.5, 19.5, 16, 19.5], ruled: true },
};
const PLAIN: Layout = { ratio: 3 / 4, inset: [8, 8, 7, 8], ruled: true };

export const wishCardLayout = (image?: string | null): Layout => (image && LAYOUTS[image]) || PLAIN;

/** Long wishes get a slightly smaller hand so more of the letter fits on the page. */
function textScale(length: number) {
  if (length <= 120) return 1;
  if (length <= 280) return 0.9;
  if (length <= 500) return 0.8;
  return 0.72;
}

/**
 * The wish card: the chosen letter design with "Dear {owner},", the message
 * and a "From," footer written inside its frame. Used by the wish dialog, the
 * composer's live preview and the owner's wish view. Text scales with the
 * card's width; a wish too long for the page scrolls inside it.
 */
export function WishPaper({
  ownerName,
  designImage,
  children,
  footer,
  titleId,
  messageLength = 0,
  compact = false,
  className,
}: {
  ownerName: string;
  designImage?: string | null;
  children: ReactNode;
  footer?: ReactNode;
  titleId?: string;
  messageLength?: number;
  compact?: boolean;
  className?: string;
}) {
  const layout = wishCardLayout(designImage);
  const [top, right, bottom, left] = layout.inset;
  const scale = textScale(messageLength);

  return (
    <article
      data-testid="wish-paper"
      className={cn(
        "@container relative w-full overflow-hidden rounded-2xl bg-paper text-[#33241c] shadow-[0_20px_60px_rgb(0_0_0/0.35)]",
        compact && "mx-auto max-w-[340px]",
        className,
      )}
      style={{ aspectRatio: layout.ratio }}
    >
      {designImage ? (
        <Image src={designImage} alt="" fill sizes="(min-width: 640px) 440px, 92vw" className="pointer-events-none object-cover" />
      ) : null}
      <div
        className="absolute flex flex-col"
        style={{ top: `${top}%`, right: `${right}%`, bottom: `${bottom}%`, left: `${left}%`, fontSize: `clamp(12px, ${(4.4 * scale).toFixed(2)}cqw, 19px)` } as CSSProperties}
      >
        <h2 id={titleId} className="mb-[0.4em] shrink-0 text-[1.15em] font-medium">
          Dear {ownerName},
        </h2>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 leading-[1.8em] [scrollbar-width:thin]"
          style={
            layout.ruled
              ? {
                  backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 calc(1.8em - 1px), rgb(120 84 60 / 0.22) calc(1.8em - 1px) 1.8em)",
                  backgroundAttachment: "local",
                }
              : undefined
          }
        >
          {children}
        </div>
        {footer ? <footer className="flex shrink-0 items-end justify-between gap-3 pt-[0.5em] text-[0.95em]">{footer}</footer> : null}
      </div>
    </article>
  );
}
