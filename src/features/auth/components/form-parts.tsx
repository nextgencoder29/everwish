"use client";

import type { InputHTMLAttributes, ReactNode } from "react";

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

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string };

export function Field({ label, error, id, ...input }: FieldProps) {
  const inputId = id ?? input.name;
  return (
    <div className="space-y-1">
      <label htmlFor={inputId} className="block text-sm text-mist">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className="w-full rounded-lg border border-gold-muted/60 bg-night-800 px-3 py-2 text-snow outline-none focus:border-gold-300"
        {...input}
      />
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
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
  return (
    <p role={kind === "error" ? "alert" : "status"} className={kind === "error" ? "text-sm text-danger" : "text-sm text-gold-100"}>
      {children}
    </p>
  );
}
