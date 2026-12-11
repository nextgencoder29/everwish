import { cn } from "@/lib/cn";

/** Loading placeholders shaped like the content they stand in for (no layout jump). */
export function Shimmer({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-shimmer rounded-xl bg-night-800/70", className)} />;
}

export function WishBoardSkeleton() {
  return (
    <div role="status" aria-label="Loading wishes" data-testid="wishes-loading">
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i}>
            <Shimmer className="aspect-square w-full" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TopFansSkeleton() {
  return (
    <div role="status" aria-label="Loading top fans" className="space-y-2.5" data-testid="fans-loading">
      {Array.from({ length: 3 }, (_, i) => (
        <Shimmer key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

/** The whole page while the tree itself loads. */
export function PublicTreeSkeleton() {
  return (
    <div role="status" aria-label="Loading tree" data-testid="tree-loading" className="grid gap-6 lg:grid-cols-[minmax(0,440px)_1fr]">
      <div className="space-y-4">
        <Shimmer className="mx-auto h-7 w-48" />
        <Shimmer className="aspect-[3/4] w-full rounded-2xl" />
        <div className="flex gap-3">
          <Shimmer className="h-11 flex-1 rounded-full" />
          <Shimmer className="h-11 flex-1 rounded-full" />
        </div>
        <Shimmer className="h-16 w-full rounded-2xl" />
      </div>
      <div className="space-y-5">
        <Shimmer className="h-[420px] w-full rounded-2xl" />
        <Shimmer className="h-48 w-full rounded-2xl" />
      </div>
    </div>
  );
}
