"use client";

import { useState, useTransition } from "react";
import { Check, Eye, EyeOff, Gift, Lock, UserRound } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import type { LeaderboardVisibility } from "@/features/trees/public-tree";
import { saveLeaderboardSettings, setAcceptingWishes } from "../../settings-actions";

const VISIBILITY: Array<{ value: LeaderboardVisibility; label: string; hint: string; icon: React.ReactNode }> = [
  { value: "public", label: "Everyone", hint: "Visitors see Top Fans on your tree.", icon: <Eye /> },
  { value: "owner", label: "Only me", hint: "You still see it; visitors don't.", icon: <Lock /> },
  { value: "hidden", label: "Nobody", hint: "Top Fans is turned off.", icon: <EyeOff /> },
];

type Status = { kind: "idle" } | { kind: "saved"; what: string } | { kind: "error"; message: string };

/** Owner settings for one tree: Top Fans visibility, the anonymous row, accepting wishes. */
export function TreeSettingsForm({
  slug,
  visibility: initialVisibility,
  showAnonymous: initialShowAnonymous,
  accepting: initialAccepting,
  suspended,
}: {
  slug: string;
  visibility: LeaderboardVisibility;
  showAnonymous: boolean;
  accepting: boolean;
  suspended: boolean;
}) {
  const [visibility, setVisibility] = useState(initialVisibility);
  const [showAnonymous, setShowAnonymous] = useState(initialShowAnonymous);
  const [accepting, setAccepting] = useState(initialAccepting);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, start] = useTransition();

  const saveBoard = (next: { visibility: LeaderboardVisibility; showAnonymous: boolean }) => {
    const before = { visibility, showAnonymous };
    setVisibility(next.visibility);
    setShowAnonymous(next.showAnonymous);
    start(async () => {
      const res = await saveLeaderboardSettings({ slug, ...next });
      if (res.ok) setStatus({ kind: "saved", what: "Top Fans settings saved." });
      else {
        setVisibility(before.visibility);
        setShowAnonymous(before.showAnonymous);
        setStatus({ kind: "error", message: res.message });
      }
    });
  };

  const saveAccepting = (next: boolean) => {
    setAccepting(next);
    start(async () => {
      const res = await setAcceptingWishes(slug, next);
      if (res.ok) setStatus({ kind: "saved", what: next ? "Your tree is taking wishes again." : "Your tree is closed to new wishes." });
      else {
        setAccepting(!next);
        setStatus({ kind: "error", message: res.message });
      }
    });
  };

  return (
    <div className="space-y-6" aria-busy={pending}>
      <fieldset className="space-y-3" disabled={pending}>
        <legend className="mb-2 text-[17px] text-snow">Who can see Top Fans</legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Who can see Top Fans">
          {VISIBILITY.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={visibility === o.value}
              onClick={() => visibility !== o.value && saveBoard({ visibility: o.value, showAnonymous })}
              data-testid={`leaderboard-${o.value}`}
              className={cn(
                "flex flex-col items-start gap-1 rounded-xl border bg-night-850 px-4 py-3 text-left transition",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
                visibility === o.value ? "border-gold-300 shadow-ring-glow" : "border-white/10 hover:border-gold-muted",
              )}
            >
              <span className="flex items-center gap-2 text-[15px] text-snow [&_svg]:size-4 [&_svg]:text-gold-300">
                {o.icon} {o.label}
              </span>
              <span className="text-[13px] text-fog">{o.hint}</span>
            </button>
          ))}
        </div>
        <Switch
          checked={showAnonymous}
          onChange={(v) => saveBoard({ visibility, showAnonymous: v })}
          label={
            <span className="flex items-center gap-2">
              <UserRound className="size-4 text-gold-300" aria-hidden /> Count anonymous wishes
            </span>
          }
          hint="Unsigned wishes add up in one “Anonymous” row. Nobody is ever named."
          className="pt-2"
          data-testid="leaderboard-anonymous"
        />
      </fieldset>

      <div className="border-t border-white/10 pt-5">
        <Switch
          checked={accepting && !suspended}
          onChange={saveAccepting}
          label={
            <span className="flex items-center gap-2">
              <Gift className="size-4 text-gold-300" aria-hidden /> Accepting new wishes
            </span>
          }
          hint={suspended ? "Everwish has closed this tree, so it can't take wishes." : "Turn off to close your tree. Wishes already on it stay."}
          data-testid="accepting-wishes"
        />
      </div>

      <p role="status" aria-live="polite" className="min-h-6 text-[14px]" data-testid="settings-status">
        {status.kind === "saved" ? (
          <span className="flex items-center gap-1.5 text-gold-100">
            <Check className="size-4" aria-hidden /> {status.what}
          </span>
        ) : status.kind === "error" ? (
          <span className="text-danger">{status.message}</span>
        ) : null}
      </p>
    </div>
  );
}
