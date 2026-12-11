import Image from "next/image";
import Link from "next/link";
import { Gift, Star } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import type { CatalogIndex } from "../../engine/catalog-index";
import { getWishPage, type PublicTree } from "../../public-tree";
import { toTile } from "../../public-wishes";
import { leaveWishPath, pageHref } from "../../urls";
import { WishGrid } from "./wish-grid";
import { WishPagination } from "./wish-pagination";

/** The received wishes of one page (12 per page), loaded from the database. */
export async function WishBoard({
  tree,
  page,
  basePath,
  index,
}: {
  tree: PublicTree;
  page: number;
  basePath: string;
  index: CatalogIndex;
}) {
  if (tree.wishCount === 0) return <NoWishes tree={tree} index={index} />;

  if (page > tree.totalPages) {
    return (
      <Empty testId="wishes-out-of-range" title={`There's no page ${page}`}>
        <p>
          This tree has {tree.totalPages} {tree.totalPages === 1 ? "page" : "pages"} of wishes.
        </p>
        <Link href={pageHref(basePath, tree.totalPages)} className={buttonClass("outline", "mt-2 h-10 px-5 text-[15px]")}>
          Go to the last page
        </Link>
      </Empty>
    );
  }

  const wishes = await getWishPage(tree.slug, page);
  return (
    <div className="space-y-4">
      <WishGrid wishes={wishes.map((w) => toTile(w, tree, index))} forOwner={tree.viewerIsOwner} />
      <WishPagination basePath={basePath} page={page} totalPages={tree.totalPages} />
    </div>
  );
}

function NoWishes({ tree, index }: { tree: PublicTree; index: CatalogIndex }) {
  const sample = [...index.decorations.values()].filter((d) => d.kind === "ornament").slice(0, 3);
  return (
    <Empty testId="wishes-empty" title="No wishes yet">
      <div className="mb-2 flex justify-center gap-3" aria-hidden>
        {sample.map((d, i) => (
          <Image key={d.id} src={d.image} alt="" width={44} height={44} className="size-11 object-contain opacity-60" style={{ transform: `rotate(${(i - 1) * 8}deg)` }} />
        ))}
      </div>
      <p>
        {tree.viewerIsOwner
          ? "Share your link so friends can hang their wishes on your tree."
          : `Be the first to hang a wish on ${tree.ownerName}'s tree.`}
      </p>
      {tree.isOpen && tree.username && !tree.viewerIsOwner ? (
        <Link href={leaveWishPath(tree.username, tree.slug)} className={buttonClass("gold", "mt-2 h-10 px-5 text-[15px]")}>
          <Gift className="size-4" /> Leave the first wish
        </Link>
      ) : null}
    </Empty>
  );
}

function Empty({ title, children, testId }: { title: string; children: React.ReactNode; testId: string }) {
  return (
    <div data-testid={testId} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/10 px-5 py-10 text-center text-[15px] text-mist">
      <Star className="size-6 text-gold-muted" aria-hidden />
      <p className="text-[18px] text-snow">{title}</p>
      {children}
    </div>
  );
}
