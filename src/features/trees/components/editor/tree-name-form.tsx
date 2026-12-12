"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { TextField } from "@/components/ui/text-field";
import { renameTree } from "../../settings-actions";

type Name = { title: string; ownerName: string };

/**
 * The editor's "Name" tab: change a published tree's title and the name shown
 * on it. Saved on its own (not with the decorations), and the link stays the same.
 */
export function TreeNameForm({ slug, initial, onSaved }: { slug: string; initial: Name; onSaved: (name: Name) => void }) {
  const [saved, setSaved] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [ownerName, setOwnerName] = useState(initial.ownerName);
  const [status, setStatus] = useState<{ kind: "idle" | "saved" } | { kind: "error"; message: string }>({ kind: "idle" });
  const [pending, start] = useTransition();
  const changed = title.trim() !== saved.title || ownerName.trim() !== saved.ownerName;

  function save() {
    setStatus({ kind: "idle" });
    start(async () => {
      const next = { title: title.trim(), ownerName: ownerName.trim() };
      const result = await renameTree({ slug, ...next }).catch(() => ({ ok: false as const, message: "We couldn't reach the server. Try again." }));
      if (!result.ok) return setStatus({ kind: "error", message: result.message });
      setSaved(next);
      setTitle(next.title);
      setOwnerName(next.ownerName);
      setStatus({ kind: "saved" });
      onSaved(next);
    });
  }

  return (
    <Panel icon={<PenLine />} title="Tree name">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed && !pending) save();
        }}
      >
        <TextField
          id="rename-title"
          label="Tree title"
          value={title}
          maxLength={40}
          onChange={(e) => {
            setTitle(e.target.value);
            setStatus({ kind: "idle" });
          }}
          data-testid="rename-title"
        />
        <TextField
          id="rename-owner"
          label="Name on your tree"
          value={ownerName}
          maxLength={30}
          onChange={(e) => {
            setOwnerName(e.target.value);
            setStatus({ kind: "idle" });
          }}
          data-testid="rename-owner"
        />
        <p className="text-sm text-fog">Your link stays the same, and every wish stays on the tree.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            className="h-10 px-4 text-[15px]"
            icon={pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            disabled={!changed || pending || !title.trim() || !ownerName.trim()}
            data-testid="rename-save"
          >
            {pending ? "Saving…" : "Save name"}
          </Button>
          {status.kind === "saved" ? (
            <p role="status" className="text-sm text-ok" data-testid="rename-saved">
              Saved. Visitors see the new name now.
            </p>
          ) : status.kind === "error" ? (
            <p role="alert" className="text-sm text-danger">
              {status.message}
            </p>
          ) : null}
        </div>
      </form>
    </Panel>
  );
}
