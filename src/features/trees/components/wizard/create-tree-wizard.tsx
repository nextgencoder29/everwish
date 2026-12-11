"use client";

import { BrandMark } from "@/components/brand/brand-mark";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Check,
  CloudCheck,
  Copy,
  Eye,
  Gift,
  Lightbulb,
  Loader2,
  Pencil,
  Share2,
  Sparkles,
  TreePine,
  UserRound,
  X,
} from "lucide-react";
import { Button, ButtonLink, RingButton } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { TextField } from "@/components/ui/text-field";
import { cn } from "@/lib/cn";
import type { Catalog } from "../../catalog";
import {
  MAX_STARTER_DECORATIONS,
  STEPS,
  starterIdsFrom,
  USERNAME_MESSAGES,
  USERNAME_PATTERN,
  usernameFromName,
  wizardSchema,
  type Draft,
  type StepId,
  type WizardValues,
} from "../../wizard-schema";
import { checkUsername, discardDraft, publishTree, saveDraft } from "../../wizard-actions";
import { TreeCanvas } from "../tree/tree-canvas";
import { indexCatalog } from "../../engine/catalog-index";
import { starterConfig } from "../../engine/config";
import { createEditorReducer, initEditor, toConfig } from "../../engine/editor-state";
import type { TreeConfig } from "../../engine/types";
import { MusicList, TreeTile } from "./pickers";
import { WizardDecorate } from "./wizard-decorate";
import { WizardProgress } from "./wizard-progress";

type Props = {
  catalog: Catalog;
  draft: Draft | null;
  profile: { displayName: string | null; username: string | null };
  siteUrl: string;
};

type UsernameState =
  | { state: "idle" | "checking"; value: string }
  | { state: "available"; value: string }
  | { state: "unavailable" | "error"; value: string; message: string; suggestions: string[] };

type SaveState = "idle" | "saving" | "saved" | "error";

function initialValues(catalog: Catalog, profile: Props["profile"], draft: Draft | null): WizardValues {
  const defaults: WizardValues = {
    displayName: profile.displayName ?? "",
    ownerName: "",
    username: profile.username ?? "",
    templateId: "",
    title: "",
    lightsEnabled: true,
    musicTrackId: catalog.music[0]?.id ?? null,
    starterDecorations: [],
    backgroundId: catalog.backgrounds[0]?.id ?? "",
  };
  return { ...defaults, ...(draft?.values ?? {}) } as WizardValues;
}

/** Every tree opens its wishes on the same day: Christmas Day, 25 December. */
const OPENING_DAY = "Christmas Day, 25 December";

export function CreateTreeWizard({ catalog, draft, profile, siteUrl }: Props) {
  const [step, setStep] = useState<StepId>((draft?.step as StepId) ?? 1);
  const [furthest, setFurthest] = useState<number>(draft?.step ?? 1);
  const [requestId, setRequestId] = useState<string>(() => draft?.requestId ?? crypto.randomUUID());
  const [restored, setRestored] = useState(Boolean(draft));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedKey, setSavedKey] = useState<string | null>(null); // values last confirmed saved
  const [usernameResult, setUsernameResult] = useState<UsernameState | null>(null);
  const [published, setPublished] = useState<{ slug: string; url: string; customized: boolean } | null>(null);
  // Step 5's layout (drag, size, layers…), once the owner has decorated; saved with the draft.
  const [customConfig, setCustomConfig] = useState<TreeConfig | null>(draft?.values.customConfig ?? null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishing, startPublish] = useTransition();
  const [treeTab, setTreeTab] = useState<"classic" | "themed">("classic");
  const headingRef = useRef<HTMLDivElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);

  const form = useForm<WizardValues>({
    resolver: zodResolver(wizardSchema),
    defaultValues: initialValues(catalog, profile, draft),
    // Re-validate as the user types/picks, so a fixed error disappears immediately
    // (with onTouched it cleared on the Next mousedown, shifting the button mid-click).
    mode: "onChange",
  });
  const { register, control, trigger, setValue, getValues, setError, formState, reset } = form;
  const values = useWatch({ control }) as WizardValues;

  // Username status is derived: idle when empty, checking until a result for the current value arrives.
  const usernameValue = (values.username ?? "").trim().toLowerCase();
  const username: UsernameState = !usernameValue
    ? { state: "idle", value: "" }
    : usernameResult && usernameResult.value === usernameValue
      ? usernameResult
      : { state: "checking", value: usernameValue };

  // ── lookups for the preview ───────────────────────────────────────────────
  const template = catalog.templates.find((t) => t.id === values.templateId);
  const background = catalog.backgrounds.find((b) => b.id === values.backgroundId);
  const music = catalog.music.find((m) => m.id === values.musicTrackId);

  // The preview is rendered by the same engine as the published tree, from the
  // config publish_tree will store (starter decorations at the design's slots).
  const index = useMemo(() => indexCatalog(catalog), [catalog]);
  const reducer = useMemo(() => createEditorReducer(index), [index]);
  const previewConfig = useMemo(() => {
    if (!customConfig) {
      return starterConfig({
        template,
        backgroundId: values.backgroundId,
        musicTrackId: values.musicTrackId,
        lightsEnabled: values.lightsEnabled,
        starterDecorations: values.starterDecorations ?? [],
        decorations: index.decorations,
      });
    }
    // The decorated layout, kept in step with later changes on steps 3 and 4
    // (a new tree design re-fits the decorations onto it, as in the editor).
    let s = initEditor(customConfig);
    if (template && template.id !== customConfig.templateId) s = reducer(s, { type: "design", templateId: template.id });
    s = reducer(s, {
      type: "options",
      options: { backgroundId: values.backgroundId, musicTrackId: values.musicTrackId, lightsEnabled: values.lightsEnabled },
    });
    return toConfig(s.doc);
  }, [customConfig, template, values.backgroundId, values.musicTrackId, values.lightsEnabled, values.starterDecorations, index, reducer]);

  const onDecorate = useCallback(
    (config: TreeConfig) => {
      setCustomConfig(config);
      const opts = { shouldDirty: true, shouldValidate: true } as const;
      if (getValues("templateId") !== config.templateId) setValue("templateId", config.templateId, opts);
      if (getValues("backgroundId") !== config.backgroundId) setValue("backgroundId", config.backgroundId, opts);
      if (getValues("musicTrackId") !== config.musicTrackId) setValue("musicTrackId", config.musicTrackId, opts);
      if (getValues("lightsEnabled") !== config.lightsEnabled) setValue("lightsEnabled", config.lightsEnabled, opts);
      const ids = starterIdsFrom(config);
      if (JSON.stringify(getValues("starterDecorations")) !== JSON.stringify(ids)) setValue("starterDecorations", ids, opts);
    },
    [getValues, setValue],
  );
  const scene = (
    <TreeCanvas
      config={previewConfig}
      catalog={index}
      title={values.title || (values.ownerName ? `${values.ownerName}'s tree` : "")}
      username={values.username}
    />
  );

  // ── Save progress (debounced autosave of the server-side draft) ───────────
  const persist = useCallback(
    async (targetStep: number) => {
      if (published) return;
      setSaveState("saving");
      const v = getValues();
      const key = JSON.stringify(v) + JSON.stringify(customConfig);
      const result = await saveDraft({
        step: targetStep,
        requestId,
        values: {
          ...v,
          displayName: v.displayName?.slice(0, 50),
          ownerName: v.ownerName?.slice(0, 30),
          username: v.username?.slice(0, 20),
          title: v.title?.slice(0, 40),
          starterDecorations: v.starterDecorations?.slice(0, MAX_STARTER_DECORATIONS),
          customConfig: customConfig,
        },
      }).catch(() => ({ ok: false }));
      setSaveState(result.ok ? "saved" : "error");
      if (result.ok) setSavedKey(key);
    },
    [getValues, published, requestId, customConfig],
  );

  const firstRender = useRef(true);
  // getValues() (not the watched copy) so the key matches what persist() saves.
  const valuesKey = JSON.stringify(getValues()) + JSON.stringify(customConfig);
  const unsaved = saveState !== "idle" && saveState !== "error" && savedKey !== valuesKey;
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const t = setTimeout(() => persist(step), 900);
    return () => clearTimeout(t);
  }, [valuesKey, step, persist]);

  // ── Live username availability (debounced) ─────────────────────────────────
  const runUsernameCheck = useCallback(async (raw: string): Promise<UsernameState> => {
    const value = raw.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(value)) {
      return { state: "unavailable", value, message: USERNAME_MESSAGES.USERNAME_INVALID, suggestions: [] };
    }
    try {
      const r = await checkUsername(value);
      return r.available
        ? { state: "available", value: r.username }
        : { state: "unavailable", value: r.username, message: USERNAME_MESSAGES[r.reason ?? ""] ?? "Not available.", suggestions: r.suggestions };
    } catch {
      return { state: "error", value, message: "We couldn't check that username. Try again.", suggestions: [] };
    }
  }, []);

  useEffect(() => {
    if (step !== 2) return;
    if (!usernameValue) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const result = await runUsernameCheck(usernameValue);
      if (!cancelled) setUsernameResult(result);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [usernameValue, step, runUsernameCheck]);

  // ── Navigation ──────────────────────────────────────────────────────────────
  function goTo(next: StepId) {
    // Sensible defaults when entering a step for the first time.
    if (next === 2 && !getValues("username")) setValue("username", usernameFromName(getValues("displayName") || getValues("ownerName")));
    if (next === 4 && !getValues("title")) setValue("title", `${getValues("ownerName").trim()}'s tree`.slice(0, 40));
    if (next === 3) setTreeTab(catalog.templates.find((t) => t.id === getValues("templateId"))?.category ?? "classic");
    setStep(next);
    setFurthest((f) => Math.max(f, next));
    setRestored(false);
    void persist(next);
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  async function next() {
    const fields = STEPS[step - 1].fields as unknown as (keyof WizardValues)[];
    const valid = fields.length === 0 || (await trigger(fields, { shouldFocus: true }));
    if (!valid) return;

    if (step === 2) {
      const current = getValues("username").trim().toLowerCase();
      let status = username;
      if (status.value !== current || status.state === "checking" || status.state === "idle") {
        status = await runUsernameCheck(current);
        setUsernameResult(status);
      }
      if (status.state !== "available") {
        setError("username", { message: "message" in status ? status.message : "Choose an available username" }, { shouldFocus: true });
        return;
      }
    }
    goTo((step + 1) as StepId);
  }

  function back() {
    if (step > 1) goTo((step - 1) as StepId);
  }

  async function startOver() {
    await discardDraft();
    reset(initialValues(catalog, profile, null));
    setRequestId(crypto.randomUUID());
    setRestored(false);
    setFurthest(1);
    setStep(1);
    setSaveState("idle");
    setSavedKey(null);
    setCustomConfig(null);
  }

  function publish() {
    setPublishError(null);
    startPublish(async () => {
      const all = await trigger(undefined, { shouldFocus: false });
      if (!all) {
        const firstBad = STEPS.find((s) => (s.fields as readonly string[]).some((f) => f in form.formState.errors));
        if (firstBad) goTo(firstBad.id);
        setPublishError("Some details need your attention.");
        return;
      }
      const result = await publishTree(getValues(), requestId, previewConfig).catch(() => null);
      if (!result) {
        setPublishError("We couldn't reach the server. Check your connection and try again.");
        return;
      }
      if (!result.ok) {
        setPublishError(result.message);
        if (result.step) {
          goTo(result.step as StepId);
          if (result.step === 2) setError("username", { message: result.message });
        }
        return;
      }
      setPublished({ slug: result.slug, url: result.url, customized: result.customized });
    });
  }

  const openPreview = () => previewDialog.current?.showModal();

  // ── Step content ────────────────────────────────────────────────────────────
  const e = formState.errors;

  function StepBody() {
    switch (step) {
      case 1:
        return (
          <Panel icon={<UserRound />} title="About you">
            <div className="space-y-5">
              <TextField
                label="Your name"
                autoComplete="name"
                hint="Shown on your Everwish account."
                error={e.displayName?.message}
                counter={{ value: values.displayName?.length ?? 0, max: 50 }}
                {...register("displayName")}
              />
              <TextField
                label="Name on your tree"
                autoComplete="nickname"
                hint={<>Friends will write to you as “Dear {values.ownerName?.trim() || "…"},”</>}
                error={e.ownerName?.message}
                counter={{ value: values.ownerName?.length ?? 0, max: 30 }}
                {...register("ownerName")}
              />
            </div>
          </Panel>
        );

      case 2:
        return (
          <Panel icon={<AtSign />} title="Choose your username">
            <TextField
              label="Username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              prefix="@"
              error={e.username?.message ?? (username.state === "unavailable" || username.state === "error" ? username.message : undefined)}
              counter={{ value: values.username?.length ?? 0, max: 20 }}
              suffix={
                username.state === "checking" ? (
                  <Loader2 className="size-5 animate-spin text-fog" aria-label="Checking availability" />
                ) : username.state === "available" && username.value === usernameValue ? (
                  <Check className="size-5 text-ok" aria-label="Available" />
                ) : username.state === "unavailable" || username.state === "error" ? (
                  <X className="size-5 text-danger" aria-label="Not available" />
                ) : null
              }
              hint={
                <span data-testid="username-hint">
                  Your trees will show <span className="text-snow">by @{usernameValue || "username"}</span>. Each tree also gets its
                  own private link like <span className="text-snow">{siteUrl.replace(/^https?:\/\//, "")}/t/Ab3dE6gH</span>.
                </span>
              }
              {...register("username", {
                onChange: (ev) => setValue("username", String(ev.target.value).toLowerCase().replace(/\s/g, "")),
              })}
            />
            <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm" data-testid="username-status">
              {username.state === "available" && username.value === usernameValue ? (
                <span className="text-ok">@{username.value} is available</span>
              ) : null}
            </p>
            {username.state === "unavailable" && username.suggestions.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-fog">Try:</span>
                {username.suggestions.map((s) => (
                  <Button key={s} variant="outline" className="h-9 px-4 text-[15px]" onClick={() => setValue("username", s, { shouldValidate: true })}>
                    @{s}
                  </Button>
                ))}
              </div>
            ) : null}
          </Panel>
        );

      case 3: {
        const list = catalog.templates.filter((t) => t.category === treeTab);
        return (
          <Panel icon={<TreePine />} title="Choose your tree" hint={`${catalog.templates.length} designs`}>
            {catalog.templates.some((t) => t.category === "themed") ? (
              <div className="mb-4 flex gap-2" role="group" aria-label="Tree collections">
                <Button variant="outline" className="h-9 px-4 text-[15px]" aria-pressed={treeTab === "classic"} onClick={() => setTreeTab("classic")}>
                  Trees
                </Button>
                <Button variant="outline" className="h-9 px-4 text-[15px]" aria-pressed={treeTab === "themed"} onClick={() => setTreeTab("themed")}>
                  Themed styles
                </Button>
              </div>
            ) : null}
            <div role="radiogroup" aria-label="Tree design" className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 xl:grid-cols-5">
              {list.map((t) => (
                <TreeTile key={t.id} item={t} {...register("templateId")} />
              ))}
            </div>
            {e.templateId ? <p role="alert" className="mt-3 text-sm text-danger">{e.templateId.message}</p> : null}
          </Panel>
        );
      }

      case 4: {
        return (
          <Panel icon={<Sparkles />} title="Customize your tree">
            <div className="space-y-6">
              <TextField
                label="Tree title"
                error={e.title?.message}
                counter={{ value: values.title?.length ?? 0, max: 40 }}
                {...register("title")}
              />
              <div className="space-y-2">
                <p className="text-[15px] font-medium text-mist">Lights</p>
                <Button
                  variant="outline"
                  icon={<Lightbulb className="size-5" />}
                  aria-pressed={values.lightsEnabled}
                  onClick={() => setValue("lightsEnabled", !values.lightsEnabled)}
                >
                  {values.lightsEnabled ? "Lights on" : "Lights off"}
                </Button>
              </div>
              <div className="space-y-2">
                <p className="text-[15px] font-medium text-mist">Music</p>
                <Controller
                  control={control}
                  name="musicTrackId"
                  render={({ field }) => <MusicList tracks={catalog.music} value={field.value} onChange={field.onChange} name="musicTrackId" />}
                />
              </div>
              <div className="space-y-2" data-testid="opening-day">
                <p className="text-[15px] font-medium text-mist">Opening day</p>
                <p className="flex min-h-12 items-center gap-2.5 rounded-xl border border-line bg-night-850 px-4 text-[16px] text-snow">
                  <Gift className="size-5 shrink-0 text-gold-300" aria-hidden /> {OPENING_DAY}
                </p>
                <p className="text-sm text-fog">
                  Friends can hang wishes all year. Every wish stays sealed, names included, and they all open together on Christmas Day.
                </p>
              </div>
            </div>
          </Panel>
        );
      }

      case 5:
        return (
          <WizardDecorate
            catalog={catalog}
            index={index}
            initialConfig={previewConfig}
            title={values.title || (values.ownerName ? `${values.ownerName}'s tree` : "")}
            username={values.username}
            onChange={onDecorate}
            footer={
              e.starterDecorations || e.backgroundId ? (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {e.starterDecorations?.message ?? e.backgroundId?.message}
                </p>
              ) : null
            }
          />
        );

      case 6: {
        const rows: Array<{ label: string; value: string; step: StepId }> = [
          { label: "Name on tree", value: values.ownerName, step: 1 },
          { label: "Username", value: `@${values.username}`, step: 2 },
          { label: "Tree design", value: template?.name ?? "", step: 3 },
          { label: "Title", value: values.title, step: 4 },
          { label: "Lights", value: values.lightsEnabled ? "On" : "Off", step: 4 },
          { label: "Music", value: music?.title ?? "No music", step: 4 },
          { label: "Opening day", value: OPENING_DAY, step: 4 },
          { label: "Decorations", value: decorationSummary(previewConfig, catalog), step: 5 },
          { label: "Background", value: background?.name ?? "", step: 5 },
        ];
        return (
          <Panel icon={<Eye />} title="Preview your tree">
            <div className="grid gap-6 md:grid-cols-[minmax(0,360px)_1fr]">
              <div data-testid="final-preview">{scene}</div>
              <dl className="divide-y divide-line self-start rounded-xl border border-line bg-night-850">
                {rows.map((r) => (
                  <div key={r.label} className="flex items-center gap-3 px-4 py-2.5">
                    <dt className="w-28 shrink-0 text-sm text-fog">{r.label}</dt>
                    <dd className="min-w-0 flex-1 truncate text-[16px] text-snow" data-testid={`summary-${r.label}`}>
                      {r.value}
                    </dd>
                    <RingButton size="sm" label={`Edit ${r.label.toLowerCase()}`} onClick={() => goTo(r.step)}>
                      <Pencil aria-hidden />
                    </RingButton>
                  </div>
                ))}
              </dl>
            </div>
          </Panel>
        );
      }

      case 7:
        return (
          <Panel icon={<Share2 />} title="Publish your tree">
            <div className="grid gap-6 md:grid-cols-[220px_1fr] md:items-center">
              <div className="mx-auto w-full max-w-[220px]">{scene}</div>
              <div className="space-y-3 text-[17px] text-mist">
                <p>
                  <span className="text-snow">{values.title}</span> will be published with its own unique link, ready to share with friends.
                </p>
                <ul className="space-y-1.5 text-[16px]">
                  <li>Owner: <span className="text-snow">@{values.username}</span></li>
                  <li>Wishes open on <span className="text-snow">{OPENING_DAY}</span></li>
                  <li>You can change the look later; wishes stay attached.</li>
                </ul>
                {publishError ? (
                  <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                    {publishError}
                  </p>
                ) : null}
              </div>
            </div>
          </Panel>
        );
    }
  }

  // ── Published ───────────────────────────────────────────────────────────────
  if (published) {
    return <PublishedView url={published.url} slug={published.slug} title={values.title} scene={scene} customized={published.customized} />;
  }

  const showLivePreview = step >= 3 && step <= 4;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-32 sm:px-6 lg:pb-12">
        <header className="mb-6 flex items-center justify-between gap-4">
          <Link href="/me" aria-label="Everwish home">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span data-testid="save-status" aria-live="polite" className="hidden items-center gap-1.5 text-fog sm:flex">
              {saveState === "saving" || unsaved ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Saving…
                </>
              ) : saveState === "saved" ? (
                <>
                  <CloudCheck className="size-4 text-gold-300" aria-hidden /> Progress saved
                </>
              ) : saveState === "error" ? (
                <span className="text-danger">Couldn&apos;t save progress</span>
              ) : null}
            </span>
            <Link href="/me" className="text-gold-300 underline-offset-4 hover:underline" onClick={() => void persist(step)}>
              Save &amp; exit
            </Link>
          </div>
        </header>

        <h1 className="sr-only">Create your Everwish tree</h1>
        <WizardProgress step={step} furthest={furthest} onJump={goTo} />

        {restored ? (
          <div role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gold-muted/40 bg-night-850 px-4 py-2.5 text-sm text-mist">
            <CloudCheck className="size-4 text-gold-300" aria-hidden />
            Welcome back! We restored your saved progress.
            <button type="button" onClick={startOver} className="text-gold-300 underline underline-offset-4">
              Start over
            </button>
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            if (step === 7) publish();
            else void next();
          }}
          className={cn("mt-6 grid gap-6", showLivePreview && "lg:grid-cols-[1fr_360px]")}
        >
          <div ref={headingRef} tabIndex={-1} role="group" className="min-w-0 outline-none" aria-label={`Step ${step}: ${STEPS[step - 1].label}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
              >
                {StepBody()}
              </motion.div>
            </AnimatePresence>
          </div>

          {showLivePreview ? (
            <aside className="hidden lg:block" aria-label="Live preview">
              <div className="sticky top-6 space-y-2">
                <p className="text-sm text-fog">Live preview</p>
                {scene}
              </div>
            </aside>
          ) : null}

          {/* Footer navigation: fixed on phones, inline on desktop */}
          <div
            className={cn(
              "fixed inset-x-0 bottom-0 z-20 border-t border-line bg-night-950/95 px-4 py-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0",
              showLivePreview && "lg:col-span-2",
            )}
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <Button variant="outline" icon={<ArrowLeft className="size-5" />} onClick={back} disabled={step === 1}>
                Back
              </Button>
              <div className="flex items-center gap-3">
                {showLivePreview ? (
                  <Button variant="outline" icon={<Eye className="size-5" />} onClick={openPreview} className="lg:hidden">
                    Preview
                  </Button>
                ) : null}
                {step < 7 ? (
                  <Button type="submit" icon={<ArrowRight className="size-5" />} className="flex-row-reverse">
                    {step === 6 ? "Looks good" : "Next"}
                  </Button>
                ) : (
                  <Button type="submit" icon={publishing ? <Loader2 className="size-5 animate-spin" /> : <TreePine className="size-5" />} disabled={publishing}>
                    {publishing ? "Publishing…" : "Publish My Tree"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>

      <dialog
        ref={previewDialog}
        aria-label="Tree preview"
        className="m-auto w-[min(92vw,420px)] bg-transparent p-0 backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm"
        onClick={(ev) => ev.target === previewDialog.current && previewDialog.current?.close()}
      >
        <div className="relative">
          {scene}
          <RingButton label="Close preview" className="absolute top-3 right-3 bg-night-950/60" onClick={() => previewDialog.current?.close()}>
            <X aria-hidden />
          </RingButton>
        </div>
      </dialog>
    </MotionConfig>
  );
}

/** "3 decorations: Red bauble ×2, Bell" */
function decorationSummary(config: TreeConfig, catalog: Catalog): string {
  const counts = new Map<string, number>();
  for (const d of config.decorations) counts.set(d.decorationId, (counts.get(d.decorationId) ?? 0) + 1);
  const names = [...counts].map(([id, n]) => `${catalog.decorations.find((d) => d.id === id)?.name ?? id}${n > 1 ? ` ×${n}` : ""}`);
  const total = config.decorations.length;
  return total ? `${total} ${total === 1 ? "decoration" : "decorations"}: ${names.join(", ")}` : "None yet";
}

function PublishedView({
  url,
  slug,
  title,
  scene,
  customized,
}: {
  url: string;
  slug: string;
  title: string;
  scene: React.ReactNode;
  customized: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function share() {
    if (navigator.share) {
      await navigator.share({ title, text: "Leave me a wish on my Everwish tree!", url }).catch(() => undefined);
    } else {
      await copy();
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex justify-center">
        <BrandMark />
      </div>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        <Panel icon={<Sparkles />} title={<span data-testid="published-heading">Your tree is live!</span>}>
          <div className="grid gap-6 md:grid-cols-[240px_1fr] md:items-center">
            <div className="mx-auto w-full max-w-[240px]">{scene}</div>
            <div className="space-y-4">
              <p className="text-[17px] text-mist">Share your link so friends can hang their wishes on your tree.</p>
              {customized ? null : (
                <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  Your tree is live, but we couldn&apos;t keep every decoration where you placed it. Open Customize to adjust them.
                </p>
              )}
              <div className="flex h-12 items-center gap-2 rounded-xl border border-gold-muted/50 bg-night-850 pr-1.5 pl-4">
                <input
                  readOnly
                  value={url}
                  aria-label="Your tree link"
                  data-testid="tree-url"
                  onFocus={(ev) => ev.target.select()}
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-snow outline-none"
                />
                <Button variant="outline" className="h-9 px-4 text-[15px]" icon={<Copy className="size-4" />} onClick={copy}>
                  {copied ? "Copied!" : "Copy"}
                </Button>
              </div>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={new URL(url).pathname} icon={<TreePine className="size-5" />}>
                  Open my tree
                </ButtonLink>
                <Button variant="outline" icon={<Share2 className="size-5" />} onClick={share}>
                  Share
                </Button>
                <ButtonLink href={`/t/${slug}/edit`} variant="outline" icon={<Sparkles className="size-5" />}>
                  Customize
                </ButtonLink>
                <ButtonLink href="/me" variant="outline" icon={<Gift className="size-5" />}>
                  My Trees
                </ButtonLink>
              </div>
            </div>
          </div>
        </Panel>
      </motion.div>
    </div>
  );
}
