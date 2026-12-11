"use client";

import { catchError, type ErrorInfo } from "next/error";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Error state for one section of the public tree page (wishes, top fans …).
 * If a section fails, the rest of the tree still shows, and the visitor can retry.
 */
function SectionError({ what }: { what: string }, { retry }: ErrorInfo) {
  return (
    <div role="alert" data-testid="section-error" className="flex flex-col items-center gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-6 text-center">
      <TriangleAlert className="size-6 text-danger" aria-hidden />
      <p className="text-[15px] text-mist">We couldn&apos;t load the {what}. Check your connection and try again.</p>
      <Button variant="outline" className="h-9 px-4 text-[15px]" icon={<RotateCcw className="size-4" />} onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}

export const SectionBoundary = catchError(SectionError);
