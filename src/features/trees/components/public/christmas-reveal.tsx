"use client";

import { motion } from "motion/react";
import { Gift, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWishOpener } from "@/features/wishes/components/wish-opener";
import type { HangingWish } from "./tree-wish-ornaments";

const STARS = Array.from({ length: 9 }, (_, i) => ({ left: 6 + ((i * 37) % 88), top: 10 + ((i * 53) % 70), delay: (i % 5) * 0.35, size: 8 + (i % 3) * 3 }));

/**
 * The tree owner's Christmas moment: once their wishes have opened, a banner
 * counts the ones still waiting to be read and opens them one by one with the
 * ornament animation. "Merry Christmas!" on the day itself; afterwards it just
 * keeps pointing at wishes not read yet. Shown only when there is something to open.
 */
export function ChristmasReveal({ wishes, isRevealDay }: { wishes: HangingWish[]; isRevealDay: boolean }) {
  const { open, seen } = useWishOpener();
  const ready = wishes.filter((w) => w.readable && w.isUnlocked && !w.isMine && !seen.has(w.id));
  if (ready.length === 0) return null;

  const next = ready[0];
  const many = ready.length === 1 ? "1 wish is" : `${ready.length} wishes are`;
  return (
    <motion.section
      data-testid="christmas-reveal"
      data-ready={ready.length}
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-2xl border border-gold-muted/70 bg-night-900/90 px-5 py-4 text-center shadow-gold-glow"
      aria-live="polite"
    >
      {STARS.map((s, i) => (
        <span
          key={i}
          aria-hidden
          className="pointer-events-none absolute animate-twinkle text-gold-300/70"
          style={{ left: `${s.left}%`, top: `${s.top}%`, fontSize: s.size, animationDelay: `${s.delay}s` }}
        >
          ✦
        </span>
      ))}
      <p className="relative flex items-center justify-center gap-2 text-[20px] font-semibold text-snow">
        <Sparkles className="size-5 text-gold-300" aria-hidden /> {isRevealDay ? "Merry Christmas!" : "Wishes to open"}
      </p>
      <p className="relative mt-1 text-[15px] text-mist" data-testid="christmas-ready-count">
        {many} ready to open. Tap a glowing ornament, or start here.
      </p>
      <Button
        className="relative mt-3 h-10 px-5 text-[15px]"
        icon={<Gift className="size-4" />}
        data-testid="open-next-wish"
        onClick={() => open({ id: next.id, image: next.image, from: next.from, readable: true, unlockAt: next.unlockAt })}
      >
        {seen.size === 0 ? "Open your first wish" : "Open the next wish"}
      </Button>
    </motion.section>
  );
}
