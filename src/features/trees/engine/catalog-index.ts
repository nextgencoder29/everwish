import type { BackgroundAsset, DecorationAsset, TreeDesign } from "./types";

/** Id → asset lookups for rendering and editing. */
export type CatalogIndex = {
  designs: Map<string, TreeDesign>;
  backgrounds: Map<string, BackgroundAsset>;
  decorations: Map<string, DecorationAsset>;
};

export function indexCatalog(catalog: {
  templates: TreeDesign[];
  backgrounds: BackgroundAsset[];
  decorations: DecorationAsset[];
}): CatalogIndex {
  return {
    designs: new Map(catalog.templates.map((t) => [t.id, t])),
    backgrounds: new Map(catalog.backgrounds.map((b) => [b.id, b])),
    decorations: new Map(catalog.decorations.map((d) => [d.id, d])),
  };
}
