import { Suspense } from "react";
import { PublicTreeSkeleton } from "@/features/trees/components/public/skeletons";
import { PublicTreeTopBar } from "@/features/trees/components/public/public-tree-view";
import { TreeRoute, treeMetadata } from "@/features/trees/components/public/tree-route";

/**
 * PUBLIC: /tree/{username} shows the owner's most recently published tree.
 * No account needed. Each tree also has its own URL, /tree/{username}/{tree}.
 */
export const generateMetadata = ({ params }: PageProps<"/tree/[username]">) => treeMetadata(params);

export default function OwnerTreePage({ params, searchParams }: PageProps<"/tree/[username]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6">
      <PublicTreeTopBar />
      <Suspense fallback={<PublicTreeSkeleton />}>
        <TreeRoute params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
