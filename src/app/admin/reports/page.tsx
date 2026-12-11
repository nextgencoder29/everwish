import type { Metadata } from "next";
import Link from "next/link";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminAction } from "@/features/admin/components/admin-action";
import { AdminHeader, Badge, ListFilters, Table, formatDate } from "@/features/admin/components/admin-ui";
import { resolveReport } from "@/features/admin/actions";
import { listReports, parseListParams, totalPages } from "@/features/admin/queries";
import { REPORT_REASONS } from "@/features/wishes/report-reasons";
import { WishPagination } from "@/features/trees/components/public/wish-pagination";
import { treePath } from "@/features/trees/urls";

export const metadata: Metadata = { title: "Reports · Admin", robots: { index: false } };

const STATUSES = [
  { value: "active", label: "Needs review" },
  { value: "open", label: "New" },
  { value: "reviewing", label: "In review" },
  { value: "actioned", label: "Actioned" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
] as const;

const REASON = Object.fromEntries(REPORT_REASONS.map((r) => [r.value, r.label]));
const STATUS_TONE = { open: "danger", reviewing: "gold", actioned: "ok", dismissed: "neutral" } as const;

/** Reported content: the wish, why it was reported, and what to do. The reporter is told the outcome. */
export default function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <AdminShell section="reports">
      {async () => {
        const { status, page } = parseListParams(await searchParams, STATUSES.map((s) => s.value), "active");
        const rows = await listReports(status, page);
        return (
          <>
            <AdminHeader title="Reported content">
              <p className="text-[15px] text-mist">{rows[0]?.total_count ?? 0} reports</p>
            </AdminHeader>
            <ListFilters basePath="/admin/reports" status={status} statuses={STATUSES} search={false} />
            <Table head={["Reported wish", "Reason", "Tree", "Status", "Reported", "Actions"]} testId="reports-table" empty={!rows.length}>
              {rows.map((r) => {
                const open = r.status === "open" || r.status === "reviewing";
                return (
                  <tr key={r.id} data-testid="report-row" className="align-top">
                    <td className="max-w-md px-4 py-3">
                      <p className="break-words whitespace-pre-wrap text-snow" data-testid="report-wish-message">
                        {r.wish_message}
                      </p>
                      <p className="mt-1 text-[13px] text-fog">
                        {r.wish_identity === "signed" ? `Signed: ${r.wish_display_name ?? "—"}` : "Unsigned"} · wish is {r.wish_status}
                        {r.reports_on_wish > 1 ? ` · ${r.reports_on_wish} reports` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-snow">{REASON[r.reason] ?? r.reason}</p>
                      {r.details ? <p className="mt-1 text-[13px] text-mist">“{r.details}”</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={r.owner_username ? treePath(r.owner_username, r.tree_slug) : `/t/${r.tree_slug}`} className="text-snow underline-offset-4 hover:underline">
                        {r.tree_title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                      {r.reviewer_name ? <p className="mt-1 text-[12px] text-fog">by {r.reviewer_name}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-[13px] text-mist">{formatDate(r.created_at)}</td>
                    <td className="px-4 py-3">
                      {open ? (
                        <div className="flex flex-wrap gap-2">
                          {r.status === "open" ? <AdminAction action={resolveReport.bind(null, r.id, "reviewing")} label="Take it" testId="report-review" /> : null}
                          <AdminAction action={resolveReport.bind(null, r.id, "dismiss")} label="Dismiss" confirm="Keep the wish; the reporter is told it stays." reasonLabel="Note (audit log)" testId="report-dismiss" />
                          <AdminAction action={resolveReport.bind(null, r.id, "hide")} label="Hide wish" confirm="Hide the wish and close the report." reasonLabel="Note (audit log)" testId="report-hide" />
                          <AdminAction
                            action={resolveReport.bind(null, r.id, "remove")}
                            label="Remove wish"
                            confirm="Remove the wish for good and close every report on it."
                            reasonLabel="Note (audit log)"
                            tone="danger"
                            testId="report-remove"
                          />
                        </div>
                      ) : (
                        <span className="text-[13px] text-fog">Closed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <WishPagination basePath="/admin/reports" page={page} totalPages={totalPages(rows)} params={{ status }} label="Report pages" />
          </>
        );
      }}
    </AdminShell>
  );
}
