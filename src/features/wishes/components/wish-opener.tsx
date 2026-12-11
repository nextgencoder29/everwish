"use client";

import Image from "next/image";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Gift, Loader2, Lock, X } from "lucide-react";
import { playSfx } from "@/features/audio/sfx";
import { RingButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { WishDesign } from "@/features/trees/catalog";
import { LocalDate } from "@/features/trees/components/public/client-bits";
import { openWish, type OpenedWish } from "../read-wish-action";
import { REVEAL_LABEL, countdownLabel, formatRevealDate } from "../reveal";
import { ReportWish } from "./report-wish";
import { WishPaper } from "./wish-paper";

/** What the page knows about a wish before opening it (never its message). */
export type WishTarget = {
  id: string;
  /** Ornament artwork the wish hangs as. */
  image: string | null;
  /** Sender label as far as this visitor may know ("Sealed until Christmas" before the reveal). */
  from: string;
  /** This visitor may read it now (the database still decides when it is opened). */
  readable: boolean;
  unlockAt: string;
};

type Opener = {
  open: (target: WishTarget) => void;
  /** Wishes this browser has already opened on this tree (for the "ready to open" glow). */
  seen: ReadonlySet<string>;
};

const OpenerContext = createContext<Opener | null>(null);

export function useWishOpener(): Opener {
  const ctx = useContext(OpenerContext);
  if (!ctx) throw new Error("useWishOpener must be used inside <WishOpenerProvider>");
  return ctx;
}

// ── Opened-wish memory (per tree, this browser only; purely cosmetic) ─────────

const EMPTY: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; set: ReadonlySet<string> }>();
const keyOf = (treeId: string) => `everwish:opened:${treeId}`;

function readSeen(treeId: string): ReadonlySet<string> {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(keyOf(treeId));
  } catch {
    return EMPTY;
  }
  const hit = cache.get(treeId);
  if (hit && hit.raw === raw) return hit.set;
  let set: ReadonlySet<string> = EMPTY;
  try {
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(ids)) set = new Set(ids.filter((x): x is string => typeof x === "string"));
  } catch {
    /* corrupted: start over */
  }
  cache.set(treeId, { raw, set });
  return set;
}

function markSeen(treeId: string, id: string) {
  const next = new Set(readSeen(treeId));
  if (next.has(id)) return;
  next.add(id);
  try {
    window.localStorage.setItem(keyOf(treeId), JSON.stringify([...next].slice(-500)));
  } catch {
    /* storage full or blocked: the glow just stays */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// ── Provider + dialog ─────────────────────────────────────────────────────────

/**
 * One wish dialog for the whole tree page: the ornaments on the tree and the
 * wish tiles both open wishes through it. Opening plays the ornament animation
 * (a wobble, a burst of light and sparkles, then the card unfolds); a sealed
 * wish shakes, shows its lock and when it opens. The server decides what is
 * shown (read_wish); the animation never reveals anything by itself.
 */
export function WishOpenerProvider({
  treeId,
  ownerName,
  designs,
  serverNow,
  children,
}: {
  /** Which tree (its slug): opened-wish memory is kept per tree. */
  treeId: string;
  ownerName: string;
  designs: WishDesign[];
  /** The server's clock when the page rendered (for "N days to go"). */
  serverNow: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ target: WishTarget; wish: OpenedWish | null } | null>(null);
  const [, startLoading] = useTransition();
  const seen = useSyncExternalStore(subscribe, () => readSeen(treeId), () => EMPTY);

  const open = useCallback(
    (target: WishTarget) => {
      setState({ target, wish: null });
      playSfx("open");
      dialog.current?.showModal();
      startLoading(async () => {
        const wish = await openWish(target.id).catch((): OpenedWish => ({ ok: false, message: "We couldn't open this wish. Please try again." }));
        setState((s) => (s?.target.id === target.id ? { target, wish } : s));
        if (wish.ok && wish.canRead) markSeen(treeId, target.id);
      });
    },
    [treeId],
  );

  const value = useMemo(() => ({ open, seen }), [open, seen]);

  return (
    <OpenerContext.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        onClose={() => setState(null)}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        aria-labelledby="wish-dialog-title"
        data-testid="wish-dialog"
        className="m-auto w-[min(92vw,420px)] overflow-visible bg-transparent p-0 backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm open:animate-[dialog-in_220ms_ease-out]"
      >
        {state ? (
          <OpeningSequence
            key={state.target.id}
            target={state.target}
            wish={state.wish}
            ownerName={ownerName}
            design={designOf(state.wish, designs)}
            serverNow={serverNow}
            onClose={() => dialog.current?.close()}
          />
        ) : null}
      </dialog>
    </OpenerContext.Provider>
  );
}

function designOf(wish: OpenedWish | null, designs: WishDesign[]) {
  return wish?.ok ? designs.find((d) => d.id === wish.designId) : undefined;
}

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2;
  const distance = 86 + (i % 3) * 24;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, size: 8 + (i % 3) * 4, delay: 0.62 + (i % 4) * 0.04 };
});

/** How long the ornament plays before the card may unfold. */
const ORNAMENT_MS = 1150;

function OpeningSequence({
  target,
  wish,
  ownerName,
  design,
  serverNow,
  onClose,
}: {
  target: WishTarget;
  wish: OpenedWish | null;
  ownerName: string;
  design: WishDesign | undefined;
  serverNow: string;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const [played, setPlayed] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setPlayed(true), reduce ? 0 : ORNAMENT_MS);
    return () => clearTimeout(timer);
  }, [reduce]);

  // What the server said decides the animation: a burst for a wish this visitor may read, a locked shake otherwise.
  const readable = wish ? wish.ok && wish.canRead : target.readable;
  const showCard = played && wish !== null;

  useEffect(() => {
    if (showCard && wish?.ok && wish.canRead) playSfx("success");
  }, [showCard, wish]);

  return (
    <div data-testid="wish-opening" data-phase={showCard ? "card" : "ornament"} data-readable={readable}>
      <div className="mb-3 flex justify-end">
        <RingButton label="Close" size="sm" onClick={onClose} className="bg-night-900" autoFocus>
          <X aria-hidden />
        </RingButton>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {!showCard ? (
          <motion.div
            key="ornament"
            className="relative flex h-[420px] items-center justify-center"
            exit={{ opacity: 0, scale: readable ? 1.4 : 0.9, transition: { duration: 0.25 } }}
            role="status"
            aria-label={readable ? "Opening the wish…" : "Checking the wish…"}
          >
            {/* glow behind the ornament */}
            <motion.span
              aria-hidden
              className="absolute size-44 rounded-full bg-gold-400/30 blur-2xl"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={readable ? { scale: [0.3, 0.8, 2.2], opacity: [0, 0.6, 0] } : { scale: 0.7, opacity: 0.25 }}
              transition={{ duration: 1.1, times: [0, 0.55, 1] }}
            />
            {/* thread */}
            <span aria-hidden className="absolute top-0 h-[150px] w-px bg-gradient-to-b from-gold-300/0 to-gold-300/80" />
            <motion.div
              aria-hidden
              className="relative origin-top"
              style={{ marginTop: -40 }}
              animate={
                readable
                  ? { rotate: [0, -14, 12, -9, 6, 0, 0], scale: [1, 1, 1, 1, 1.04, 1.22, 1.3] }
                  : { x: [0, -9, 9, -7, 7, -3, 0], rotate: [0, -4, 4, -3, 3, 0, 0] }
              }
              transition={{ duration: readable ? 1.1 : 0.7, ease: "easeInOut", repeat: readable ? 0 : 1, repeatDelay: 0.25 }}
            >
              {target.image ? (
                <Image src={target.image} alt="" width={120} height={120} className="size-28 object-contain drop-shadow-[0_0_22px_rgb(254_208_114/0.6)]" priority />
              ) : (
                <span className="block size-24 rounded-full bg-gold-400" />
              )}
              {!readable ? (
                <span className="absolute -right-1 -bottom-1 flex size-9 items-center justify-center rounded-full border border-gold-muted bg-night-900 text-gold-300">
                  <Lock className="size-4" />
                </span>
              ) : null}
            </motion.div>
            {readable
              ? SPARKS.map((s, i) => (
                  <motion.span
                    key={i}
                    aria-hidden
                    className="absolute text-gold-300"
                    style={{ fontSize: s.size }}
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
                    animate={{ x: s.x, y: s.y, opacity: [0, 1, 0], scale: [0.4, 1, 0.6] }}
                    transition={{ duration: 0.75, delay: s.delay, ease: "easeOut" }}
                  >
                    ✦
                  </motion.span>
                ))
              : null}
            <p className="absolute bottom-6 flex items-center gap-2 text-[15px] text-mist">
              <Loader2 className={cn("size-4 animate-spin text-gold-300", wish && "hidden")} aria-hidden />
              {readable ? "Opening the wish…" : "This one is still sealed…"}
            </p>
          </motion.div>
        ) : (
          <motion.div
            key="card"
            initial={{ opacity: 0, rotateX: -78, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, rotateX: 0, y: 0, scale: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "50% 0%", transformPerspective: 1000 }}
          >
            {/* The report form takes the card's place so the dialog never outgrows the screen. */}
            {!reporting ? <WishCard target={target} wish={wish!} ownerName={ownerName} design={design} serverNow={serverNow} /> : null}
            {wish?.ok && wish.canRead && !wish.isMine ? <ReportWish wishId={target.id} onOpenChange={setReporting} /> : null}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const ANON: Record<"secret" | "guess", string> = { secret: "Secret admirer", guess: "Guess who?" };

function senderOf(target: WishTarget, wish: OpenedWish): string {
  if (!wish.ok) return target.from;
  if (!wish.canRead) return wish.lockedReason === "NOT_REVEALED" && !wish.isMine ? "a secret until Christmas Day" : target.from;
  if (wish.signature) return wish.signature;
  return wish.identityMode === "signed" ? (wish.displayName ?? "A friend") : ANON[wish.identityMode];
}

/** The wish card: cream ruled paper with the design's corner art, as on the sheet. */
function WishCard({
  target,
  wish,
  ownerName,
  design,
  serverNow,
}: {
  target: WishTarget;
  wish: OpenedWish;
  ownerName: string;
  design: WishDesign | undefined;
  serverNow: string;
}) {
  return (
    <WishPaper
      ownerName={ownerName}
      designImage={design?.image}
      titleId="wish-dialog-title"
      messageLength={wish.ok && wish.canRead ? (wish.message?.length ?? 0) : 0}
      footer={
        <>
          <span>
            From, <span data-testid="wish-from">{senderOf(target, wish)}</span>
          </span>
          {wish.ok ? (
            <span className="text-[0.75em] text-[#7a6a5e]">
              <LocalDate iso={wish.createdAt} />
            </span>
          ) : null}
        </>
      }
    >
      {!wish.ok ? (
        <p role="alert" className="text-[#a33]">{wish.message}</p>
      ) : wish.canRead ? (
        <p data-testid="wish-message" className="break-words whitespace-pre-wrap">{wish.message}</p>
      ) : (
        <div data-testid="wish-sealed" className="flex min-h-full flex-col items-center justify-center gap-1.5 text-center text-[0.9em] leading-snug">
          <span className="flex size-[2.2em] shrink-0 items-center justify-center rounded-full border-2 border-[#c8a24a] text-[#b08a30]">
            {wish.lockedReason === "NOT_REVEALED" ? <Gift className="size-[1.1em]" aria-hidden /> : <Lock className="size-[1.1em]" aria-hidden />}
          </span>
          {wish.lockedReason === "NOT_REVEALED" ? (
            <>
              <p>
                This wish opens on <strong>{REVEAL_LABEL}, {formatRevealDate(wish.revealAt)}</strong>.
              </p>
              <p className="text-[0.85em] text-[#6b5b50]" data-testid="wish-countdown">
                {countdownLabel(wish.revealAt, serverNow)} · Who sent it stays a secret until then too.
              </p>
            </>
          ) : (
            <p>This wish is private. Only {ownerName} can read it.</p>
          )}
        </div>
      )}
    </WishPaper>
  );
}
