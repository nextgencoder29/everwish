import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { AdminShell } from "@/features/admin/components/admin-shell";
import { AdminAction } from "@/features/admin/components/admin-action";
import { AdminHeader, Badge, StatTile, Table, formatDate } from "@/features/admin/components/admin-ui";
import { removeRepeatedText, setUserSuspended } from "@/features/admin/actions";
import { getAbuseByKind, getAbuseSources, getAbuseTargets, getSpamSignals } from "@/features/admin/queries";
import { treePath } from "@/features/trees/urls";

export const metadata: Metadata = { title: "Spam · Admin", robots: { index: false } };

const KIND: Record<string, string> = {
  spam: "Spam text",
  rate_limited: "Too many wishes",
  duplicate: "Duplicates",
  bot: "Bots (honeypot / forged form)",
  form_expired: "Expired forms",
  suspended: "Suspended accounts",
};
const PERIODS = [1, 7, 30] as const;

/**
 * Spam monitoring: refused attempts (by kind, by source, by tree) and two
 * signals in accepted wishes: bursts from one account, and the same text on
 * three or more trees. Sources are a short hash of the address, never the address.
 */
export default function AdminSpamPage({ searchParams }: PageProps<"/admin/spam">) {
  return (
    <AdminShell section="spam">
      {async ({ role }) => {
        const raw = Number((await searchParams).days);
        const days = PERIODS.includes(raw as (typeof PERIODS)[number]) ? raw : 7;
        const [kinds, sources, targets, signals] = await Promise.all([getAbuseByKind(days), getAbuseSources(days), getAbuseTargets(days), getSpamSignals(days)]);
        const total = kinds.reduce((n, k) => n + k.events, 0);
        return (
          <>
            <AdminHeader title="Spam monitoring">
              <nav aria-label="Period" className="flex gap-1.5">
                {PERIODS.map((p) => (
                  <Link
                    key={p}
                    href={`/admin/spam?days=${p}`}
                    aria-current={p === days ? "page" : undefined}
                    className={cn("inline-flex h-8 items-center rounded-full border px-3 text-[14px]", p === days ? "border-gold-300 text-snow" : "border-white/10 text-mist")}
                  >
                    {p === 1 ? "24 hours" : `${p} days`}
                  </Link>
                ))}
              </nav>
            </AdminHeader>

            <section aria-label="Refused attempts" className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Refused attempts" value={total} testId="spam-total" />
              {kinds.map((k) => (
                <StatTile key={k.kind} label={KIND[k.kind] ?? k.kind} value={k.events} sub={`last ${formatDate(k.last_at)}`} />
              ))}
            </section>

            <section className="space-y-3">
              <h2 className="text-[20px] text-snow">Signals in accepted wishes</h2>
              <Table head={["Signal", "Detail", "Wishes", "Trees", "Last", "Actions"]} testId="spam-signals" empty={!signals.length}>
                {signals.map((s, i) => (
                  <tr key={`${s.signal}-${i}`} className="align-top" data-testid="spam-signal">
                    <td className="px-4 py-3">
                      <Badge tone="danger">{s.signal === "burst" ? "Burst from one account" : "Same text on many trees"}</Badge>
                    </td>
                    <td className="max-w-sm px-4 py-3 break-words text-snow">{s.signal === "burst" ? (s.author_name ?? "An account") : `“${s.sample}”`}</td>
                    <td className="px-4 py-3 tabular-nums">{s.wishes}</td>
                    <td className="px-4 py-3 tabular-nums">{s.trees}</td>
                    <td className="px-4 py-3 text-[13px] text-mist">{formatDate(s.last_at)}</td>
                    <td className="px-4 py-3">
                      {s.signal === "repeated_text" && s.sample ? (
                        <AdminAction
                          action={removeRepeatedText.bind(null, s.sample, days)}
                          label="Remove every copy"
                          confirm={`Removes this text from every tree (written in the last ${days} days).`}
                          tone="danger"
                          testId="spam-remove-text"
                        />
                      ) : s.signal === "burst" && role === "admin" && s.author_id ? (
                        <AdminAction
                          action={setUserSuspended.bind(null, s.author_id, true)}
                          label="Suspend account"
                          confirm="They won't be able to write wishes."
                          reasonLabel="Reason"
                          tone="danger"
                        />
                      ) : (
                        <span className="text-[13px] text-fog">{s.signal === "burst" ? "An admin can suspend the account" : "—"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="space-y-3">
                <h2 className="text-[20px] text-snow">Busiest sources</h2>
                <Table head={["Source", "Refused", "Kinds", "Trees"]} testId="spam-sources" empty={!sources.length}>
                  {sources.map((s) => (
                    <tr key={s.source}>
                      <td className="px-4 py-2 font-mono text-[13px] text-snow">{s.source}…</td>
                      <td className="px-4 py-2 tabular-nums">{s.events}</td>
                      <td className="px-4 py-2 text-[13px] text-mist">{s.kinds.map((k) => KIND[k] ?? k).join(", ")}</td>
                      <td className="px-4 py-2 tabular-nums">{s.trees}</td>
                    </tr>
                  ))}
                </Table>
              </section>
              <section className="space-y-3">
                <h2 className="text-[20px] text-snow">Most targeted trees</h2>
                <Table head={["Tree", "Refused", "Last"]} testId="spam-targets" empty={!targets.length}>
                  {targets.map((t) => (
                    <tr key={t.tree_id}>
                      <td className="px-4 py-2">
                        <Link href={t.owner_username ? treePath(t.owner_username, t.tree_slug) : `/t/${t.tree_slug}`} className="text-snow underline-offset-4 hover:underline">
                          {t.tree_title}
                        </Link>
                      </td>
                      <td className="px-4 py-2 tabular-nums">{t.events}</td>
                      <td className="px-4 py-2 text-[13px] text-mist">{formatDate(t.last_at)}</td>
                    </tr>
                  ))}
                </Table>
              </section>
            </div>
          </>
        );
      }}
    </AdminShell>
  );
}
