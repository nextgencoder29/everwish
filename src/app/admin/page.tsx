import type { Metadata } from "next";
import Link from "next/link";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminHeader, StatTile, Table, formatDate } from "@/features/admin/components/admin-ui";
import { getDailyActivity, getOverview, getRecentActions } from "@/features/admin/queries";
import { describeAdminAction } from "@/features/admin/describe";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

/** Admin overview: totals, the last two weeks, and what needs attention. */
export default function AdminOverviewPage() {
  return (
    <AdminShell section="overview">
      {async () => {
        const [o, days, recent] = await Promise.all([getOverview(), getDailyActivity(14), getRecentActions(8)]);
        return (
          <>
            <AdminHeader title="Overview" />
            {o.reports_open > 0 ? (
              <Link
                href="/admin/reports"
                className="block rounded-xl border border-gold-muted/60 bg-night-900/80 px-4 py-3 text-[15px] text-snow hover:border-gold-300"
                data-testid="open-reports-callout"
              >
                {o.reports_open} {o.reports_open === 1 ? "report is" : "reports are"} waiting for review →
              </Link>
            ) : null}
            <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Total users" value={o.users_total} sub={`${o.users_registered} registered · ${o.users_guests} guests`} testId="stat-users" />
              <StatTile label="Total trees" value={o.trees_total} sub={`${o.trees_new_7d} new this week · ${o.trees_closed} closed`} testId="stat-trees" />
              <StatTile label="Total wishes" value={o.wishes_total} sub={`${o.wishes_24h} today · ${o.wishes_7d} this week`} testId="stat-wishes" />
              <StatTile label="Open reports" value={o.reports_open} sub={`${o.reports_reviewing} in review`} testId="stat-reports" />
              <StatTile label="New users (7 days)" value={o.users_new_7d} sub={`${o.staff} staff`} />
              <StatTile label="Hidden / removed wishes" value={o.wishes_hidden + o.wishes_removed} sub={`${o.wishes_hidden} hidden · ${o.wishes_removed} removed`} />
              <StatTile label="Suspended" value={o.users_suspended + o.trees_suspended} sub={`${o.users_suspended} ${o.users_suspended === 1 ? "account" : "accounts"} · ${o.trees_suspended} ${o.trees_suspended === 1 ? "tree" : "trees"}`} />
              <StatTile label="Refused attempts" value={o.abuse_24h} sub={`last 24 h · ${o.abuse_7d} this week`} testId="stat-abuse" />
            </section>

            <section className="space-y-3">
              <h2 className="text-[20px] text-snow">Last 14 days</h2>
              <Table head={["Day (UTC)", "New users", "New trees", "New wishes", "Refused attempts"]} testId="daily-activity">
                {[...days].reverse().map((d) => (
                  <tr key={d.day} className="tabular-nums">
                    <td className="px-4 py-2 text-mist">{new Date(d.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</td>
                    <td className="px-4 py-2 text-snow">{d.new_users}</td>
                    <td className="px-4 py-2 text-snow">{d.new_trees}</td>
                    <td className="px-4 py-2 text-snow">{d.new_wishes}</td>
                    <td className="px-4 py-2 text-snow">{d.abuse_events}</td>
                  </tr>
                ))}
              </Table>
            </section>

            <section className="space-y-3">
              <h2 className="text-[20px] text-snow">Recent staff actions</h2>
              <Table head={["When", "Who", "What"]} empty={recent.length === 0}>
                {recent.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-mist">{formatDate(a.created_at)}</td>
                    <td className="px-4 py-2 text-snow">{a.actor_name ?? "—"}</td>
                    <td className="px-4 py-2 text-mist">{describeAdminAction(a.action, a.target_type, a.details)}</td>
                  </tr>
                ))}
              </Table>
            </section>
          </>
        );
      }}
    </AdminShell>
  );
}
