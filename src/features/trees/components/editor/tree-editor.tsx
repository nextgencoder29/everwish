"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useTransition } from "react";
import {
  ArrowLeft,
  CloudCheck,
  Eye,
  EyeOff,
  Gift,
  History,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Redo2,
  RotateCcw,
  Save,
  Snowflake,
  Sparkles,
  TreePine,
  Undo2,
} from "lucide-react";
import { Button, RingButton } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import type { Catalog } from "../../catalog";
import { indexCatalog } from "../../engine/catalog-index";
import { LIGHT_STYLES, LIMITS, sameConfig } from "../../engine/config";
import { createEditorReducer, initEditor, toConfig } from "../../engine/editor-state";
import type { TreeConfig } from "../../engine/types";
import { loadCurrent, loadVersion, saveCustomization, type HistoryEntry } from "../../customization-actions";
import { TreeCanvas } from "../tree/tree-canvas";
import { BackgroundTile, MusicList, TreeTile } from "../wizard/pickers";
import { EditablePlacement } from "./editable-placement";
import { PlacementInspector } from "./placement-inspector";
import { treePath } from "../../urls";

type Props = {
  slug: string;
  title: string;
  username: string | null;
  catalog: Catalog;
  initialConfig: TreeConfig;
  initialVersion: number;
  initialHistory: HistoryEntry[];
};

type Tab = "decorations" | "tree" | "scene" | "options" | "history";
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "decorations", label: "Decorations", icon: <Gift className="size-4" /> },
  { id: "tree", label: "Tree", icon: <TreePine className="size-4" /> },
  { id: "scene", label: "Background", icon: <ImageIcon className="size-4" /> },
  { id: "options", label: "Lights & music", icon: <Lightbulb className="size-4" /> },
  { id: "history", label: "History", icon: <History className="size-4" /> },
];

type Notice = { kind: "info" | "error" | "conflict"; text: string } | null;

export function TreeEditor({ slug, title, username, catalog, initialConfig, initialVersion, initialHistory }: Props) {
  const index = useMemo(() => indexCatalog(catalog), [catalog]);
  const reducer = useMemo(() => createEditorReducer(index), [index]);
  const [state, dispatch] = useReducer(reducer, initialConfig, initEditor);

  const [saved, setSaved] = useState({ config: toConfig(initEditor(initialConfig).doc), version: initialVersion });
  const [history, setHistory] = useState(initialHistory);
  const [tab, setTab] = useState<Tab>("decorations");
  const [treeTab, setTreeTab] = useState<"classic" | "themed">(index.designs.get(initialConfig.templateId)?.category ?? "classic");
  const [previewing, setPreviewing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, startSaving] = useTransition();
  const stageRef = useRef<HTMLDivElement>(null);

  const config = useMemo(() => toConfig(state.doc), [state.doc]);
  const dirty = !sameConfig(config, saved.config);
  const selected = state.doc.decorations.find((p) => p.uid === state.selected) ?? null;
  const selectedAsset = selected ? index.decorations.get(selected.decorationId) : undefined;
  const geometry = index.designs.get(state.doc.templateId)?.geometry;
  const count = state.doc.decorations.length;

  // ── Save ────────────────────────────────────────────────────────────────────
  const save = useCallback(
    (expectedVersion = saved.version) => {
      setNotice(null);
      startSaving(async () => {
        const toSave = config;
        const result = await saveCustomization(slug, expectedVersion, toSave).catch(() => null);
        if (!result) {
          setNotice({ kind: "error", text: "We couldn't reach the server. Your changes are still here; try again." });
        } else if (result.ok) {
          setSaved({ config: toSave, version: result.version });
          setHistory(result.history);
          setNotice({ kind: "info", text: "Saved. Your tree is updated for everyone with the link." });
        } else if (result.code === "VERSION_CONFLICT") {
          setNotice({ kind: "conflict", text: result.message });
        } else {
          setNotice({ kind: "error", text: result.message });
        }
      });
    },
    [config, saved.version, slug],
  );

  async function loadLatest() {
    const latest = await loadCurrent(slug);
    if (!latest.ok) return setNotice({ kind: "error", text: latest.message });
    dispatch({ type: "replace", config: latest.config });
    setSaved({ config: latest.config, version: latest.version });
    setNotice({ kind: "info", text: "Loaded the latest saved version." });
  }

  async function saveMineAnyway() {
    const latest = await loadCurrent(slug);
    if (!latest.ok) return setNotice({ kind: "error", text: latest.message });
    save(latest.version);
  }

  async function restore(version: number) {
    const v = await loadVersion(slug, version);
    if (!v.ok) return setNotice({ kind: "error", text: v.message });
    dispatch({ type: "replace", config: v.config });
    setNotice({ kind: "info", text: `Version ${version} loaded. Save to make it live, or Undo to go back.` });
  }

  function discard() {
    dispatch({ type: "replace", config: saved.config });
    setNotice({ kind: "info", text: "Changes discarded. Showing your saved tree." });
  }

  // ── Keyboard shortcuts + unsaved-changes guard ───────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) dispatch({ type: "undo" });
      else if ((k === "z" && e.shiftKey) || k === "y") dispatch({ type: "redo" });
      else if (k === "s") {
        if (dirty && !saving) save();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dirty, saving, save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ── Canvas ──────────────────────────────────────────────────────────────────
  const editableCanvas = (
    <TreeCanvas
      config={state.doc}
      catalog={index}
      title={title}
      username={username}
      stageRef={stageRef}
      onStagePointerDown={() => dispatch({ type: "select", uid: null })}
      renderPlacement={(p, asset) => {
        const placement = state.doc.decorations.find((d) => d.uid === p.uid)!;
        return (
          <EditablePlacement
            key={placement.uid}
            placement={placement}
            asset={asset}
            selected={placement.uid === state.selected}
            stageRef={stageRef}
            dispatch={dispatch}
            onDragChange={setDragging}
          />
        );
      }}
      stageOverlay={
        geometry && (dragging || selected) && selectedAsset?.kind !== "topper" ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full" data-testid="placement-area">
            <polygon
              points={geometry.area.map((p) => p.join(",")).join(" ")}
              fill="rgb(254 208 114 / 0.06)"
              stroke="rgb(254 208 114 / 0.7)"
              strokeWidth="0.6"
              strokeDasharray="2 1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : null
      }
    />
  );

  const statusText = saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-16 sm:px-6">
      {/* ── Top bar ───────────────────────────────────────────────────────── */}
      <header className="mb-5 flex flex-wrap items-center gap-3">
        <Link
          href={username ? treePath(username, slug) : `/t/${slug}`}
          className="inline-flex items-center gap-2 text-gold-300 underline-offset-4 hover:underline"
          onClick={(e) => {
            if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) e.preventDefault();
          }}
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to tree
        </Link>
        <div className="relative ml-2 hidden h-8 w-36 sm:block">
          <Image src="/assets/brand/logo-horizontal.png" alt="Everwish" fill sizes="144px" className="object-contain object-left" />
        </div>
        <span className="flex-1" />
        <span data-testid="editor-status" aria-live="polite" className="flex items-center gap-1.5 text-sm text-fog">
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : dirty ? null : <CloudCheck className="size-4 text-gold-300" aria-hidden />}
          {statusText}
        </span>
        <RingButton label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })}>
          <Undo2 aria-hidden />
        </RingButton>
        <RingButton label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })}>
          <Redo2 aria-hidden />
        </RingButton>
        <Button variant="outline" icon={previewing ? <EyeOff className="size-5" /> : <Eye className="size-5" />} aria-pressed={previewing} onClick={() => setPreviewing((p) => !p)}>
          {previewing ? "Exit preview" : "Preview"}
        </Button>
        <Button variant="outline" icon={<RotateCcw className="size-5" />} disabled={!dirty || saving} onClick={discard}>
          Discard changes
        </Button>
        <Button icon={saving ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />} disabled={!dirty || saving} onClick={() => save()}>
          Save
        </Button>
      </header>

      <h1 className="sr-only">Customize {title}</h1>

      {notice ? (
        <div
          role={notice.kind === "info" ? "status" : "alert"}
          data-testid="editor-notice"
          className={cn(
            "mb-5 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-sm",
            notice.kind === "info" ? "border-gold-muted/40 bg-night-850 text-mist" : "border-danger/40 bg-danger/10 text-danger",
          )}
        >
          <span className="flex-1">{notice.text}</span>
          {notice.kind === "conflict" ? (
            <>
              <Button variant="outline" className="h-9 px-4 text-[15px]" onClick={loadLatest}>
                Load latest (discard mine)
              </Button>
              <Button className="h-9 px-4 text-[15px]" onClick={saveMineAnyway}>
                Save mine anyway
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {previewing ? (
        <div className="mx-auto max-w-md" data-testid="editor-preview">
          <TreeCanvas config={config} catalog={index} title={title} username={username} size="full" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
          {/* ── Canvas ──────────────────────────────────────────────────────── */}
          <div className="lg:sticky lg:top-5 lg:self-start">
            {editableCanvas}
            <p className="mt-2 text-center text-sm text-fog">
              Drag decorations to place them · select one to resize, rotate or layer it · arrow keys nudge
            </p>
          </div>

          {/* ── Panels ──────────────────────────────────────────────────────── */}
          <div className="min-w-0 space-y-5">
            {selected && selectedAsset ? (
              <PlacementInspector
                placement={selected}
                asset={selectedAsset}
                layerCount={state.doc.decorations.filter((p) => p.layer === selected.layer).length}
                dispatch={dispatch}
              />
            ) : null}

            <div role="tablist" aria-label="Customize" className="flex flex-wrap gap-2">
              {TABS.map((t) => (
                <Button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  variant="outline"
                  className="h-10 px-4 text-[15px] aria-selected:border-gold-300 aria-selected:shadow-ring-glow"
                  icon={t.icon}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </Button>
              ))}
            </div>

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              {tab === "decorations" ? (
                <Panel
                  icon={<Gift />}
                  title="Add decorations"
                  hint={<span data-testid="decoration-total">{count}/{LIMITS.maxDecorations}</span>}
                >
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
                    {catalog.decorations.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        aria-label={`Add ${d.name}`}
                        title={d.kind === "topper" ? `${d.name} (topper)` : d.name}
                        disabled={count >= LIMITS.maxDecorations && d.kind !== "topper"}
                        onClick={() => dispatch({ type: "add", decorationId: d.id })}
                        className="relative flex aspect-square items-center justify-center rounded-xl border border-white/8 bg-night-850 p-2 transition hover:border-gold-muted focus-visible:outline-2 focus-visible:outline-gold-300 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span className="relative block size-[78%]">
                          <Image src={d.image} alt="" fill sizes="64px" className="object-contain" />
                        </span>
                        {d.kind === "topper" ? (
                          <span className="absolute bottom-1 rounded-full bg-night-950/80 px-1.5 text-[11px] text-gold-300">topper</span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 text-sm text-fog">
                    <span>Tap to add. New decorations go to the next free spot on the branches.</span>
                    <Button variant="outline" className="h-9 px-4 text-[15px]" disabled={!count} onClick={() => dispatch({ type: "clear" })}>
                      Remove all
                    </Button>
                  </div>
                </Panel>
              ) : null}

              {tab === "tree" ? (
                <Panel icon={<TreePine />} title="Tree design" hint={`${catalog.templates.length} designs`}>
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
                    {catalog.templates
                      .filter((t) => t.category === treeTab)
                      .map((t) => (
                        <TreeTile
                          key={t.id}
                          item={t}
                          name="templateId"
                          checked={state.doc.templateId === t.id}
                          onChange={() => dispatch({ type: "design", templateId: t.id })}
                        />
                      ))}
                  </div>
                  <p className="mt-3 text-sm text-fog">Your decorations move with you: they are re-fitted onto the new tree.</p>
                </Panel>
              ) : null}

              {tab === "scene" ? (
                <Panel icon={<ImageIcon />} title="Background">
                  <div role="radiogroup" aria-label="Background" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {catalog.backgrounds.map((b) => (
                      <BackgroundTile
                        key={b.id}
                        item={b}
                        name="backgroundId"
                        checked={state.doc.backgroundId === b.id}
                        onChange={() => dispatch({ type: "options", options: { backgroundId: b.id } })}
                      />
                    ))}
                  </div>
                </Panel>
              ) : null}

              {tab === "options" ? (
                <Panel icon={<Sparkles />} title="Lights, snow & music">
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <p className="text-[15px] font-medium text-mist">Lights</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          icon={<Lightbulb className="size-5" />}
                          aria-pressed={state.doc.lightsEnabled}
                          onClick={() => dispatch({ type: "options", options: { lightsEnabled: !state.doc.lightsEnabled } })}
                        >
                          {state.doc.lightsEnabled ? "Lights on" : "Lights off"}
                        </Button>
                      </div>
                      <div role="radiogroup" aria-label="Light color" className="flex flex-wrap gap-2 pt-1">
                        {LIGHT_STYLES.map((s) => (
                          <Button
                            key={s.id}
                            role="radio"
                            aria-checked={state.doc.lightStyle === s.id}
                            variant="outline"
                            className="h-9 px-4 text-[15px] aria-checked:border-gold-300 aria-checked:shadow-ring-glow"
                            disabled={!state.doc.lightsEnabled}
                            onClick={() => dispatch({ type: "options", options: { lightStyle: s.id } })}
                          >
                            <span className="flex gap-0.5" aria-hidden>
                              {s.colors.slice(0, 3).map((c) => (
                                <span key={c} className="size-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 6px ${c}` }} />
                              ))}
                            </span>
                            {s.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[15px] font-medium text-mist">Snow</p>
                      <Button
                        variant="outline"
                        icon={<Snowflake className="size-5" />}
                        aria-pressed={state.doc.snowfall}
                        onClick={() => dispatch({ type: "options", options: { snowfall: !state.doc.snowfall } })}
                      >
                        {state.doc.snowfall ? "Snowfall on" : "Snowfall off"}
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[15px] font-medium text-mist">Music</p>
                      <MusicList
                        tracks={catalog.music}
                        value={state.doc.musicTrackId}
                        onChange={(id) => dispatch({ type: "options", options: { musicTrackId: id } })}
                        name="musicTrackId"
                      />
                    </div>
                  </div>
                </Panel>
              ) : null}

              {tab === "history" ? (
                <Panel icon={<History />} title="Saved versions" hint="last 20 saves">
                  <ol className="divide-y divide-white/6 rounded-xl border border-white/8 bg-night-850" data-testid="history-list">
                    {history.map((h) => (
                      <li key={h.version} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-[16px] text-snow">
                            Version {h.version}
                            {h.version === saved.version ? <span className="ml-2 text-sm text-gold-300">live</span> : null}
                          </p>
                          <p className="text-sm text-fog">
                            {new Date(h.savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                            {index.designs.get(h.templateId)?.name ?? h.templateId} · {h.decorationCount} decorations
                          </p>
                        </div>
                        <Button variant="outline" className="h-9 px-4 text-[15px]" aria-label={`Load version ${h.version}`} onClick={() => restore(h.version)}>
                          Load
                        </Button>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 text-sm text-fog">Loading a version puts it in the editor; nothing changes for visitors until you save.</p>
                </Panel>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
