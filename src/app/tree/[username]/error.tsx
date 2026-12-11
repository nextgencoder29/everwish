"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";

/** The tree couldn't be loaded at all (server or network trouble). */
export default function TreeError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <Panel className="text-center">
        <div role="alert" className="flex flex-col items-center gap-3 py-4" data-testid="tree-error">
          <TriangleAlert className="size-10 text-danger" aria-hidden />
          <h1 className="text-[26px] font-semibold text-snow">This tree didn&apos;t load</h1>
          <p className="text-[16px] text-mist">Something went wrong on our side or with the connection. Your wishes are safe.</p>
          <div className="mt-2 flex gap-3">
            <Button icon={<RotateCcw className="size-5" />} onClick={() => retry()}>
              Try again
            </Button>
            <ButtonLink href="/" variant="outline">
              Home
            </ButtonLink>
          </div>
        </div>
      </Panel>
    </main>
  );
}
