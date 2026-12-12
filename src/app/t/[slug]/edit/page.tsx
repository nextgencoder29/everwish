import type { Metadata } from "next";
import { Suspense } from "react";
import { requireTreeOwner } from "@/features/auth/dal";
import { LoadingBlock } from "@/features/auth/components/loading";
import { createClient } from "@/lib/supabase/server";
import { getCatalog } from "@/features/trees/catalog";
import { treeConfigSchema } from "@/features/trees/engine/config";
import { TreeEditor } from "@/features/trees/components/editor/tree-editor";

export const metadata: Metadata = { title: "Customize your tree" };

/**
 * Owner-only customization editor. Guarded in proxy.ts, by requireTreeOwner here
 * (non-owners are sent to the public tree) and by the database functions.
 */
export default function EditTreePage({ params }: PageProps<"/t/[slug]/edit">) {
  return (
    <main className="flex-1">
      <Suspense fallback={<LoadingBlock />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: Pick<PageProps<"/t/[slug]/edit">, "params">) {
  const { slug } = await params;
  const { user, tree } = await requireTreeOwner(slug, `/t/${slug}/edit`);
  const supabase = await createClient();
  const [catalog, current, history, profile] = await Promise.all([
    getCatalog(),
    supabase.rpc("get_tree_customization", { p_slug: slug }).single(),
    supabase.rpc("get_tree_customization_history", { p_slug: slug }),
    supabase.from("profiles").select("username").eq("id", user.id).single(),
  ]);
  if (current.error || !current.data) throw new Error(`Couldn't load the customization of ${slug}`);
  const config = treeConfigSchema.parse(current.data.config);

  return (
    <TreeEditor
      slug={slug}
      title={tree.title}
      ownerName={tree.owner_name}
      username={profile.data?.username ?? null}
      catalog={catalog}
      initialConfig={config}
      initialVersion={current.data.version}
      initialHistory={(history.data ?? []).map((h) => ({
        version: h.version,
        savedAt: h.saved_at,
        templateId: h.template_id,
        decorationCount: h.decoration_count,
      }))}
    />
  );
}
