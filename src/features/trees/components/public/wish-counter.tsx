"use client";

import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { Star } from "lucide-react";

/** "★ 24 wishes", counting up when the page opens. */
export function WishCounter({ count }: { count: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce || count === 0 ? count : 0);

  useEffect(() => {
    if (reduce) return;
    const controls = animate(0, count, {
      duration: Math.min(1.2, 0.4 + count / 200),
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [count, reduce]);

  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-gold-muted/60 bg-night-850 px-4 py-1.5 text-[17px] text-snow" data-testid="wish-counter">
      <Star className="size-4 fill-gold-400 text-gold-400" aria-hidden />
      <span aria-hidden className="tabular-nums">{shown}</span>
      <span className="sr-only">{count}</span>
      <span>{count === 1 ? "wish" : "wishes"}</span>
    </p>
  );
}
