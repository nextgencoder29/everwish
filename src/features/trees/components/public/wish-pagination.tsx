"use client";

import Link, { useLinkStatus } from "next/link";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { pageHref, pageWindow } from "../../urls";

const ring =
  "inline-flex size-11 items-center justify-center rounded-full border-[1.5px] border-gold-300/80 text-gold-300 " +
  "transition-[box-shadow,opacity] hover:shadow-ring-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300 [&_svg]:size-5";

function Pending({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className="animate-spin" aria-label="Loading page" /> : <>{children}</>;
}

export function WishPagination({
  basePath,
  page,
  totalPages,
  params,
  label = "Wish pages",
}: {
  basePath: string;
  page: number;
  totalPages: number;
  /** Other search params to keep on every page link. */
  params?: Record<string, string>;
  label?: string;
}) {
  if (totalPages <= 1) return null;
  const prev = page > 1 ? page - 1 : null;
  const next = page < totalPages ? page + 1 : null;
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-2 pt-2" data-testid="wish-pagination">
      {prev ? (
        <Link href={pageHref(basePath, prev, params)} scroll={false} className={ring} aria-label="Previous page" rel="prev">
          <Pending><ArrowLeft aria-hidden /></Pending>
        </Link>
      ) : (
        <span className={cn(ring, "opacity-30")} aria-hidden><ArrowLeft /></span>
      )}

      <ol className="flex items-center gap-1">
        {pageWindow(page, totalPages).map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} className="px-1 text-fog" aria-hidden>…</li>
          ) : (
            <li key={p}>
              <Link
                href={pageHref(basePath, p, params)}
                scroll={false}
                aria-label={`Page ${p}`}
                aria-current={p === page ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-[15px] transition-colors",
                  p === page ? "bg-gold-400 font-semibold text-ink-on-gold" : "text-mist hover:text-snow",
                )}
              >
                <Pending>{p}</Pending>
              </Link>
            </li>
          ),
        )}
      </ol>

      {next ? (
        <Link href={pageHref(basePath, next, params)} scroll={false} className={ring} aria-label="Next page" rel="next">
          <Pending><ArrowRight aria-hidden /></Pending>
        </Link>
      ) : (
        <span className={cn(ring, "opacity-30")} aria-hidden><ArrowRight /></span>
      )}
    </nav>
  );
}
