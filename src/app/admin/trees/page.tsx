import type { Metadata } from "next";
import Link from "next/link";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminAction } from "@/features/admin/components/admin-action";
import { AdminHeader, Badge, ListFilters, Table, formatDate } from "@/features/admin/components/admin-ui";
import { deleteTree, setTreeAccepting, setTreeSuspended } from "@/features/admin/actions";
import { listTrees, parseListParams, totalPages } from "@/features/admin/queries";
import { WishPagination } from "@/features/trees/components/public/wish-pagination";
import { treePath } from "@/features/trees/urls";

export const metadata: Metadata = { title: "Trees · Admin", robots: { index: false } };

const STATUSES = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "suspended", label: "Suspended" },
  { value: "reported", label: "Reported" },
] as const;

/** Tree management (admins only): close/reopen, suspend (hidden from the public), delete. */
export default function AdminTreesPage({ searchParams }: PageProps<"/admin/trees">) {
  return (
    <AdminShell section="trees" min="admin">
      {async () => {
        const { q, status, page } = parseListParams(await searchParams, STATUSES.map((s) => s.value), "all");
        const rows = await listTrees(q, status, page);
        return (
          <>
            <AdminHeader title="Trees">
              <p className="text-[15px] text-mist">{rows[0]?.total_count ?? 0} found</p>
            </AdminHeader>
            <ListFilters basePath="/admin/trees" q={q} status={status} statuses={STATUSES} placeholder="Title, link code or owner" />
            <Table head={["Tree", "Owner", "Wishes", "Reports", "Status", "Created", "Actions"]} testId="trees-table" empty={!rows.length}>
              {rows.map((t) => (
                <tr key={t.id} data-testid="tree-row" data-slug={t.slug} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={t.owner_username ? treePath(t.owner_username, t.slug) : `/t/${t.slug}`} className="text-snow underline-offset-4 hover:underline">
                      {t.title}
                    </Link>
                    <p className="text-[13px] text-fog">{t.slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-snow">{t.owner_name}</p>
                    <p className="text-[13px] text-fog">{t.owner_username ? `@${t.owner_username}` : t.owner_email ?? "—"}</p>
                  </td>
                  <td className="px-4 py-3 text-snow tabular-nums">{t.wishes}</td>
                  <td className="px-4 py-3">{t.open_reports ? <Badge tone="danger">{t.open_reports} open</Badge> : <span className="text-fog">0</span>}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {t.suspended_at ? <Badge tone="danger">Suspended</Badge> : t.accepting_wishes ? <Badge tone="ok">Open</Badge> : <Badge>Closed</Badge>}
                      {t.leaderboard_visibility !== "public" ? <Badge>Top Fans: {t.leaderboard_visibility}</Badge> : null}
                    </div>
                    {t.suspended_reason ? <p className="mt-1 text-[12px] text-fog">{t.suspended_reason}</p> : null}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-mist">{formatDate(t.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {t.suspended_at ? (
                        <AdminAction action={setTreeSuspended.bind(null, t.id, false)} label="Restore" tone="gold" testId="tree-restore" />
                      ) : (
                        <>
                          <AdminAction
                            action={setTreeAccepting.bind(null, t.id, !t.accepting_wishes)}
                            label={t.accepting_wishes ? "Close to wishes" : "Reopen"}
                            testId="tree-accepting"
                          />
                          <AdminAction
                            action={setTreeSuspended.bind(null, t.id, true)}
                            label="Suspend"
                            confirm="The tree disappears for visitors and stops taking wishes. The owner is told."
                            reasonLabel="Reason (shown to the owner)"
                            tone="danger"
                            testId="tree-suspend"
                          />
                        </>
                      )}
                      <AdminAction
                        action={deleteTree.bind(null, t.id)}
                        label="Delete"
                        confirm="This deletes the tree and every wish on it for good. The owner is told."
                        reasonLabel="Reason (shown to the owner)"
                        tone="danger"
                        testId="tree-delete"
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <WishPagination basePath="/admin/trees" page={page} totalPages={totalPages(rows)} params={{ ...(q ? { q } : {}), status }} label="Tree pages" />
          </>
        );
      }}
    </AdminShell>
  );
}
