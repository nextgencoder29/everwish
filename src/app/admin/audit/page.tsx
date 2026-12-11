import type { Metadata } from "next";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminHeader, Badge, Table, formatDate } from "@/features/admin/components/admin-ui";
import { describeAdminAction } from "@/features/admin/describe";
import { getRecentActions } from "@/features/admin/queries";

export const metadata: Metadata = { title: "Audit log · Admin", robots: { index: false } };

/** Every staff action, newest first. Admins see everyone's; moderators see their own. */
export default function AdminAuditPage() {
  return (
    <AdminShell section="audit">
      {async ({ role }) => {
        const rows = await getRecentActions(200);
        return (
          <>
            <AdminHeader title="Audit log">
              <p className="text-[15px] text-mist">{role === "admin" ? "All staff actions" : "Your actions"}</p>
            </AdminHeader>
            <Table head={["When", "Who", "Role", "What", "Target"]} testId="audit-table" empty={!rows.length}>
              {rows.map((a) => (
                <tr key={a.id} data-testid="audit-row" className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap text-mist">{formatDate(a.created_at)}</td>
                  <td className="px-4 py-2 text-snow">{a.actor_name ?? "—"}</td>
                  <td className="px-4 py-2">
                    <Badge tone={a.actor_role === "admin" ? "gold" : "neutral"}>{a.actor_role}</Badge>
                  </td>
                  <td className="px-4 py-2 text-mist">{describeAdminAction(a.action, a.target_type, a.details)}</td>
                  <td className="px-4 py-2 font-mono text-[12px] text-fog">
                    {a.target_type} {a.target_id.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </Table>
          </>
        );
      }}
    </AdminShell>
  );
}
