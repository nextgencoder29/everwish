"use client";

import { createContext, useContext, type InputHTMLAttributes, type ReactNode } from "react";

/*
 * Functional placeholder form primitives for the auth module.
 * Visual design will be replaced by the owner's auth screens when delivered.
 */

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-5 py-12">
      <header className="space-y-2 text-center">
        <p className="text-sm tracking-[0.3em] text-gold-300 uppercase">Everwish</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {subtitle ? <div className="text-sm text-mist">{subtitle}</div> : null}
      </header>
      {children}
    </main>
  );
}

/** "festive": the crimson sign-in look (see auth-hero.tsx). Everywhere else keeps the default night look. */
type Tone = "default" | "festive";
const ToneContext = createContext<Tone>("default");

export function FestiveTone({ children }: { children: ReactNode }) {
  return <ToneContext.Provider value="festive">{children}</ToneContext.Provider>;
}

export const useAuthTone = () => useContext(ToneContext);

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string };

export function Field({ label, error, id, ...input }: FieldProps) {
  const inputId = id ?? input.name;
  const festive = useAuthTone() === "festive";
  return (
    <div className={festive ? "space-y-1.5" : "space-y-1"}>
      <label htmlFor={inputId} className={festive ? "block text-sm font-semibold text-cream/85" : "block text-sm text-mist"}>
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={
          festive
            ? "w-full rounded-2xl border border-cream/25 bg-black/20 px-4 py-3 text-cream outline-none placeholder:text-cream/40 focus:border-ember focus:bg-black/30"
            : "w-full rounded-lg border border-gold-muted/60 bg-night-800 px-3 py-2 text-snow outline-none focus:border-gold-300"
        }
        {...input}
      />
      {error ? (
        <p id={`${inputId}-error`} role="alert" className={festive ? "text-sm font-semibold text-peach" : "text-sm text-danger"}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  if (useAuthTone() === "festive") {
    return (
      <button
        type="submit"
        disabled={pending}
        className="group flex w-full items-center justify-center gap-4 rounded-[1.4rem] bg-pine px-8 py-4 text-xl font-bold text-gilt shadow-[0_14px_34px_rgb(0_0_0/0.32)] transition hover:bg-pine-light disabled:opacity-60"
      >
        {pending ? "Please wait…" : children}
        {pending ? null : (
          <svg aria-hidden viewBox="0 0 24 24" className="size-6 transition group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h15M13 5.5 19.5 12 13 18.5" />
          </svg>
        )}
      </button>
    );
  }
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-full bg-gold-400 px-4 py-2.5 font-medium text-ink-on-gold disabled:opacity-60"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

export function FormMessage({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  const festive = useAuthTone() === "festive";
  const color = kind === "error" ? (festive ? "font-semibold text-peach" : "text-danger") : festive ? "text-cream" : "text-gold-100";
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`text-sm ${color}`}>
      {children}
    </p>
  );
}
