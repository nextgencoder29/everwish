import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminAction } from "@/features/admin/components/admin-action";
import { AdminHeader, Badge, ListFilters, Table, formatDate } from "@/features/admin/components/admin-ui";
import { setWishStatus } from "@/features/admin/actions";
import { listWishes, parseListParams, totalPages } from "@/features/admin/queries";
import { WishPagination } from "@/features/trees/components/public/wish-pagination";
import { treePath } from "@/features/trees/urls";

export const metadata: Metadata = { title: "Wishes · Admin", robots: { index: false } };

const FILTERS = [
  { value: "reported", label: "Reported" },
  { value: "all", label: "All" },
  { value: "visible", label: "Visible" },
  { value: "hidden", label: "Hidden" },
  { value: "removed", label: "Removed" },
] as const;

const TONE = { visible: "ok", hidden: "neutral", removed: "danger" } as const;

/**
 * Wish moderation. Messages are private: staff only see the text of a wish
 * someone reported (the database enforces it), and the signed name only once
 * the wish has opened or was reported.
 */
export default function AdminWishesPage({ searchParams }: PageProps<"/admin/wishes">) {
  return (
    <AdminShell section="wishes">
      {async () => {
        const { q, status, page } = parseListParams(await searchParams, FILTERS.map((f) => f.value), "reported");
        const rows = await listWishes(status, q, page);
        return (
          <>
            <AdminHeader title="Wishes">
              <p className="text-[15px] text-mist">{rows[0]?.total_count ?? 0} found</p>
            </AdminHeader>
            <ListFilters basePath="/admin/wishes" q={q} status={status} statuses={FILTERS} placeholder="Tree, owner or signed name" />
            <Table head={["Wish", "Tree", "Reports", "Status", "Written", "Actions"]} testId="wishes-table" empty={!rows.length}>
              {rows.map((w) => (
                <tr key={w.id} data-testid="wish-row" className="align-top">
                  <td className="max-w-md px-4 py-3">
                    {w.message !== null ? (
                      <p className="break-words whitespace-pre-wrap text-snow" data-testid="admin-wish-message">
                        {w.message}
                      </p>
                    ) : (
                      <p className="flex items-center gap-1.5 text-fog">
                        <Lock className="size-3.5" aria-hidden /> Private (not reported)
                      </p>
                    )}
                    <p className="mt-1 text-[13px] text-fog">
                      {w.identity_mode === "signed" ? `Signed: ${w.display_name ?? "sealed until Christmas"}` : w.identity_mode === "guess" ? "Guess who" : "Anonymous"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={w.owner_username ? treePath(w.owner_username, w.tree_slug) : `/t/${w.tree_slug}`} className="text-snow underline-offset-4 hover:underline">
                      {w.tree_title}
                    </Link>
                    <p className="text-[13px] text-fog">{w.owner_username ? `@${w.owner_username}` : w.tree_slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    {w.reports ? <Badge tone={w.open_reports ? "danger" : "neutral"}>{w.open_reports ? `${w.open_reports} open` : `${w.reports} closed`}</Badge> : <span className="text-fog">0</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={TONE[w.status]}>{w.status}</Badge>
                    <p className="mt-1 text-[12px] text-fog">{w.is_unlocked ? "Opened" : "Sealed"}</p>
                  </td>
                  <td className="px-4 py-3 text-[13px] text-mist">{formatDate(w.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {w.status !== "visible" ? <AdminAction action={setWishStatus.bind(null, w.id, "visible")} label="Show" tone="gold" testId="wish-show" /> : null}
                      {w.status === "visible" ? (
                        <AdminAction action={setWishStatus.bind(null, w.id, "hidden")} label="Hide" confirm="Hidden from the tree. Its owner can show it again; remove it to take it down for good." reasonLabel="Reason" testId="wish-hide" />
                      ) : null}
                      {w.status !== "removed" ? (
                        <AdminAction action={setWishStatus.bind(null, w.id, "removed")} label="Remove" confirm="Removes the wish from the tree for good." reasonLabel="Reason" tone="danger" testId="wish-remove" />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <WishPagination basePath="/admin/wishes" page={page} totalPages={totalPages(rows)} params={{ ...(q ? { q } : {}), status }} label="Wish pages" />
          </>
        );
      }}
    </AdminShell>
  );
}
