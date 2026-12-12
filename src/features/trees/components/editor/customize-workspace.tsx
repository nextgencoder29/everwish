"use client";

import Image from "next/image";
import { useRef, useState, type Dispatch, type ReactNode } from "react";
import { Gift, History, Image as ImageIcon, Lightbulb, PenLine, Snowflake, Sparkles, TreePine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { Catalog } from "../../catalog";
import type { indexCatalog } from "../../engine/catalog-index";
import { LIGHT_STYLES, LIMITS } from "../../engine/config";
import type { EditorAction, EditorState } from "../../engine/editor-state";
import { TreeCanvas } from "../tree/tree-canvas";
import { BackgroundTile, MusicList, TreeTile } from "../wizard/pickers";
import { EditablePlacement } from "./editable-placement";
import { PlacementInspector } from "./placement-inspector";

export type CustomizeTab = "decorations" | "tree" | "scene" | "options" | "name" | "history";
const TAB_INFO: Record<CustomizeTab, { label: string; icon: ReactNode }> = {
  decorations: { label: "Decorations", icon: <Gift className="size-4" /> },
  tree: { label: "Tree", icon: <TreePine className="size-4" /> },
  name: { label: "Name", icon: <PenLine className="size-4" /> },
  scene: { label: "Background", icon: <ImageIcon className="size-4" /> },
  options: { label: "Lights & music", icon: <Lightbulb className="size-4" /> },
  history: { label: "History", icon: <History className="size-4" /> },
};

type Props = {
  catalog: Catalog;
  index: ReturnType<typeof indexCatalog>;
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  title: string;
  username: string | null;
  tabs: CustomizeTab[];
  /** Content of tabs this component doesn't draw itself (the editor's History). */
  renderTab?: (tab: CustomizeTab) => ReactNode;
  /** Shown under the decorations grid (e.g. a validation message). */
  decorationsFooter?: ReactNode;
};

/**
 * The customization workspace: the tree you drag decorations on, the inspector
 * for the selected one, and the tabs for decorations, tree design, background,
 * lights and music. Used by the editor of a published tree and by step 5 of the
 * creation wizard, so both work exactly the same.
 */
export function CustomizeWorkspace({ catalog, index, state, dispatch, title, username, tabs, renderTab, decorationsFooter }: Props) {
  const [tab, setTab] = useState<CustomizeTab>(tabs[0]);
  const [treeTab, setTreeTab] = useState<"classic" | "themed">(index.designs.get(state.doc.templateId)?.category ?? "classic");
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const selected = state.doc.decorations.find((p) => p.uid === state.selected) ?? null;
  const selectedAsset = selected ? index.decorations.get(selected.decorationId) : undefined;
  const geometry = index.designs.get(state.doc.templateId)?.geometry;
  const count = state.doc.decorations.length;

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

  return (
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
          {tabs.map((id) => (
            <Button
              key={id}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              variant="outline"
              className="h-10 px-4 text-[15px] aria-selected:border-gold-300 aria-selected:shadow-ring-glow"
              icon={TAB_INFO[id].icon}
              onClick={() => setTab(id)}
            >
              {TAB_INFO[id].label}
            </Button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "decorations" ? (
            <Panel icon={<Gift />} title="Add decorations" hint={<span data-testid="decoration-total">{count}/{LIMITS.maxDecorations}</span>}>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
                {catalog.decorations.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-label={d.kind === "topper" ? `Add ${d.name} topper` : `Add ${d.name}`}
                    title={d.kind === "topper" ? `${d.name} (topper)` : d.name}
                    disabled={count >= LIMITS.maxDecorations && d.kind !== "topper"}
                    onClick={() => dispatch({ type: "add", decorationId: d.id })}
                    className="relative flex aspect-square items-center justify-center rounded-xl border border-line bg-night-850 p-2 transition hover:border-gold-muted focus-visible:outline-2 focus-visible:outline-gold-300 disabled:cursor-not-allowed disabled:opacity-40"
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
              {decorationsFooter}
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

          {tab === "name" || tab === "history" ? renderTab?.(tab) : null}
        </div>
      </div>
    </div>
  );
}
