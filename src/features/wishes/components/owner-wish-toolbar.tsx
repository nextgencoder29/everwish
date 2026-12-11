"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ArrowDownUp, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { OWNER_FILTERS, OWNER_SORTS, SEARCH_MAX, ownerQueryHref, type OwnerFilter, type OwnerQuery, type OwnerSort } from "../owner-query";
import type { OwnerWishSummary } from "../owner-wishes";

const COUNT: Record<OwnerFilter, keyof OwnerWishSummary> = {
  all: "total",
  visible: "visible",
  hidden: "hidden",
  pinned: "pinned",
  sealed: "sealed",
  opened: "opened",
  signed: "signed",
  anonymous: "anonymous",
};

/** Search (as you type), filter tabs with counts, and sort, all kept in the URL. */
export function OwnerWishToolbar({ basePath, query, summary }: { basePath: string; query: OwnerQuery; summary: OwnerWishSummary }) {
  const router = useRouter();
  const [text, setText] = useState(query.q);
  const [pending, startTransition] = useTransition();

  // Search as you type, a moment after the last keystroke.
  useEffect(() => {
    if (text.trim() === query.q) return;
    const timer = setTimeout(() => {
      startTransition(() => router.replace(ownerQueryHref(basePath, query, { q: text.trim() }), { scroll: false }));
    }, 350);
    return () => clearTimeout(timer);
  }, [text, query, basePath, router]);

  const go = (patch: Partial<OwnerQuery>) =>
    startTransition(() => router.replace(ownerQueryHref(basePath, query, patch), { scroll: false }));

  return (
    <div className="space-y-4" data-testid="owner-wish-toolbar">
      <div className="flex flex-col gap-3 sm:flex-row">
        <form
          role="search"
          className="flex h-12 flex-1 items-center gap-2 rounded-xl border border-white/12 bg-night-850 px-4 transition focus-within:border-gold-300 focus-within:shadow-ring-glow"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: text.trim() });
          }}
        >
          {pending ? <Loader2 className="size-5 animate-spin text-gold-300" aria-hidden /> : <Search className="size-5 text-gold-300" aria-hidden />}
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={SEARCH_MAX}
            placeholder={summary.opened > 0 ? "Search opened wishes by name or message" : "Search opens on Christmas Day"}
            aria-label="Search wishes"
            data-testid="wish-search"
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-snow outline-none placeholder:text-fog [&::-webkit-search-cancel-button]:hidden"
          />
          {text ? (
            <button type="button" onClick={() => { setText(""); go({ q: "" }); }} aria-label="Clear search" className="rounded-full p-1 text-fog hover:text-snow">
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </form>
        <label className="flex h-12 items-center gap-2 rounded-xl border border-white/12 bg-night-850 px-4 text-[15px] text-mist focus-within:border-gold-300">
          <ArrowDownUp className="size-4 text-gold-300" aria-hidden />
          <span className="sr-only">Sort wishes</span>
          <select
            value={query.sort}
            onChange={(e) => go({ sort: e.target.value as OwnerSort })}
            data-testid="wish-sort"
            className="h-full bg-transparent text-snow outline-none [color-scheme:dark]"
          >
            {OWNER_SORTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="Filter wishes" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {OWNER_FILTERS.map((f) => {
          const active = query.filter === f.id;
          return (
            <Link
              key={f.id}
              href={ownerQueryHref(basePath, query, { filter: f.id })}
              replace
              scroll={false}
              aria-current={active ? "page" : undefined}
              data-testid={`filter-${f.id}`}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] transition-colors",
                active ? "border-gold-400 bg-gold-400 font-medium text-ink-on-gold" : "border-white/12 text-mist hover:border-gold-muted hover:text-snow",
              )}
            >
              {f.label}
              <span className={cn("tabular-nums", active ? "text-ink-on-gold/70" : "text-fog")}>{summary[COUNT[f.id]] as number}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
