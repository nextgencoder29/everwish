"use client";

import { useState, useTransition } from "react";
import { Check, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ensureGuestSession } from "@/features/auth/guest";
import { reportWish } from "../report-action";
import { REPORT_REASONS, type ReportReason } from "../report-reasons";

/** "Report this wish": a reason, optional details, sent to Everwish moderators. */
export function ReportWish({ wishId, onOpenChange }: { wishId: string; onOpenChange?: (open: boolean) => void }) {
  const [open, setOpenState] = useState(false);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    onOpenChange?.(v);
  };
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (done) {
    return (
      <p role="status" className="mt-3 flex items-center justify-center gap-1.5 text-[14px] text-gold-100" data-testid="report-sent">
        <Check className="size-4" aria-hidden /> Thanks. Our team will review this wish.
      </p>
    );
  }
  if (!open) {
    return (
      <div className="mt-3 flex justify-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 text-[14px] text-fog underline-offset-4 hover:text-snow hover:underline"
          data-testid="report-wish"
        >
          <Flag className="size-3.5" aria-hidden /> Report this wish
        </button>
      </div>
    );
  }

  return (
    <form
      className="space-y-3 rounded-2xl border border-line bg-night-900 p-5"
      data-testid="report-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason) return setError("Please choose a reason.");
        start(async () => {
          try {
            await ensureGuestSession(); // reporting is a write: a visitor gets a guest session first
          } catch {
            return setError("We couldn't send your report. Please try again.");
          }
          const res = await reportWish({ wishId, reason, details });
          if (res.ok) {
            setDone(true);
            onOpenChange?.(false);
          }
          else setError(res.message);
        });
      }}
    >
      <fieldset className="space-y-1.5">
        <legend className="mb-2 flex items-center gap-2 text-[18px] text-snow">
          <Flag className="size-4 text-gold-300" aria-hidden /> Report this wish
        </legend>
        <p className="mb-1 text-[14px] text-mist">What&apos;s wrong with it? Everwish moderators will take a look.</p>
        {REPORT_REASONS.map((r) => (
          <label key={r.value} className="flex cursor-pointer items-center gap-2 text-[14px] text-mist">
            <input
              type="radio"
              name="reason"
              value={r.value}
              checked={reason === r.value}
              onChange={() => {
                setReason(r.value);
                setError(null);
              }}
              className="accent-[#fbc865]"
            />
            {r.label}
          </label>
        ))}
      </fieldset>
      <label className="block text-[14px] text-mist">
        Anything else? <span className="text-fog">(optional)</span>
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={500}
          rows={2}
          className="mt-1 block w-full rounded-lg border border-white/15 bg-night-950 px-3 py-2 text-[14px] text-snow focus:border-gold-300 focus:outline-none"
          data-testid="report-details"
        />
      </label>
      {error ? (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="h-9 px-4 text-[14px]" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" className="h-9 px-4 text-[14px]" disabled={pending} icon={<Flag className="size-4" />} data-testid="report-submit">
          Send report
        </Button>
      </div>
    </form>
  );
}
