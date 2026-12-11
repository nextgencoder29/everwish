import type { Metadata } from "next";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminAction, RoleSelect } from "@/features/admin/components/admin-action";
import { AdminHeader, Badge, ListFilters, Table, formatDate } from "@/features/admin/components/admin-ui";
import { deleteUser, removeUserWishes, setUserRole, setUserSuspended } from "@/features/admin/actions";
import { listUsers, parseListParams, totalPages } from "@/features/admin/queries";
import { WishPagination } from "@/features/trees/components/public/wish-pagination";

export const metadata: Metadata = { title: "Users · Admin", robots: { index: false } };

const STATUSES = [
  { value: "all", label: "All" },
  { value: "registered", label: "Registered" },
  { value: "guests", label: "Guests" },
  { value: "staff", label: "Staff" },
  { value: "suspended", label: "Suspended" },
] as const;

/** User management (admins only): roles, suspension, removing wishes, deleting accounts. */
export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <AdminShell section="users" min="admin">
      {async ({ userId }) => {
        const { q, status, page } = parseListParams(await searchParams, STATUSES.map((s) => s.value), "all");
        const rows = await listUsers(q, status, page);
        return (
          <>
            <AdminHeader title="Users">
              <p className="text-[15px] text-mist">{rows[0]?.total_count ?? 0} found</p>
            </AdminHeader>
            <ListFilters basePath="/admin/users" q={q} status={status} statuses={STATUSES} placeholder="Name, username or email" />
            <Table head={["Account", "Role", "Trees", "Wishes", "Reported", "Joined / last seen", "Actions"]} testId="users-table" empty={!rows.length}>
              {rows.map((u) => {
                const self = u.id === userId;
                return (
                  <tr key={u.id} data-testid="user-row" data-email={u.email ?? ""} className="align-top">
                    <td className="px-4 py-3">
                      <p className="text-snow">{u.display_name || (u.is_anonymous ? "Guest" : "—")}</p>
                      <p className="text-[13px] text-fog">
                        {u.username ? `@${u.username} · ` : ""}
                        {u.email ?? "no email"}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {u.is_anonymous ? <Badge>Guest</Badge> : null}
                        {u.suspended_at ? <Badge tone="danger">Suspended{u.suspended_reason ? `: ${u.suspended_reason}` : ""}</Badge> : null}
                        {self ? <Badge tone="gold">You</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.is_anonymous ? <span className="text-fog">—</span> : <RoleSelect value={u.role} action={setUserRole.bind(null, u.id)} disabled={self} />}
                    </td>
                    <td className="px-4 py-3 text-snow tabular-nums">{u.tree_count}</td>
                    <td className="px-4 py-3 text-snow tabular-nums">{u.wish_count}</td>
                    <td className="px-4 py-3 tabular-nums">{u.reported_count ? <Badge tone="danger">{u.reported_count}</Badge> : <span className="text-fog">0</span>}</td>
                    <td className="px-4 py-3 text-[13px] text-mist">
                      {formatDate(u.created_at)}
                      <br />
                      <span className="text-fog">{u.last_sign_in_at ? formatDate(u.last_sign_in_at) : "never signed in"}</span>
                    </td>
                    <td className="px-4 py-3">
                      {self || u.role === "admin" ? (
                        <span className="text-[13px] text-fog">{self ? "Your account" : "Change the role first"}</span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {u.suspended_at ? (
                            <AdminAction action={setUserSuspended.bind(null, u.id, false)} label="Lift suspension" tone="gold" testId="user-unsuspend" />
                          ) : (
                            <AdminAction
                              action={setUserSuspended.bind(null, u.id, true)}
                              label="Suspend"
                              confirm="They won't be able to write wishes or create trees."
                              reasonLabel="Reason (saved in the audit log)"
                              tone="danger"
                              testId="user-suspend"
                            />
                          )}
                          {u.wish_count > 0 ? (
                            <AdminAction
                              action={removeUserWishes.bind(null, u.id)}
                              label="Remove wishes"
                              confirm="Every wish they wrote is removed from all trees."
                              reasonLabel="Reason"
                              tone="danger"
                              testId="user-remove-wishes"
                            />
                          ) : null}
                          <AdminAction
                            action={deleteUser.bind(null, u.id)}
                            label="Delete account"
                            confirm="This deletes the account, its trees and its wishes for good."
                            tone="danger"
                            testId="user-delete"
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <WishPagination basePath="/admin/users" page={page} totalPages={totalPages(rows)} params={{ ...(q ? { q } : {}), status }} label="User pages" />
          </>
        );
      }}
    </AdminShell>
  );
}
