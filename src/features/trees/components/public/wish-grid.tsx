"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { Lock, Pin } from "lucide-react";
import { useWishOpener } from "@/features/wishes/components/wish-opener";
import { cn } from "@/lib/cn";
import type { WishTileData } from "../../public-wishes";

/**
 * One page of received wishes as tiles. Opening one goes through the page's
 * shared wish dialog (the same ornament-opening animation as on the tree).
 */
/** `forOwner`: the tree's owner is looking, so opened-but-unread wishes keep their surprise. */
export function WishGrid({ wishes, forOwner = false }: { wishes: WishTileData[]; forOwner?: boolean }) {
  const { open, seen } = useWishOpener();
  return (
    <ul
      className="grid grid-cols-3 gap-2.5 sm:grid-cols-4"
      data-testid="wish-grid"
    >
      {wishes.map((w, i) => {
        // Opened on Christmas but not read yet: keep the surprise (name included) until it is opened.
        const ready =
          forOwner && w.readable && w.isUnlocked && !w.isMine && !seen.has(w.id);
        return (
          <motion.li
            key={w.id}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              duration: 0.35,
              delay: i * 0.035,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <button
              type="button"
              id={`wish-${w.id}`}
              data-testid="wish-tile"
              data-pinned={w.isPinned}
              data-readable={w.readable}
              data-unlocked={w.isUnlocked}
              data-ready={ready}
              onClick={() =>
                open({
                  id: w.id,
                  image: w.ornament?.image ?? null,
                  from: w.from,
                  readable: w.readable,
                  unlockAt: w.unlockAt,
                })
              }
              aria-label={
                ready
                  ? "Open a wish ready for you"
                  : `Wish from ${w.from}${w.readable ? "" : " (sealed)"}`
              }
              className={cn(
                "group relative flex aspect-square w-full scroll-mt-24 flex-col items-center justify-center gap-1 rounded-xl border border-white/8 bg-night-850 p-2 transition-[border-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-gold-muted focus-visible:outline-2 focus-visible:outline-gold-300 target:animate-[wish-arrive_1.6s_ease-out] target:border-gold-400 target:shadow-gold-glow",
                ready && "border-gold-muted shadow-gold-glow",
              )}
            >
              {w.ornament ? (
                <Image
                  src={w.ornament.image}
                  alt=""
                  width={64}
                  height={64}
                  className="size-[52%] object-contain drop-shadow-[0_0_10px_rgb(254_208_114/0.25)] transition-transform duration-200 group-hover:scale-110"
                />
              ) : (
                <span className="size-[52%] rounded-full bg-gold-muted/30" />
              )}
              <span
                className={cn(
                  "w-full truncate text-center text-[13px]",
                  ready ? "text-gold-300" : "text-mist",
                )}
              >
                {ready ? "Ready to open" : w.from}
              </span>
              {!w.readable ? (
                <Lock
                  className="absolute top-2 right-2 size-3.5 text-fog"
                  aria-hidden
                />
              ) : null}
              {w.isPinned ? (
                <Pin
                  className="absolute bottom-2 left-2 size-3.5 fill-gold-400 text-gold-400"
                  aria-label="Pinned"
                />
              ) : null}
              {w.isMine ? (
                <span className="absolute top-1.5 left-1.5 rounded-full bg-gold-400/15 px-1.5 text-[11px] text-gold-300">
                  yours
                </span>
              ) : null}
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}
