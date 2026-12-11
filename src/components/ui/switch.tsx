"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** On/off switch in the template's red-on-cream style, with a label and optional hint. */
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
          "relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
          checked ? "bg-gold-400" : "bg-night-800",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute top-1/2 left-1 size-5 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition",
            checked ? "translate-x-5" : "",
          )}
        />
      </button>
    </label>
  );
}
