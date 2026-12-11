import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, Gift, ListChecks, Lock } from "lucide-react";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { getCatalog } from "@/features/trees/catalog";
import { PublicTreeTopBar } from "@/features/trees/components/public/public-tree-view";
import { getPublicTree, resolveTree } from "@/features/trees/public-tree";
import { treePath, wishesPath } from "@/features/trees/urls";
import { WishComposer } from "@/features/wishes/components/wish-composer";
import { issueFormToken } from "@/features/wishes/form-token";

type Props = PageProps<"/tree/[username]/[slug]/wish">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username, slug } = await params;
  const found = await resolveTree(decodeURIComponent(username), slug);
  const tree = found ? await getPublicTree(found.slug) : null;
  return { title: tree ? `Leave a wish for ${tree.ownerName}` : "Leave a wish", robots: { index: false } };
}

/** Leave a Wish: open to everyone, no account needed (a guest session is started on send). */
export default function LeaveWishPage({ params }: Props) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6">
      <PublicTreeTopBar />
      <Suspense fallback={<ComposerSkeleton />}>
        <LeaveWish params={params} />
      </Suspense>
    </main>
  );
}

async function LeaveWish({ params }: Pick<Props, "params">) {
  const { username, slug } = await params;
  const found = await resolveTree(decodeURIComponent(username), slug);
  if (!found?.username) notFound();
  const [tree, catalog] = await Promise.all([getPublicTree(found.slug), getCatalog()]);
  if (!tree) notFound();
  const back = treePath(found.username, found.slug);

  if (tree.viewerIsOwner) {
    return (
      <State testId="wish-own-tree" title="This is your tree">
        <p>You can&apos;t leave a wish on your own tree, but you can share it so friends can, and manage the wishes you receive.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href={wishesPath(tree.slug)} icon={<ListChecks className="size-5" />}>Manage wishes</ButtonLink>
          <ButtonLink href={back} variant="outline" icon={<ArrowLeft className="size-5" />}>Back to your tree</ButtonLink>
        </div>
      </State>
    );
  }

  if (!tree.isOpen) {
    return (
      <State testId="wish-closed" title="Wishes are closed" icon={<Lock />}>
        <p>{tree.ownerName}&apos;s tree isn&apos;t accepting new wishes anymore.</p>
        <ButtonLink href={back} variant="outline" icon={<ArrowLeft className="size-5" />}>Back to {tree.ownerName}&apos;s tree</ButtonLink>
      </State>
    );
  }

  return (
    <div className="space-y-4">
      <ButtonLink href={back} variant="outline" className="h-10 px-4 text-[15px]" icon={<ArrowLeft className="size-4" />}>
        {tree.ownerName}&apos;s tree
      </ButtonLink>
      <WishComposer
        slug={tree.slug}
        ownerName={tree.ownerName}
        treeHref={back}
        opensAt={tree.isRevealDay ? null : tree.nextRevealAt}
        designs={catalog.wishDesigns}
        ornaments={catalog.decorations.filter((d) => d.kind === "ornament").map(({ id, name, image }) => ({ id, name, image }))}
        formToken={issueFormToken(tree.slug)}
      />
    </div>
  );
}

function State({ title, children, testId, icon = <Gift /> }: { title: string; children: React.ReactNode; testId: string; icon?: React.ReactNode }) {
  return (
    <Panel icon={icon} title={title} className="mx-auto max-w-lg">
      <div data-testid={testId} className="space-y-4 text-center text-[16px] text-mist">{children}</div>
    </Panel>
  );
}

function ComposerSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]" aria-busy="true" aria-label="Loading">
      <div className="h-[520px] animate-shimmer rounded-2xl border border-line bg-night-900" />
      <div className="hidden h-[340px] animate-shimmer rounded-2xl bg-night-900 lg:block" />
    </div>
  );
}
