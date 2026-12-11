import { SearchX, TreePine } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { PublicTreeTopBar } from "@/features/trees/components/public/public-tree-view";

/** Unknown username, or a tree that doesn't belong to it (or was deleted). */
export default function TreeNotFound() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6">
      <PublicTreeTopBar />
      <Panel className="mx-auto max-w-md text-center">
        <div className="flex flex-col items-center gap-3 py-4" data-testid="tree-not-found">
          <SearchX className="size-10 text-gold-300" aria-hidden />
          <h1 className="text-[26px] font-semibold text-snow">We can&apos;t find this tree</h1>
          <p className="text-[16px] text-mist">
            The link may be mistyped, or the tree was deleted. Check the address with the person who shared it.
          </p>
          <ButtonLink href="/create" className="mt-2" icon={<TreePine className="size-5" />}>
            Create your own tree
          </ButtonLink>
        </div>
      </Panel>
    </main>
  );
}
