import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "prefix"> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
  counter?: { value: number; max: number };
};

/** Warm cream field with a red focus ring, as in the owner's template. */
export const TextField = forwardRef<HTMLInputElement, Props>(function TextField(
  { label, hint, error, prefix, suffix, counter, id, className, ...input },
  ref,
) {
  const inputId = id ?? input.name;
  const describedBy = [error && `${inputId}-error`, hint && `${inputId}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between">
        <label htmlFor={inputId} className="text-[15px] font-medium text-mist">
          {label}
        </label>
        {counter ? (
          <span className="text-xs text-fog tabular-nums">
            {counter.value}/{counter.max}
          </span>
        ) : null}
      </div>
      <div
        className={cn(
          "flex h-12 items-center gap-1 rounded-2xl border bg-night-850 px-4 transition focus-within:border-gold-300 focus-within:bg-white focus-within:shadow-ring-glow",
          error ? "border-danger/70" : "border-line",
        )}
      >
        {prefix ? <span className="text-gold-300">{prefix}</span> : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-snow outline-none placeholder:text-fog [color-scheme:light]"
          {...input}
        />
        {suffix}
      </div>
      {hint && !error ? (
        <div id={`${inputId}-hint`} className="text-sm text-fog">
          {hint}
        </div>
      ) : null}
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
});
