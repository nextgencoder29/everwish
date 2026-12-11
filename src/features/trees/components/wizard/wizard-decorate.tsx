"use client";

import { useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { Redo2, Undo2 } from "lucide-react";
import { RingButton } from "@/components/ui/button";
import type { Catalog } from "../../catalog";
import type { indexCatalog } from "../../engine/catalog-index";
import { createEditorReducer, initEditor, toConfig } from "../../engine/editor-state";
import type { TreeConfig } from "../../engine/types";
import { CustomizeWorkspace } from "../editor/customize-workspace";

type Props = {
  catalog: Catalog;
  index: ReturnType<typeof indexCatalog>;
  initialConfig: TreeConfig;
  title: string;
  username: string;
  onChange: (config: TreeConfig) => void;
  footer?: ReactNode;
};

/**
 * Step 5 of the creation wizard: the same customization workspace as the
 * editor of a published tree (drag, resize, rotate, layer, tree, background,
 * lights and music), working on the draft. Every change is reported up so the
 * wizard can save it with the draft and publish it with the tree.
 */
export function WizardDecorate({ catalog, index, initialConfig, title, username, onChange, footer }: Props) {
  const reducer = useMemo(() => createEditorReducer(index), [index]);
  const [state, dispatch] = useReducer(reducer, initialConfig, initEditor);
  const config = useMemo(() => toConfig(state.doc), [state.doc]);

  const last = useRef<string | null>(null);
  useEffect(() => {
    const key = JSON.stringify(config);
    if (key === last.current) return;
    last.current = key;
    onChange(config);
  }, [config, onChange]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-snow">Decorate your tree</h2>
          <p className="text-sm text-fog">Place each decoration where you like. You can still change everything after publishing.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <RingButton label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })}>
            <Undo2 aria-hidden />
          </RingButton>
          <RingButton label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })}>
            <Redo2 aria-hidden />
          </RingButton>
        </div>
      </div>
      <CustomizeWorkspace
        catalog={catalog}
        index={index}
        state={state}
        dispatch={dispatch}
        title={title}
        username={username}
        tabs={["decorations", "tree", "scene", "options"]}
        decorationsFooter={footer}
      />
    </div>
  );
}
