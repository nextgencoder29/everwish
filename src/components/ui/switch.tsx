"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** On/off switch in the sheet's gold-on-night style, with a label and optional hint. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  className,
  ...props
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4", className)}>
      <span className="min-w-0">
        <span className="block text-[15px] text-snow">{label}</span>
        {hint ? <span className="block text-[13px] text-fog">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        data-testid={props["data-testid"]}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border-[1.5px] transition",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
          checked ? "border-gold-400 bg-gold-400/25" : "border-white/20 bg-night-950",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute top-1/2 left-0.5 size-4 -translate-y-1/2 rounded-full transition",
            checked ? "translate-x-5 bg-gold-300 shadow-[0_0_8px_rgb(254_208_114/0.6)]" : "bg-fog",
          )}
        />
      </button>
    </label>
  );
}
