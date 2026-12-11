import { Suspense } from "react";
import { PublicTreeSkeleton } from "@/features/trees/components/public/skeletons";
import { PublicTreeTopBar } from "@/features/trees/components/public/public-tree-view";
import { TreeRoute, treeMetadata } from "@/features/trees/components/public/tree-route";

/** PUBLIC: /tree/{username}/{tree}, the unique, shareable URL of one tree. No account needed. */
export const generateMetadata = ({ params }: PageProps<"/tree/[username]/[slug]">) => treeMetadata(params);

export default function TreePage({ params, searchParams }: PageProps<"/tree/[username]/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6">
      <PublicTreeTopBar />
      <Suspense fallback={<PublicTreeSkeleton />}>
        <TreeRoute params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
