import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicTree, resolveTree } from "../../public-tree";
import { ownerPath, pageHref, parsePage, treeImagePath, treePath } from "../../urls";
import { PublicTreeView } from "./public-tree-view";

type Params = { username: string; slug?: string };
type Search = Record<string, string | string[] | undefined>;

/**
 * Shared by /tree/{username} and /tree/{username}/{tree}: resolve the URL to a
 * tree, send odd spellings (e.g. a capitalised username) to the one canonical
 * URL, then render the tree.
 */
export async function TreeRoute({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const [{ username, slug }, search] = await Promise.all([params, searchParams]);
  const name = decodeURIComponent(username);
  const found = await resolveTree(name, slug);
  if (!found?.username) notFound();

  const page = parsePage(search.page);
  const basePath = slug ? treePath(found.username, found.slug) : ownerPath(found.username);
  if (found.username !== name) permanentRedirect(pageHref(basePath, page));

  return <PublicTreeView slug={found.slug} basePath={basePath} page={page} />;
}

export async function treeMetadata(params: Promise<Params>): Promise<Metadata> {
  const { username, slug } = await params;
  const found = await resolveTree(decodeURIComponent(username), slug);
  const tree = found ? await getPublicTree(found.slug) : null;
  if (!tree || !found?.username) return { title: "Tree not found", robots: { index: false } };
  const canonical = treePath(found.username, found.slug);
  const description = `Leave a wish on ${tree.ownerName}'s Everwish tree.`;
  // The tree's own picture, so links shared in chats and social apps show the tree.
  const image = { url: `${treeImagePath(found.username, found.slug)}?format=og`, width: 1200, height: 630, alt: `${tree.title}, a wish tree for ${tree.ownerName}` };
  return {
    title: `${tree.title} by ${tree.ownerName}`,
    description,
    alternates: { canonical },
    openGraph: { title: tree.title, description, type: "website", url: canonical, siteName: "Everwish", images: [image] },
    twitter: { card: "summary_large_image", title: tree.title, description, images: [image] },
  };
}
