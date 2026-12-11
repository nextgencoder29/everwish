"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Step progress bar in the wizard's style: gold for the current step, muted gold
 * for finished ones. Finished steps (and any step already reached) can be revisited.
 */
export function StepProgress<Id extends string | number>({
  steps,
  current,
  furthest,
  onJump,
  label,
}: {
  steps: ReadonlyArray<{ id: Id; label: string }>;
  current: Id;
  /** Index (0-based) of the furthest step reached. */
  furthest: number;
  onJump: (id: Id) => void;
  label: string;
}) {
  const index = steps.findIndex((s) => s.id === current);
  return (
    <nav aria-label={label} className="space-y-3">
      <p className="text-[15px] text-mist">
        <span className="text-gold-300">
          Step {index + 1} of {steps.length}
        </span>
        <span aria-hidden> · </span>
        <span data-testid="current-step-label">{steps[index]?.label}</span>
      </p>
      <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const done = i < index;
          const reachable = i <= furthest && i !== index;
          return (
            <li key={String(s.id)}>
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onJump(s.id)}
                aria-current={i === index ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.label}${done ? " (done)" : ""}`}
                className="group block w-full text-left disabled:cursor-default"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-colors",
                    i === index ? "bg-gold-400 shadow-[0_0_10px_rgb(248_183_78/0.6)]" : done ? "bg-gold-500/80" : "bg-white/10",
                  )}
                />
                <span
                  className={cn(
                    "mt-2 hidden items-center gap-1 text-xs sm:flex",
                    i === index ? "text-snow" : done ? "text-gold-300 group-hover:underline" : "text-fog",
                  )}
                >
                  {done ? <Check className="size-3" aria-hidden /> : null}
                  {s.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
