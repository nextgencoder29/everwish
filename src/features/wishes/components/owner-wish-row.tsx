"use client";

import Image from "next/image";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { motion } from "motion/react";
import { BookOpen, Eye, EyeOff, Gift, Globe, Loader2, Lock, Pin, PinOff, Trash2, VenetianMask, X } from "lucide-react";
import { Button, RingButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { LocalDate } from "@/features/trees/components/public/client-bits";
import { deleteWish, setWishHidden, setWishPinned, type OwnerActionResult } from "../owner-actions";
import type { OwnerWish } from "../owner-wishes";
import { REVEAL_LABEL, formatRevealDate } from "../reveal";
import { WishPaper } from "./wish-paper";

type Props = {
  wish: OwnerWish;
  ornament: { image: string; name: string } | null;
  designImage: string | null;
  ownerName: string;
};

/** Who sent it: kept secret, like the message, until the wish opens on 25 December. */
const senderOf = (w: OwnerWish) =>
  !w.isUnlocked
    ? "A sealed wish"
    : w.identityMode === "signed"
      ? (w.senderName ?? "A friend")
      : w.identityMode === "guess"
        ? "Guess who?"
        : "Anonymous";

/** One received wish in the owner's manager, with pin / hide / delete. */
export function OwnerWishRow({ wish, ornament, designImage, ownerName }: Props) {
  const [state, setOptimistic] = useOptimistic(
    { pinned: wish.isPinned, hidden: wish.status === "hidden", deleting: false },
    (s, patch: Partial<{ pinned: boolean; hidden: boolean; deleting: boolean }>) => ({ ...s, ...patch }),
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const reader = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const sender = senderOf(wish);

  function act(patch: Parameters<typeof setOptimistic>[0], call: () => Promise<OwnerActionResult>) {
    setError(null);
    start(async () => {
      setOptimistic(patch);
      const res = await call().catch((): OwnerActionResult => ({ ok: false, message: "That didn't work. Please try again." }));
      if (!res.ok) setError(res.message);
    });
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: state.deleting ? 0.4 : 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      data-testid="owner-wish-row"
      data-unlocked={wish.isUnlocked}
      data-status={state.hidden ? "hidden" : "visible"}
      data-pinned={state.pinned}
      aria-label={`Wish from ${sender}`}
      className={cn(
        "rounded-2xl border bg-night-850 p-4 transition-colors sm:p-5",
        state.pinned ? "border-gold-muted/70" : "border-line",
        state.hidden && "opacity-70",
      )}
    >
      <div className="flex gap-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-line bg-night-900">
          {ornament ? <Image src={ornament.image} alt={ornament.name} width={44} height={44} className="size-11 object-contain" /> : null}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5 text-[17px] text-snow" data-testid="owner-wish-sender">
              {!wish.isUnlocked ? <Lock className="size-4 text-gold-300" aria-hidden /> : null}
              {wish.isUnlocked && wish.identityMode !== "signed" ? <VenetianMask className="size-4 text-gold-300" aria-hidden /> : null}
              {sender}
            </span>
            <span className="text-[13px] text-fog" data-testid="owner-wish-time">
              <LocalDate iso={wish.createdAt} withTime />
            </span>
            <span className="flex flex-wrap gap-1.5">
              {state.pinned ? <Badge tone="gold" icon={<Pin className="size-3" />}>Pinned</Badge> : null}
              {state.hidden ? <Badge icon={<EyeOff className="size-3" />}>Hidden</Badge> : null}
              {wish.isPublic ? <Badge icon={<Globe className="size-3" />}>Public once opened</Badge> : null}
            </span>
          </div>

          {wish.message !== null ? (
            <p className="line-clamp-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-mist" data-testid="owner-wish-message">
              {wish.message}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-[15px] text-fog" data-testid="owner-wish-sealed">
              <Gift className="size-4 text-gold-300" aria-hidden /> Opens on {REVEAL_LABEL}, {formatRevealDate(wish.unlockAt)}
            </p>
          )}

          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
        {pending ? <Loader2 className="mr-auto size-4 animate-spin text-gold-300" aria-label="Saving" /> : null}
        {wish.message !== null ? (
          <ActionButton onClick={() => reader.current?.showModal()} icon={<BookOpen />} label={`Read wish from ${sender}`}>Read</ActionButton>
        ) : null}
        <ActionButton
          onClick={() => act({ pinned: !state.pinned }, () => setWishPinned(wish.id, !state.pinned))}
          icon={state.pinned ? <PinOff /> : <Pin />}
          label={`${state.pinned ? "Unpin" : "Pin"} wish from ${sender}`}
          pressed={state.pinned}
          disabled={pending}
        >
          {state.pinned ? "Unpin" : "Pin"}
        </ActionButton>
        <ActionButton
          onClick={() => act({ hidden: !state.hidden }, () => setWishHidden(wish.id, !state.hidden))}
          icon={state.hidden ? <Eye /> : <EyeOff />}
          label={`${state.hidden ? "Show" : "Hide"} wish from ${sender}`}
          disabled={pending}
        >
          {state.hidden ? "Show" : "Hide"}
        </ActionButton>
        <ActionButton onClick={() => confirm.current?.showModal()} icon={<Trash2 />} label={`Delete wish from ${sender}`} danger disabled={pending}>
          Delete
        </ActionButton>
      </div>

      {/* Read the full wish */}
      <dialog
        ref={reader}
        onClick={(e) => e.target === reader.current && reader.current?.close()}
        aria-label={`Wish from ${sender}`}
        className="m-auto w-[min(92vw,420px)] bg-transparent p-0 backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm open:animate-[dialog-in_220ms_ease-out]"
      >
        <div className="mb-3 flex justify-end">
          <RingButton label="Close" size="sm" onClick={() => reader.current?.close()} className="bg-night-900">
            <X aria-hidden />
          </RingButton>
        </div>
        <WishPaper
          ownerName={ownerName}
          designImage={designImage}
          messageLength={wish.message?.length ?? 0}
          footer={
            <>
              <span>From, {wish.signature ?? sender}</span>
              <span className="text-[0.75em] text-[#7a6a5e]"><LocalDate iso={wish.createdAt} /></span>
            </>
          }
        >
          <p className="break-words whitespace-pre-wrap">{wish.message}</p>
        </WishPaper>
      </dialog>

      {/* Confirm delete */}
      <dialog
        ref={confirm}
        aria-labelledby={`delete-${wish.id}`}
        data-testid="confirm-delete"
        className="m-auto w-[min(92vw,400px)] rounded-2xl border border-line bg-night-900 p-6 text-snow backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm open:animate-[dialog-in_220ms_ease-out]"
      >
        <h2 id={`delete-${wish.id}`} className="text-[20px] font-medium">Delete this wish?</h2>
        <p className="mt-2 text-[15px] text-mist">
          The wish from {sender} will be removed from your tree for good. This can&apos;t be undone. To keep it but take it off your tree, hide it instead.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" className="h-10 px-5 text-[15px]" onClick={() => confirm.current?.close()} autoFocus>
            Keep it
          </Button>
          <button
            type="button"
            data-testid="confirm-delete-button"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-danger px-5 text-[15px] font-medium text-night-950 transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            onClick={() => {
              confirm.current?.close();
              act({ deleting: true }, () => deleteWish(wish.id));
            }}
          >
            <Trash2 className="size-4" aria-hidden /> Delete
          </button>
        </div>
      </dialog>
    </motion.li>
  );
}

function Badge({ children, icon, tone }: { children: React.ReactNode; icon: React.ReactNode; tone?: "gold" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px]",
        tone === "gold" ? "bg-gold-400/15 text-gold-300" : "bg-night-800/70 text-mist",
      )}
    >
      {icon}
      {children}
    </span>
  );
}

function ActionButton({
  children,
  icon,
  label,
  danger,
  pressed,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ReactNode; label: string; danger?: boolean; pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[14px] transition-colors disabled:opacity-50 [&_svg]:size-4",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
        danger ? "border-danger/40 text-danger hover:bg-danger/10" : "border-line text-mist hover:border-gold-muted hover:text-snow [&_svg]:text-gold-300",
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
