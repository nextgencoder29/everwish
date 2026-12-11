"use client";

import { useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import type { AdminResult } from "../actions";

/**
 * One admin action button. With `confirm`, it first asks (and, with
 * `reasonLabel`, takes a reason that is saved in the audit log and, where it
 * applies, told to the person affected). Pass a server action already bound to
 * its target, e.g. setTreeSuspended.bind(null, id, true).
 */
export function AdminAction({
  action,
  label,
  confirm,
  reasonLabel,
  tone = "neutral",
  testId,
}: {
  action: (reason?: string) => Promise<AdminResult>;
  label: string;
  confirm?: string;
  reasonLabel?: string;
  tone?: "neutral" | "danger" | "gold";
  testId?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const res = await action(why.trim() || undefined);
      setMsg(res.ok ? (res.message ? { ok: true, text: res.message } : null) : { ok: false, text: res.message });
      if (res.ok) {
        setAsking(false);
        setWhy("");
      }
    });

  const btn = cn(
    "h-8 rounded-full border px-3 text-[13px] whitespace-nowrap transition disabled:opacity-40",
    tone === "danger" ? "border-danger/50 text-danger hover:bg-danger/10" : tone === "gold" ? "border-gold-muted text-gold-100 hover:border-gold-300" : "border-white/15 text-snow hover:border-gold-muted",
  );

  if (asking) {
    return (
      <div className="flex min-w-56 flex-col gap-2 rounded-xl border border-white/10 bg-night-850 p-3" role="group" aria-label={label}>
        <p className="text-[13px] text-mist">{confirm}</p>
        {reasonLabel ? (
          <input
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            maxLength={300}
            placeholder={reasonLabel}
            aria-label={reasonLabel}
            className="h-8 rounded-lg border border-white/15 bg-night-950 px-2 text-[13px] text-snow focus:border-gold-300 focus:outline-none"
            data-testid={testId ? `${testId}-reason` : undefined}
          />
        ) : null}
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={run} disabled={pending} data-testid={testId ? `${testId}-confirm` : undefined}>
            {pending ? "Working…" : `Yes, ${label.toLowerCase()}`}
          </button>
          <button type="button" className="h-8 px-2 text-[13px] text-mist" onClick={() => setAsking(false)} disabled={pending}>
            Cancel
          </button>
        </div>
        {msg && !msg.ok ? <p role="alert" className="text-[13px] text-danger">{msg.text}</p> : null}
      </div>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className={btn} disabled={pending} onClick={() => (confirm ? setAsking(true) : run())} data-testid={testId}>
        {pending ? "Working…" : label}
      </button>
      {msg ? (
        <span role={msg.ok ? "status" : "alert"} className={cn("text-[12px]", msg.ok ? "text-ok" : "text-danger")}>
          {msg.text}
        </span>
      ) : null}
    </span>
  );
}

/** Role picker for the users table (admins only). */
export function RoleSelect({ value, action, disabled }: { value: string; action: (role: string) => Promise<AdminResult>; disabled?: boolean }) {
  const [role, setRole] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <select
        value={role}
        disabled={disabled || pending}
        aria-label="Role"
        data-testid="role-select"
        onChange={(e) => {
          const next = e.target.value;
          const before = role;
          setRole(next);
          start(async () => {
            const res = await action(next);
            if (!res.ok) {
              setRole(before);
              setError(res.message);
            } else setError(null);
          });
        }}
        className="h-8 rounded-full border border-white/15 bg-night-850 px-2 text-[13px] text-snow disabled:opacity-50"
      >
        <option value="user">User</option>
        <option value="moderator">Moderator</option>
        <option value="admin">Admin</option>
      </select>
      {error ? <span role="alert" className="text-[12px] text-danger">{error}</span> : null}
    </span>
  );
}
