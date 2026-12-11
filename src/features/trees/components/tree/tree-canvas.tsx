import Image from "next/image";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";
import type { CatalogIndex } from "../../engine/catalog-index";
import { DEFAULT_GEOMETRY } from "../../engine/config";
import type { DecorationAsset, Layer, Placement, TreeConfig } from "../../engine/types";
import { Ornament } from "./ornament";
import { Snowfall } from "./snowfall";
import { TreeIllustration } from "./tree-illustration";
import { TreeLights } from "./tree-lights";

type RenderablePlacement = Placement & { uid?: string };

export type TreeCanvasProps = {
  /** The tree's look: design, background, options and placed decorations. */
  config: TreeConfig;
  catalog: CatalogIndex;
  title: string;
  username?: string | null;
  size?: "card" | "full";
  className?: string;
  /** Editor hook: render a placement interactively instead of as a plain ornament. */
  renderPlacement?: (placement: RenderablePlacement, asset: DecorationAsset) => ReactNode;
  /** Received wishes hanging on the tree (interactive, above the decorations). */
  wishLayer?: ReactNode;
  /** Editor hook: extra content on the tree stage (placement guides …). */
  stageOverlay?: ReactNode;
  stageRef?: Ref<HTMLDivElement>;
  onStagePointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
};

/**
 * Renders any tree from its configuration. Nothing here knows about a specific
 * design: the illustration, its proportions, where lights sit and where
 * decorations may go all come from the catalog data. Server- and client-safe
 * (no hooks), so the public page, the wizard preview and the editor all use it.
 *
 * Layers, back to front: background · decorations behind the tree · tree ·
 * lights · decorations in front · snowfall.
 */
export function TreeCanvas({
  config,
  catalog,
  title,
  username,
  size = "card",
  className,
  renderPlacement,
  wishLayer,
  stageOverlay,
  stageRef,
  onStagePointerDown,
}: TreeCanvasProps) {
  const design = catalog.designs.get(config.templateId);
  const background = catalog.backgrounds.get(config.backgroundId);
  const geometry = design?.geometry ?? DEFAULT_GEOMETRY;

  const layer = (which: Layer) =>
    (config.decorations as RenderablePlacement[])
      .filter((p) => p.layer === which)
      .map((p, i) => {
        const asset = catalog.decorations.get(p.decorationId);
        if (!asset) return null; // retired decoration: skip rather than break the tree
        return renderPlacement ? (
          renderPlacement(p, asset)
        ) : (
          <Ornament key={p.uid ?? `${which}-${i}`} decoration={asset} placement={p} />
        );
      });

  return (
    <div
      data-testid="tree-scene"
      data-template={config.templateId}
      data-background={config.backgroundId}
      data-lights={config.lightsEnabled ? config.lightStyle : "off"}
      className={cn("relative isolate aspect-[9/14] w-full overflow-hidden rounded-2xl border border-line bg-night-900", className)}
    >
      {background ? (
        // The scene is portrait (9:14) and the backgrounds are landscape (16:9): filling the
        // height draws the image about 2.8 × as wide as the scene, so ask for that width.
        <Image src={background.image} alt="" fill sizes="(min-width: 1024px) 1330px, 277vw" className="-z-10 object-cover" priority />
      ) : null}
      <div className="absolute inset-x-0 top-0 -z-10 h-1/3 bg-gradient-to-b from-night-950/80 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-1/4 bg-gradient-to-t from-night-950/70 to-transparent" />

      <div className={cn("relative z-20 px-5 text-center", size === "full" ? "pt-8" : "pt-5")}>
        <p data-testid="scene-title" className={cn("leading-tight font-semibold text-snow drop-shadow", size === "full" ? "text-3xl" : "text-2xl")}>
          {title || "Your tree"}
        </p>
        {username ? <p className="mt-1 text-sm text-mist">by @{username}</p> : null}
      </div>

      <div
        ref={stageRef}
        data-testid="tree-stage"
        onPointerDown={onStagePointerDown}
        className="absolute inset-x-0 bottom-[6%] z-10 mx-auto w-[74%]"
        style={{ aspectRatio: geometry.aspect }}
      >
        <div className="absolute inset-0 z-0">{layer("back")}</div>
        {design ? (
          <div className="absolute inset-0 z-10">
            <TreeIllustration design={design} glowing={config.lightsEnabled} />
          </div>
        ) : (
          <div className="absolute inset-0 z-10 flex items-end justify-center pb-6 text-sm text-mist">Choose a tree</div>
        )}
        {design && config.lightsEnabled ? (
          <div className="absolute inset-0 z-20">
            <TreeLights points={geometry.lights} style={config.lightStyle} />
          </div>
        ) : null}
        <div className="absolute inset-0 z-30">{layer("front")}</div>
        {wishLayer ? <div className="absolute inset-0 z-[35]" data-testid="wish-layer">{wishLayer}</div> : null}
        {stageOverlay ? <div className="pointer-events-none absolute inset-0 z-40">{stageOverlay}</div> : null}
      </div>

      {config.snowfall ? <Snowfall /> : null}
    </div>
  );
}
