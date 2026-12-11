import Link from "next/link";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

/** Building blocks shared by the admin pages, in the asset sheet's night-and-gold style. */

export function AdminHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-[28px] leading-tight font-semibold text-snow" data-testid="admin-heading">
        {title}
      </h1>
      {children}
    </header>
  );
}

export function StatTile({ label, value, sub, testId }: { label: string; value: number; sub?: string; testId?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-night-900/90 p-4" data-testid={testId}>
      <p className="text-[13px] tracking-wide text-fog uppercase">{label}</p>
      <p className="text-[30px] leading-tight font-semibold text-snow tabular-nums" data-testid={testId ? `${testId}-value` : undefined}>
        {value.toLocaleString("en-US")}
      </p>
      {sub ? <p className="text-[13px] text-mist">{sub}</p> : null}
    </div>
  );
}

/** GET search + status filter (works without JavaScript; the URL is the state). */
export function ListFilters({
  basePath,
  q,
  status,
  statuses,
  placeholder = "Search",
  search = true,
}: {
  basePath: string;
  q?: string;
  status: string;
  statuses: ReadonlyArray<{ value: string; label: string }>;
  placeholder?: string;
  search?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {search ? (
      <form action={basePath} className="flex min-w-60 flex-1 items-center gap-2" role="search">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <label className="relative flex-1">
          <span className="sr-only">{placeholder}</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog" aria-hidden />
          <input
            name="q"
            defaultValue={q}
            placeholder={placeholder}
            className="h-10 w-full rounded-full border border-white/15 bg-night-850 pr-4 pl-9 text-[15px] text-snow placeholder:text-fog focus:border-gold-300 focus:outline-none"
            data-testid="admin-search"
          />
        </label>
        <button type="submit" className="h-10 rounded-full border border-white/15 px-4 text-[15px] text-snow hover:border-gold-muted">
          Search
        </button>
      </form>
      ) : null}
      <nav aria-label="Filter" className="flex flex-wrap gap-1.5">
        {statuses.map((s) => {
          const params = new URLSearchParams();
          if (q) params.set("q", q);
          params.set("status", s.value);
          return (
            <Link
              key={s.value}
              href={`${basePath}?${params}`}
              aria-current={status === s.value ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-[14px]",
                status === s.value ? "border-gold-300 bg-night-850 text-snow" : "border-white/10 text-mist hover:text-snow",
              )}
              data-testid={`filter-${s.value}`}
            >
              {s.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function Table({ head, children, testId, empty }: { head: string[]; children: ReactNode; testId?: string; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-night-900/90">
      <table className="w-full min-w-[720px] text-left text-[14px]" data-testid={testId}>
        <thead className="border-b border-line text-[12px] tracking-wide text-fog uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {empty ? (
            <tr>
              <td colSpan={head.length} className="px-4 py-10 text-center text-[15px] text-mist">
                Nothing here.
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

const TONE = {
  neutral: "border-white/15 text-mist",
  gold: "border-gold-muted text-gold-100",
  danger: "border-danger/50 text-danger",
  ok: "border-ok/40 text-ok",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[12px] whitespace-nowrap", TONE[tone])}>{children}</span>;
}

export const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "—";
