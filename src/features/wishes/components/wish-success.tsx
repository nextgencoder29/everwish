"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "motion/react";
import { PenLine, Sparkle, TreePine } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import type { CatalogItem } from "@/features/trees/catalog";
import { REVEAL_LABEL, formatRevealDate } from "../reveal";
import { WishCounter } from "@/features/trees/components/public/wish-counter";
import type { SubmitWishResult } from "../rules";

const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const distance = 92 + (i % 3) * 22;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, size: 10 + (i % 3) * 4, delay: 0.75 + (i % 4) * 0.05 };
});

/**
 * "Your wish is on the tree": the chosen ornament drops in on its golden thread,
 * swings to rest and bursts into sparkles, then the tree's updated counter.
 * Honours reduced motion through the MotionConfig around it.
 */
export function WishSuccess({
  result,
  ownerName,
  treeHref,
  ornament,
  anonymous,
  opensAt,
  onWriteAnother,
}: {
  result: Extract<SubmitWishResult, { ok: true }>;
  ownerName: string;
  treeHref: string;
  ornament: CatalogItem | null;
  anonymous: boolean;
  /** The 25 December the wish opens on; null when written on Christmas Day (open at once). */
  opensAt: string | null;
  onWriteAnother: () => void;
}) {
  const seeIt = `${treeHref}${result.page > 1 ? `?page=${result.page}` : ""}#wish-${result.wishId}`;
  return (
    <section
      data-testid="wish-success"
      aria-live="polite"
      className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border border-line bg-night-900/90 px-6 pt-4 pb-8 text-center"
    >
      <div className="relative flex h-64 w-full items-start justify-center overflow-hidden" aria-hidden>
        {/* glow */}
        <motion.span
          className="absolute top-[118px] size-40 rounded-full bg-gold-400/25 blur-2xl"
          initial={{ scale: 0.2, opacity: 0 }}
          animate={{ scale: [0.2, 1.3, 1], opacity: [0, 0.9, 0.55] }}
          transition={{ duration: 1.4, delay: 0.6 }}
        />
        {/* thread */}
        <motion.span
          className="absolute top-0 w-px bg-gradient-to-b from-gold-300/0 to-gold-300"
          initial={{ height: 0 }}
          animate={{ height: 112 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
        {/* ornament: drops, swings, settles */}
        <motion.div
          className="absolute top-[104px] origin-top"
          initial={{ y: -180, opacity: 0, rotate: -24 }}
          animate={{ y: 0, opacity: 1, rotate: [-24, 16, -10, 6, -3, 0] }}
          transition={{ y: { type: "spring", stiffness: 140, damping: 12 }, opacity: { duration: 0.3 }, rotate: { duration: 2, ease: "easeOut" } }}
        >
          {ornament ? (
            <Image src={ornament.image} alt="" width={112} height={112} className="size-28 object-contain drop-shadow-[0_0_24px_rgb(254_208_114/0.55)]" priority />
          ) : (
            <span className="block size-24 rounded-full bg-gold-400" />
          )}
        </motion.div>
        {/* sparkles */}
        {SPARKS.map((s, i) => (
          <motion.span
            key={i}
            className="absolute top-[150px] text-gold-300"
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
            animate={{ x: s.x, y: s.y, opacity: [0, 1, 0], scale: [0.3, 1, 0.6] }}
            transition={{ duration: 1.1, delay: s.delay, ease: "easeOut" }}
          >
            <Sparkle style={{ width: s.size, height: s.size }} className="fill-gold-300" />
          </motion.span>
        ))}
      </div>

      <motion.div
        className="flex flex-col items-center gap-3"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9, duration: 0.45 }}
      >
        <h2 className="text-[26px] leading-tight font-semibold text-snow">Your wish is on {ownerName}&apos;s tree!</h2>
        <p className="text-[16px] text-mist" data-testid="wish-success-detail">
          {result.replayed ? "It was already sent: here it is. " : ""}
          Wish #{result.wishNumber}
          {anonymous ? ", sent anonymously" : ""}.{" "}
          {opensAt ? (
            <>It hangs on the tree sealed until {REVEAL_LABEL}, {formatRevealDate(opensAt)}, along with who sent it.</>
          ) : (
            <>It&apos;s Christmas Day, so {ownerName} can open it right away.</>
          )}
        </p>
        <WishCounter count={result.wishCount} />
        <div className="mt-3 flex flex-wrap justify-center gap-3">
          <Link href={seeIt} className={buttonClass("gold")} data-testid="see-wish">
            <TreePine className="size-5" /> See it on the tree
          </Link>
          <Button variant="outline" onClick={onWriteAnother} icon={<PenLine className="size-5" />}>
            Write another wish
          </Button>
        </div>
      </motion.div>
    </section>
  );
}
