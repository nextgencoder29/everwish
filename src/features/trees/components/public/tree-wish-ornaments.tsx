"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useWishOpener } from "@/features/wishes/components/wish-opener";
import { cn } from "@/lib/cn";

/** One received wish as it hangs on the tree: where, which ornament, and what this visitor may do. */
export type HangingWish = {
  id: string;
  x: number;
  y: number;
  image: string | null;
  name: string;
  from: string;
  readable: boolean;
  isUnlocked: boolean;
  isMine: boolean;
  unlockAt: string;
};

/** Width of a wish ornament, in % of the tree stage (smaller than the owner's decorations). */
const SIZE = 8.5;

/**
 * Every received wish hangs on the tree as an ornament on a golden thread, from
 * the moment it is written. Before Christmas they are sealed (a click shows when
 * they open); from 25 December, ornaments this visitor may read and hasn't
 * opened yet glow, and a click plays the opening animation.
 */
export function TreeWishOrnaments({ wishes, forOwner = false }: { wishes: HangingWish[]; forOwner?: boolean }) {
  const { open, seen } = useWishOpener();
  return (
    <ul className="absolute inset-0" aria-label="Wishes on the tree" data-testid="tree-wishes">
      {wishes.map((w, i) => {
        const ready = forOwner && w.readable && w.isUnlocked && !w.isMine && !seen.has(w.id);
        return (
          <motion.li
            key={w.id}
            className="absolute"
            style={{ left: `${w.x}%`, top: `${w.y}%`, width: `${SIZE}%`, translate: "-50% -100%" }}
            initial={{ opacity: 0, y: -18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 160, damping: 14, delay: 0.25 + Math.min(i, 40) * 0.025 }}
          >
            <button
              type="button"
              data-testid="tree-wish"
              data-wish-id={w.id}
              data-readable={w.readable}
              data-unlocked={w.isUnlocked}
              data-ready={ready}
              onClick={() => open({ id: w.id, image: w.image, from: w.from, readable: w.readable, unlockAt: w.unlockAt })}
              aria-label={`${ready ? "Open the wish" : "Wish"} from ${w.from}${w.readable ? "" : " (sealed)"}`}
              title={w.readable ? `Wish from ${w.from}` : "Sealed until Christmas Day"}
              className="group block w-full rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300"
            >
              {/* thread + ornament sway together from the top; still while pointed at or focused */}
              <span
                aria-hidden
                className="flex w-full origin-top animate-[ornament-sway_4.5s_ease-in-out_infinite] flex-col items-center group-hover:[animation-play-state:paused] group-focus-visible:[animation-play-state:paused]"
                style={{ animationDelay: `${-(i % 9) * 0.5}s` }}
              >
                <span className="block h-[1.1em] w-px bg-gold-300/80 text-[clamp(6px,1.8vw,10px)]" />
                <span
                  className={cn(
                    "relative block aspect-square w-full rounded-full transition-transform duration-150 group-hover:scale-125",
                    ready ? "animate-[ornament-ready_1.8s_ease-in-out_infinite]" : "drop-shadow-[0_2px_3px_rgb(0_0_0/0.55)]",
                  )}
                >
                  {w.image ? (
                    <Image src={w.image} alt="" fill sizes="40px" className="pointer-events-none object-contain select-none" draggable={false} />
                  ) : (
                    <span className="block size-full rounded-full bg-gold-400" />
                  )}
                </span>
              </span>
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}
