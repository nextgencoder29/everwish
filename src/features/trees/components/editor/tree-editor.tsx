"use client";

import { BrandMark } from "@/components/brand/brand-mark";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useState, useTransition } from "react";
import {
  ArrowLeft,
  CloudCheck,
  Eye,
  EyeOff,
  History,
  Loader2,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from "lucide-react";
import { Button, RingButton } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import type { Catalog } from "../../catalog";
import { indexCatalog } from "../../engine/catalog-index";
import { sameConfig } from "../../engine/config";
import { createEditorReducer, initEditor, toConfig } from "../../engine/editor-state";
import type { TreeConfig } from "../../engine/types";
import { loadCurrent, loadVersion, saveCustomization, type HistoryEntry } from "../../customization-actions";
import { TreeCanvas } from "../tree/tree-canvas";
import { CustomizeWorkspace } from "./customize-workspace";
import { TreeNameForm } from "./tree-name-form";
import { treePath } from "../../urls";

type Props = {
  slug: string;
  title: string;
  ownerName: string;
  username: string | null;
  catalog: Catalog;
  initialConfig: TreeConfig;
  initialVersion: number;
  initialHistory: HistoryEntry[];
};

type Notice = { kind: "info" | "error" | "conflict"; text: string } | null;

export function TreeEditor({ slug, title: initialTitle, ownerName: initialOwnerName, username, catalog, initialConfig, initialVersion, initialHistory }: Props) {
  const index = useMemo(() => indexCatalog(catalog), [catalog]);
  const reducer = useMemo(() => createEditorReducer(index), [index]);
  const [state, dispatch] = useReducer(reducer, initialConfig, initEditor);

  const [saved, setSaved] = useState({ config: toConfig(initEditor(initialConfig).doc), version: initialVersion });
  const [history, setHistory] = useState(initialHistory);
  const [name, setName] = useState({ title: initialTitle, ownerName: initialOwnerName });
  const title = name.title;
  const [previewing, setPreviewing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, startSaving] = useTransition();

  const config = useMemo(() => toConfig(state.doc), [state.doc]);
  const dirty = !sameConfig(config, saved.config);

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
        <BrandMark size="sm" className="ml-2 hidden sm:inline-flex" />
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
        <CustomizeWorkspace
          catalog={catalog}
          index={index}
          state={state}
          dispatch={dispatch}
          title={title}
          username={username}
          tabs={["decorations", "tree", "scene", "options", "name", "history"]}
          renderTab={(tab) =>
            tab === "name" ? (
              <TreeNameForm slug={slug} initial={name} onSaved={setName} />
            ) : (
            <Panel icon={<History />} title="Saved versions" hint="last 20 saves">
                  <ol className="divide-y divide-line rounded-xl border border-line bg-night-850" data-testid="history-list">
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
            )
          }
        />
      )}
    </div>
  );
}
