"use client";

import { Check } from "lucide-react";
import { STEPS, type StepId } from "../../wizard-schema";
import { cn } from "@/lib/cn";

/** 7-step progress indicator. Completed steps can be revisited. */
export function WizardProgress({
  step,
  furthest,
  onJump,
}: {
  step: StepId;
  furthest: number;
  onJump: (step: StepId) => void;
}) {
  const current = STEPS[step - 1];
  return (
    <nav aria-label="Tree creation progress" className="space-y-3">
      <p className="text-[15px] text-mist">
        <span className="text-gold-300">Step {step} of {STEPS.length}</span>
        <span aria-hidden> · </span>
        <span data-testid="current-step-label">{current.label}</span>
      </p>
      <ol className="grid grid-cols-7 gap-1.5">
        {STEPS.map((s) => {
          const done = s.id < step;
          const reachable = s.id <= furthest && s.id !== step;
          return (
            <li key={s.id}>
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onJump(s.id)}
                aria-current={s.id === step ? "step" : undefined}
                aria-label={`Step ${s.id}: ${s.label}${done ? " (done)" : ""}`}
                className="group block w-full text-left disabled:cursor-default"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-colors",
                    s.id === step ? "bg-gold-400 shadow-[0_0_10px_rgb(248_183_78/0.6)]" : done ? "bg-gold-500/80" : "bg-night-800/70",
                  )}
                />
                <span
                  className={cn(
                    "mt-2 hidden items-center gap-1 text-xs lg:flex",
                    s.id === step ? "text-snow" : done ? "text-gold-300 group-hover:underline" : "text-fog",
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
