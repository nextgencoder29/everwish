"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Gift, Loader2, Lock, Pencil, Send, UserRound, VenetianMask } from "lucide-react";
import { playSfx } from "@/features/audio/sfx";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { StepProgress } from "@/components/ui/step-progress";
import { TextField } from "@/components/ui/text-field";
import { cn } from "@/lib/cn";
import { ensureGuestSession } from "@/features/auth/guest";
import type { CatalogItem, WishDesign } from "@/features/trees/catalog";
import { OrnamentTile } from "@/features/trees/components/wizard/pickers";
import { REVEAL_LABEL, formatRevealDate } from "../reveal";
import { MESSAGE_MAX, NAME_MAX, wishFormSchema, type SubmitWishResult, type WishFormValues } from "../rules";
import { submitWish } from "../submit-wish-action";
import { WishPaper } from "./wish-paper";
import { WishSuccess } from "./wish-success";

const STEPS = [
  { id: "from", label: "From" },
  { id: "message", label: "Your wish" },
  { id: "card", label: "Card & ornament" },
  { id: "preview", label: "Preview" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const FIELDS: Record<StepId, Array<keyof WishFormValues>> = {
  from: ["senderName", "anonymous"],
  message: ["message", "isPublic"],
  card: ["designId", "decorationId"],
  preview: [],
};
const stepOf = (field: keyof WishFormValues): StepId =>
  (Object.keys(FIELDS) as StepId[]).find((s) => FIELDS[s].includes(field)) ?? "from";

export type WishComposerProps = {
  slug: string;
  ownerName: string;
  /** The tree's public path, for "See it on the tree". */
  treeHref: string;
  /** When a wish written now opens: the coming 25 December, or null on Christmas Day itself (opens at once). */
  opensAt: string | null;
  designs: WishDesign[];
  ornaments: CatalogItem[];
  formToken: string;
};

/**
 * Leave a wish: name (or anonymous) → message → card + ornament → preview →
 * send → celebration. Every step validates before moving on; the server checks
 * everything again. The text is kept in this tab while writing (sessionStorage),
 * so a reload doesn't lose it.
 */
export function WishComposer(props: WishComposerProps) {
  const { slug, ownerName, designs, ornaments } = props;
  const draftKey = `everwish:wish-draft:${slug}`;
  const defaults: WishFormValues = {
    senderName: "",
    anonymous: false,
    message: "",
    isPublic: false,
    designId: designs[0]?.id ?? "",
    decorationId: "",
  };

  const [step, setStep] = useState<StepId>("from");
  const [furthest, setFurthest] = useState(0);
  const [submissionKey, setSubmissionKey] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState<Extract<SubmitWishResult, { ok: true }> | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const honeypot = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLDivElement>(null);

  const form = useForm<WishFormValues>({ resolver: zodResolver(wishFormSchema), defaultValues: defaults, mode: "onChange" });
  const { register, control, trigger, getValues, setError, reset, formState } = form;
  const values = useWatch({ control }) as WishFormValues;
  const errors = formState.errors;

  // Restore / keep the draft for this tree in this tab.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (saved) reset({ ...defaults, ...JSON.parse(saved) });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    if (result) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(values));
    } catch {}
  }, [values, draftKey, result]);

  const index = STEPS.findIndex((s) => s.id === step);
  const design = designs.find((d) => d.id === values.designId);
  const ornament = ornaments.find((o) => o.id === values.decorationId);

  function go(to: StepId) {
    setStep(to);
    setServerError(null);
    setFurthest((f) => Math.max(f, STEPS.findIndex((s) => s.id === to)));
    requestAnimationFrame(() => heading.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  async function next() {
    if (await trigger(FIELDS[step])) go(STEPS[index + 1].id);
  }

  function send() {
    setServerError(null);
    startSending(async () => {
      if (!(await trigger())) {
        const first = (Object.keys(form.formState.errors) as Array<keyof WishFormValues>)[0];
        if (first) go(stepOf(first));
        return;
      }
      try {
        await ensureGuestSession();
      } catch {
        setServerError("We couldn't start your session. Please check your connection and try again.");
        return;
      }
      const res = await submitWish({
        slug,
        wish: getValues(),
        submissionKey,
        formToken: props.formToken,
        website: honeypot.current?.value ?? "",
      }).catch((): SubmitWishResult => ({ ok: false, code: "UNKNOWN", message: "We couldn't reach Everwish. Please try again." }));

      if (res.ok) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {}
        setResult(res);
        playSfx("success");
        return;
      }
      setServerError(res.message);
      if (res.field) {
        setError(res.field, { message: res.message });
        go(stepOf(res.field));
        setServerError(res.message);
      }
    });
  }

  function writeAnother() {
    const { senderName, anonymous, designId } = getValues();
    reset({ ...defaults, senderName, anonymous, designId });
    setSubmissionKey(crypto.randomUUID());
    setResult(null);
    setFurthest(0);
    setStep("message");
  }

  if (result) {
    return (
      <MotionConfig reducedMotion="user">
        <WishSuccess
          result={result}
          ownerName={ownerName}
          treeHref={props.treeHref}
          ornament={ornament ?? null}
          anonymous={values.anonymous}
          opensAt={props.opensAt}
          onWriteAnother={writeAnother}
        />
      </MotionConfig>
    );
  }

  const fromLabel = values.anonymous ? "Anonymous" : values.senderName?.trim() || "Your name";

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("grid gap-6 lg:items-start", step !== "preview" && "lg:grid-cols-[minmax(0,1fr)_380px]")}>
        <Panel icon={<Gift />} title={`Leave a wish for ${ownerName}`}>
          <div ref={heading} className="scroll-mt-6">
            <StepProgress steps={STEPS} current={step} furthest={furthest} onJump={go} label="Wish progress" />
          </div>

          <form
            className="mt-6"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (step === "preview") send();
              else void next();
            }}
          >
            {/* Honeypot: hidden from people and screen readers, tempting to bots. */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>
                Website
                <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                data-testid={`wish-step-${step}`}
              >
                {step === "from" ? (
                  <div className="space-y-5">
                    <h3 className="text-[19px] text-snow">Who is this wish from?</h3>
                    <TextField
                      label="Your name"
                      autoComplete="nickname"
                      maxLength={NAME_MAX}
                      disabled={values.anonymous}
                      placeholder={values.anonymous ? "Hidden: sending anonymously" : "e.g. Leo"}
                      counter={{ value: values.senderName?.length ?? 0, max: NAME_MAX }}
                      error={errors.senderName?.message}
                      prefix={<UserRound className="size-5" />}
                      {...register("senderName")}
                    />
                    <Controller
                      control={control}
                      name="anonymous"
                      render={({ field }) => (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={field.value}
                          data-testid="anonymous-toggle"
                          onClick={() => {
                            field.onChange(!field.value);
                            void trigger("senderName");
                          }}
                          className={cn(
                            "flex w-full items-center gap-4 rounded-xl border bg-night-850 p-4 text-left transition",
                            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
                            field.value ? "border-gold-400 shadow-gold-glow" : "border-white/12 hover:border-gold-muted",
                          )}
                        >
                          <VenetianMask className="size-6 shrink-0 text-gold-300" aria-hidden />
                          <span className="flex-1">
                            <span className="block text-[17px] text-snow">Send anonymously</span>
                            <span className="block text-sm text-fog">
                              {ownerName} will see &ldquo;Anonymous&rdquo;. Your name isn&apos;t saved with the wish.
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className={cn(
                              "relative h-7 w-12 shrink-0 rounded-full transition-colors",
                              field.value ? "bg-gold-400" : "bg-white/15",
                            )}
                          >
                            <span
                              className={cn(
                                "absolute top-1 size-5 rounded-full bg-snow shadow transition-[left]",
                                field.value ? "left-6" : "left-1",
                              )}
                            />
                          </span>
                        </button>
                      )}
                    />
                  </div>
                ) : null}

                {step === "message" ? (
                  <div className="space-y-5">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between">
                        <label htmlFor="wish-message" className="text-[15px] font-medium text-mist">
                          Your wish for {ownerName}
                        </label>
                        <span className="text-xs text-fog tabular-nums">
                          {values.message?.length ?? 0}/{MESSAGE_MAX}
                        </span>
                      </div>
                      <textarea
                        id="wish-message"
                        rows={7}
                        maxLength={MESSAGE_MAX}
                        placeholder={design?.placeholder ?? "Write your heartfelt wish…"}
                        aria-invalid={errors.message ? true : undefined}
                        aria-describedby={errors.message ? "wish-message-error" : undefined}
                        className={cn(
                          "block w-full resize-y rounded-xl border bg-night-850 px-4 py-3 text-[17px] leading-relaxed text-snow outline-none transition placeholder:text-fog",
                          "focus:border-gold-300 focus:shadow-ring-glow",
                          errors.message ? "border-danger/70" : "border-white/12",
                        )}
                        {...register("message")}
                      />
                      {errors.message ? (
                        <p id="wish-message-error" role="alert" className="text-sm text-danger">
                          {errors.message.message}
                        </p>
                      ) : null}
                    </div>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/12 bg-night-850 p-4">
                      <input type="checkbox" className="mt-1 size-4 accent-[#fed072]" data-testid="wish-public" {...register("isPublic")} />
                      <span>
                        <span className="block text-[16px] text-snow">Let everyone read it once it opens on Christmas Day</span>
                        <span className="block text-sm text-fog">Otherwise only {ownerName} (and you) can read it.</span>
                      </span>
                    </label>
                  </div>
                ) : null}

                {step === "card" ? (
                  <div className="space-y-6">
                    <fieldset>
                      <legend className="mb-3 text-[17px] text-snow">Choose a wish card</legend>
                      <div className="grid grid-cols-3 gap-3">
                        {designs.map((d) => (
                          <label
                            key={d.id}
                            className="group relative cursor-pointer rounded-xl border border-white/8 bg-night-850 p-2 transition has-[:checked]:border-gold-400 has-[:checked]:shadow-gold-glow has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold-300"
                          >
                            <input type="radio" value={d.id} className="sr-only" aria-label={d.name} {...register("designId")} />
                            <span
                              className="relative block aspect-[4/5] overflow-hidden rounded-lg bg-paper"
                              style={{ backgroundImage: "repeating-linear-gradient(transparent 0 13px, rgb(0 0 0 / 0.08) 13px 14px)", backgroundPositionY: "28px" }}
                            >
                              <Image src={d.image} alt="" width={60} height={60} className="absolute top-0 right-0 h-9 w-auto object-contain" />
                            </span>
                            <span className="mt-1.5 block text-center text-[14px] text-mist group-has-[:checked]:text-snow">{d.name}</span>
                          </label>
                        ))}
                      </div>
                      {errors.designId ? <p role="alert" className="mt-2 text-sm text-danger">{errors.designId.message}</p> : null}
                    </fieldset>
                    <fieldset>
                      <legend className="mb-3 text-[17px] text-snow">
                        Choose the ornament your wish hangs as
                        {ornament ? <span className="ml-2 text-[15px] text-gold-300">{ornament.name}</span> : null}
                      </legend>
                      <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6" data-testid="ornament-picker">
                        {ornaments.map((o) => (
                          <OrnamentTile key={o.id} item={o} type="radio" {...register("decorationId")} />
                        ))}
                      </div>
                      {errors.decorationId ? <p role="alert" className="mt-2 text-sm text-danger">{errors.decorationId.message}</p> : null}
                    </fieldset>
                  </div>
                ) : null}

                {step === "preview" ? (
                  <div className="space-y-5" data-testid="wish-preview">
                    <h3 className="text-[19px] text-snow">Here&apos;s how {ownerName} will receive it</h3>
                    <div className="mx-auto max-w-md">
                      <PaperPreview ownerName={ownerName} design={design} message={values.message} from={fromLabel} />
                    </div>
                    <dl className="grid gap-3 text-[15px] sm:grid-cols-2">
                      <Summary label="Hangs on the tree as" onEdit={() => go("card")}>
                        {ornament ? (
                          <span className="flex items-center gap-2">
                            <Image src={ornament.image} alt="" width={28} height={28} className="size-7 object-contain" />
                            {ornament.name}
                          </span>
                        ) : null}
                      </Summary>
                      <Summary label="From" onEdit={() => go("from")}>
                        <span data-testid="preview-from">{values.anonymous ? "Anonymous" : values.senderName}</span>
                      </Summary>
                      <Summary label="Who can read it" onEdit={() => go("message")}>
                        <span className="flex items-center gap-1.5">
                          {values.isPublic ? <Eye className="size-4 text-gold-300" aria-hidden /> : <EyeOff className="size-4 text-gold-300" aria-hidden />}
                          {values.isPublic ? "Everyone, once it opens" : `Only ${ownerName}`}
                        </span>
                      </Summary>
                      <Summary label="When" >
                        <span className="flex items-center gap-1.5">
                          <Lock className="size-4 text-gold-300" aria-hidden />
                          {props.opensAt === null ? (
                            <>Opens right away: it&apos;s Christmas Day!</>
                          ) : (
                            <>Sealed until {REVEAL_LABEL}, {formatRevealDate(props.opensAt)}</>
                          )}
                        </span>
                      </Summary>
                    </dl>
                  </div>
                ) : null}
              </motion.div>
            </AnimatePresence>

            {serverError ? (
              <p role="alert" data-testid="wish-error" className="mt-5 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
                {serverError}
              </p>
            ) : null}

            <div className="mt-6 flex items-center justify-between gap-3">
              {index > 0 ? (
                <Button variant="outline" onClick={() => go(STEPS[index - 1].id)} icon={<ArrowLeft className="size-5" />} disabled={sending}>
                  Back
                </Button>
              ) : (
                <span />
              )}
              {step === "preview" ? (
                <Button type="submit" disabled={sending} data-testid="send-wish" icon={sending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}>
                  {sending ? "Hanging your wish…" : "Hang my wish"}
                </Button>
              ) : (
                <Button type="submit" icon={<ArrowRight className="size-5" />} className="flex-row-reverse">
                  {step === "card" ? "Preview" : "Next"}
                </Button>
              )}
            </div>
          </form>
        </Panel>

        {/* Live preview while writing (desktop) */}
        <aside className={cn("hidden space-y-3 lg:sticky lg:top-5", step !== "preview" && "lg:block")} aria-label="Live preview">
          <p className="text-center text-[15px] text-mist">Live preview</p>
          <PaperPreview ownerName={ownerName} design={design} message={values.message} from={fromLabel} compact />
          {ornament ? (
            <motion.div key={ornament.id} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center justify-center gap-2 text-[14px] text-mist">
              <Image src={ornament.image} alt="" width={36} height={36} className="size-9 object-contain" /> Hangs as {ornament.name}
            </motion.div>
          ) : null}
        </aside>
      </div>
    </MotionConfig>
  );
}

function PaperPreview({
  ownerName,
  design,
  message,
  from,
  compact,
}: {
  ownerName: string;
  design: WishDesign | undefined;
  message: string | undefined;
  from: string;
  compact?: boolean;
}) {
  const text = message?.trim();
  return (
    <WishPaper
      ownerName={ownerName}
      designImage={design?.image}
      compact={compact}
      footer={<span>From, {from}</span>}
    >
      <p
        data-testid={compact ? undefined : "preview-message"}
        className={cn("text-[17px] leading-[34px] break-words whitespace-pre-wrap", !text && "text-[#9a9a9a] italic")}
      >
        {text || design?.placeholder || "Your wish will appear here…"}
      </p>
    </WishPaper>
  );
}

function Summary({ label, children, onEdit }: { label: string; children: React.ReactNode; onEdit?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-2 rounded-xl border border-white/8 bg-night-850 px-4 py-3">
      <div>
        <dt className="text-sm text-fog">{label}</dt>
        <dd className="mt-0.5 text-snow">{children}</dd>
      </div>
      {onEdit ? (
        <button type="button" onClick={onEdit} aria-label={`Edit: ${label}`} className="rounded-full p-1.5 text-gold-300 hover:bg-white/5">
          <Pencil className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
