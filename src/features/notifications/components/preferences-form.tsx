"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { saveNotificationPreferences, setShowOnLeaderboards } from "../actions";
import type { NotificationPreferences } from "../queries";

type Prefs = Omit<NotificationPreferences, "hasEmail">;
type Status = { kind: "idle" } | { kind: "saved" } | { kind: "error"; message: string };

const EMAIL_OPTIONS: Array<{ value: Prefs["newWishEmail"]; label: string }> = [
  { value: "off", label: "Off" },
  { value: "instant", label: "Right away" },
  { value: "daily", label: "Daily summary" },
];

/** Notification preferences and leaderboard privacy. Each change saves immediately. */
export function PreferencesForm({ initial, hasEmail, showOnLeaderboards }: { initial: Prefs; hasEmail: boolean; showOnLeaderboards: boolean }) {
  const [prefs, setPrefs] = useState(initial);
  const [onBoards, setOnBoards] = useState(showOnLeaderboards);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, start] = useTransition();

  const update = (patch: Partial<Prefs>) => {
    const before = prefs;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    start(async () => {
      const res = await saveNotificationPreferences(next);
      if (res.ok) setStatus({ kind: "saved" });
      else {
        setPrefs(before);
        setStatus({ kind: "error", message: res.message });
      }
    });
  };

  const updateBoards = (v: boolean) => {
    setOnBoards(v);
    start(async () => {
      const res = await setShowOnLeaderboards(v);
      if (res.ok) setStatus({ kind: "saved" });
      else {
        setOnBoards(!v);
        setStatus({ kind: "error", message: res.message });
      }
    });
  };

  return (
    <div className="space-y-6" aria-busy={pending}>
      <section className="space-y-4">
        <h3 className="text-[17px] text-gold-100">New wishes</h3>
        <Switch
          checked={prefs.newWishInApp}
          onChange={(v) => update({ newWishInApp: v })}
          label="In-app alerts"
          hint="A notification when someone hangs a wish on one of your trees."
          data-testid="pref-new-wish-in-app"
        />
        <div>
          <p className="text-[15px] text-snow">Email</p>
          <p className="mb-2 text-[13px] text-fog">
            {hasEmail ? "Never includes who wrote the wish or what it says." : "Add an email address to your account to get emails."}
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="New wish emails">
            {EMAIL_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={prefs.newWishEmail === o.value}
                disabled={!hasEmail || pending}
                onClick={() => prefs.newWishEmail !== o.value && update({ newWishEmail: o.value })}
                data-testid={`pref-new-wish-email-${o.value}`}
                className={cn(
                  "h-9 rounded-full border px-4 text-[14px] transition disabled:opacity-40",
                  prefs.newWishEmail === o.value ? "border-gold-300 bg-night-850 text-snow" : "border-white/10 text-mist hover:border-gold-muted",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-white/10 pt-5">
        <h3 className="text-[17px] text-gold-100">Christmas Day</h3>
        <Switch
          checked={prefs.christmasInApp}
          onChange={(v) => update({ christmasInApp: v })}
          label="In-app alert"
          hint="When your wishes open on 25 December."
          data-testid="pref-christmas-in-app"
        />
        <Switch
          checked={prefs.christmasEmail && hasEmail}
          onChange={(v) => hasEmail && update({ christmasEmail: v })}
          label="Email"
          hint="One email on Christmas morning."
          data-testid="pref-christmas-email"
        />
      </section>

      <section className="space-y-4 border-t border-white/10 pt-5">
        <h3 className="text-[17px] text-gold-100">Reports</h3>
        <Switch
          checked={prefs.reportUpdatesInApp}
          onChange={(v) => update({ reportUpdatesInApp: v })}
          label="Updates on wishes I reported"
          data-testid="pref-report-updates"
        />
      </section>

      <section className="space-y-4 border-t border-white/10 pt-5">
        <h3 className="text-[17px] text-gold-100">Privacy</h3>
        <Switch
          checked={onBoards}
          onChange={updateBoards}
          label="Show my name on Top Fans"
          hint="When off, your signed wishes count in the “Anonymous” row instead (if the tree shows one)."
          data-testid="pref-show-on-leaderboards"
        />
      </section>

      <p role="status" aria-live="polite" className="min-h-6 text-[14px]" data-testid="preferences-status">
        {status.kind === "saved" ? (
          <span className="flex items-center gap-1.5 text-gold-100">
            <Check className="size-4" aria-hidden /> Saved
          </span>
        ) : status.kind === "error" ? (
          <span className="text-danger">{status.message}</span>
        ) : null}
      </p>
    </div>
  );
}
