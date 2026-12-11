import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Gift, Inbox, Lock, SearchX, Share2, Sparkles, Star } from "lucide-react";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { requireTreeOwner } from "@/features/auth/dal";
import { LoadingBlock } from "@/features/auth/components/loading";
import { getCatalog } from "@/features/trees/catalog";
import { RefreshOnFocus } from "@/features/trees/components/public/client-bits";
import { WishPagination } from "@/features/trees/components/public/wish-pagination";
import { editPath, treePath } from "@/features/trees/urls";
import { createClient } from "@/lib/supabase/server";
import { OwnerWishRow } from "@/features/wishes/components/owner-wish-row";
import { OwnerWishToolbar } from "@/features/wishes/components/owner-wish-toolbar";
import { DEFAULT_QUERY, OWNER_PAGE_SIZE, ownerQueryHref, ownerQueryParams, parseOwnerQuery } from "@/features/wishes/owner-query";
import { getOwnerWishSummary, getOwnerWishes, type OwnerWishSummary } from "@/features/wishes/owner-wishes";
import { REVEAL_LABEL, countdownLabel, formatRevealDate } from "@/features/wishes/reveal";

export const metadata: Metadata = { title: "Your wishes", robots: { index: false } };

type Props = PageProps<"/t/[slug]/wishes">;

/**
 * The owner's wish manager: every wish on one tree with its sender (or
 * "Anonymous" once it has opened on 25 December), time and status; search, filter, sort and pages; pin, hide,
 * show and delete. Owner only: guarded by proxy.ts, requireTreeOwner and the
 * database functions.
 */
export default function OwnerWishesPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 pb-16 sm:px-6">
      <Suspense fallback={<LoadingBlock />}>
        <Manager params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Manager({ params, searchParams }: Props) {
  const { slug } = await params;
  const basePath = `/t/${slug}/wishes`;
  const { user, tree } = await requireTreeOwner(slug, basePath);
  const query = parseOwnerQuery(await searchParams);

  const supabase = await createClient();
  const [summary, list, catalog, profile] = await Promise.all([
    getOwnerWishSummary(slug),
    getOwnerWishes(slug, query),
    getCatalog(true),
    supabase.from("profiles").select("username").eq("id", user.id).single(),
  ]);
  const username = profile.data?.username ?? null;
  const publicPath = username ? treePath(username, slug) : `/t/${slug}`;
  const totalPages = Math.max(1, Math.ceil(list.total / OWNER_PAGE_SIZE));
  const decorations = new Map(catalog.decorations.map((d) => [d.id, d]));
  const designs = new Map(catalog.wishDesigns.map((d) => [d.id, d]));

  return (
    <div className="space-y-6" data-testid="owner-wishes">
      <RefreshOnFocus everyMs={30_000} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[15px] tracking-wide text-gold-300 uppercase">Your wishes</p>
          <h1 className="text-[30px] leading-tight font-semibold text-snow" data-testid="owner-wishes-title">{tree.title}</h1>
          <p className="mt-1 text-[15px] text-mist" data-testid="owner-wish-total">
            {summary.total} {summary.total === 1 ? "wish" : "wishes"} received · {summary.opened} opened · {summary.sealed} sealed
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={publicPath} variant="outline" className="h-10 px-4 text-[15px]" icon={<ArrowLeft className="size-4" />}>
            Back to tree
          </ButtonLink>
          <ButtonLink href={editPath(slug)} variant="outline" className="h-10 px-4 text-[15px]" icon={<Sparkles className="size-4" />}>
            Customize
          </ButtonLink>
        </div>
      </header>

      <RevealNotice summary={summary} treeHref={publicPath} />

      <Panel icon={<Star />} title="Received wishes">
        {summary.total === 0 ? (
          <Empty testId="owner-wishes-empty" icon={<Inbox />} title="No wishes yet">
            <p>Share your tree so friends can hang their wishes on it.</p>
            <Link href={`${publicPath}#share`} className={buttonClass("gold", "mt-2 h-10 px-5 text-[15px]")}>
              <Share2 className="size-4" /> Share your tree
            </Link>
          </Empty>
        ) : (
          <div className="space-y-5">
            <OwnerWishToolbar basePath={basePath} query={query} summary={summary} />

            {list.wishes.length === 0 ? (
              query.page > 1 ? (
                <Empty testId="owner-wishes-none" icon={<SearchX />} title={`There's no page ${query.page}`}>
                  <Link href={ownerQueryHref(basePath, query, { page: 1 })} className={buttonClass("outline", "mt-2 h-10 px-5 text-[15px]")}>
                    Go to the first page
                  </Link>
                </Empty>
              ) : (
                <Empty testId="owner-wishes-none" icon={<SearchX />} title="No wishes match">
                  <p>Try another search or filter.</p>
                  <Link href={ownerQueryHref(basePath, DEFAULT_QUERY)} className={buttonClass("outline", "mt-2 h-10 px-5 text-[15px]")}>
                    Show all wishes
                  </Link>
                </Empty>
              )
            ) : (
              <ul className="space-y-3" data-testid="owner-wish-list">
                {list.wishes.map((w) => (
                  <OwnerWishRow
                    key={w.id}
                    wish={w}
                    ornament={decorations.get(w.decorationId) ?? null}
                    designImage={designs.get(w.designId)?.image ?? null}
                    ownerName={tree.owner_name}
                  />
                ))}
              </ul>
            )}

            <p className="text-center text-[14px] text-fog" data-testid="owner-wish-range">
              {list.total > 0 && list.wishes.length > 0
                ? `Showing ${(query.page - 1) * OWNER_PAGE_SIZE + 1}–${(query.page - 1) * OWNER_PAGE_SIZE + list.wishes.length} of ${list.total}`
                : null}
            </p>
            <WishPagination basePath={basePath} page={query.page} totalPages={totalPages} params={ownerQueryParams(query)} label="Your wish pages" />
          </div>
        )}
      </Panel>
    </div>
  );
}

function Empty({ title, children, testId, icon }: { title: string; children: React.ReactNode; testId: string; icon: React.ReactNode }) {
  return (
    <div data-testid={testId} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/10 px-5 py-10 text-center text-[15px] text-mist">
      <span className="text-gold-muted [&_svg]:size-7">{icon}</span>
      <p className="text-[18px] text-snow">{title}</p>
      {children}
    </div>
  );
}

/**
 * Where the wishes stand: sealed until Christmas Day, ready to open on it, or
 * opened. Names and messages unlock together; the database enforces it.
 */
function RevealNotice({ summary, treeHref }: { summary: OwnerWishSummary; treeHref: string }) {
  if (summary.total === 0) return null;
  const when = `${REVEAL_LABEL}, ${formatRevealDate(summary.nextRevealAt)}`;
  if (summary.isRevealDay && summary.opened > 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold-muted/60 bg-night-900/80 px-4 py-3" data-testid="owner-reveal-notice" data-state="christmas">
        <p className="flex items-center gap-2 text-[15px] text-snow">
          <Gift className="size-5 text-gold-300" aria-hidden /> Merry Christmas! Your wishes are open. Open each ornament on your tree to read it.
        </p>
        <Link href={treeHref} className={buttonClass("gold", "h-10 px-5 text-[15px]")}>Open them on your tree</Link>
      </div>
    );
  }
  if (summary.sealed === 0) return null;
  return (
    <p className="flex items-start gap-2 rounded-xl border border-gold-muted/40 bg-night-900/80 px-4 py-3 text-[15px] text-mist" data-testid="owner-reveal-notice" data-state="sealed">
      <Lock className="mt-0.5 size-4 shrink-0 text-gold-300" aria-hidden />
      <span>
        {summary.sealed} {summary.sealed === 1 ? "wish is" : "wishes are"} hanging on your tree, sealed. Who sent them and what they wrote
        unlock together on <strong className="font-medium text-snow">{when}</strong> ({countdownLabel(summary.nextRevealAt, summary.serverNow)}).
      </span>
    </p>
  );
}
