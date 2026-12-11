"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import { Button, RingButton } from "@/components/ui/button";
import { deleteMyTree } from "../../settings-actions";

/**
 * "Delete this tree": a confirmation dialog that spells out what goes with it
 * and asks the owner to type "delete", so a tree full of wishes is never lost
 * to a stray tap.
 */
export function DeleteTree({ slug, title, wishCount }: { slug: string; title: string; wishCount: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = typed.trim().toLowerCase() === "delete";
  const wishes = `${wishCount} ${wishCount === 1 ? "wish" : "wishes"}`;
  // "…its decorations and the 1 wish on it" / "…and all 12 wishes on it" / no wishes: nothing to add
  const onIt = wishCount === 0 ? "" : wishCount === 1 ? " and the 1 wish on it" : ` and all ${wishes} on it`;

  function close() {
    dialog.current?.close();
    setTyped("");
    setError(null);
  }

  function confirm() {
    setError(null);
    start(async () => {
      // On success the action sends the owner to My Trees; it only returns on failure.
      const result = await deleteMyTree(slug, typed).catch(() => ({ ok: false as const, message: "We couldn't reach the server. Try again." }));
      if (result && !result.ok) setError(result.message);
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-[15px] text-mist">
        Deleting removes this tree, its link and everything on it{wishCount ? `, including its ${wishes}` : ""}. It can&apos;t be undone. It also frees a place, as each
        account can have up to 10 trees.
      </p>
      <Button
        variant="outline"
        className="h-10 border-danger/50 px-4 text-[15px] text-danger [&_svg]:text-danger"
        icon={<Trash2 className="size-4" />}
        onClick={() => dialog.current?.showModal()}
        data-testid="delete-tree-open"
      >
        Delete this tree
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby="delete-tree-title"
        data-testid="delete-tree-dialog"
        onClose={() => setTyped("")}
        onClick={(e) => e.target === dialog.current && !pending && close()}
        className="m-auto w-[min(92vw,420px)] bg-transparent p-0 backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm"
      >
        <form
          className="space-y-4 rounded-2xl border border-line bg-night-900 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !pending) confirm();
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="delete-tree-title" className="text-[20px] font-semibold text-snow">
              Delete &ldquo;{title}&rdquo;?
            </h2>
            <RingButton label="Close" size="sm" onClick={close} disabled={pending}>
              <X aria-hidden />
            </RingButton>
          </div>
          <p className="text-[15px] text-mist">
            The tree, its link, its decorations{onIt} will be deleted for good. People who open the link will find nothing there.
          </p>
          <label className="block space-y-1.5">
            <span className="text-[14px] text-fog">
              Type <span className="font-semibold text-snow">delete</span> to confirm
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              data-testid="delete-tree-confirm"
              className="h-11 w-full rounded-xl border border-line bg-white px-3 text-[16px] text-snow outline-none focus:border-gold-300"
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-10 px-4 text-[15px]" onClick={close} disabled={pending}>
              Keep my tree
            </Button>
            <Button
              type="submit"
              className="h-10 px-4 text-[15px]"
              icon={pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              disabled={!ready || pending}
              data-testid="delete-tree-submit"
            >
              {pending ? "Deleting…" : "Delete forever"}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
