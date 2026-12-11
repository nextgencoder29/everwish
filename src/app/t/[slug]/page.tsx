import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { PublicTreeSkeleton } from "@/features/trees/components/public/skeletons";
import { PublicTreeTopBar, PublicTreeView } from "@/features/trees/components/public/public-tree-view";
import { getPublicTree } from "@/features/trees/public-tree";
import { parsePage, pageHref, treePath } from "@/features/trees/urls";

/**
 * Short tree links (/t/{tree}) from before /tree/{username}/{tree} existed:
 * they redirect permanently to the canonical URL, keeping the wish page.
 * A tree whose owner has no username yet is shown here directly.
 */
export default function ShortTreeLink({ params, searchParams }: PageProps<"/t/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6">
      <PublicTreeTopBar />
      <Suspense fallback={<PublicTreeSkeleton />}>
        <ShortLink params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ShortLink({ params, searchParams }: Pick<PageProps<"/t/[slug]">, "params" | "searchParams">) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const tree = await getPublicTree(slug);
  if (!tree) notFound();
  const page = parsePage(search.page);
  if (tree.username) permanentRedirect(pageHref(treePath(tree.username, tree.slug), page));
  return <PublicTreeView slug={tree.slug} basePath={`/t/${tree.slug}`} page={page} />;
}
