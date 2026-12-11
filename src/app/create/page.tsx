import type { Metadata } from "next";
import { Suspense } from "react";
import { requireRegisteredUser } from "@/features/auth/dal";
import { LoadingBlock } from "@/features/auth/components/loading";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { getCatalog } from "@/features/trees/catalog";
import { draftSchema, type Draft } from "@/features/trees/wizard-schema";
import { CreateTreeWizard } from "@/features/trees/components/wizard/create-tree-wizard";

export const metadata: Metadata = { title: "Create your tree" };

/** Tree creation wizard. Owner-only: guarded in proxy.ts and again here (and by RLS/publish_tree). */
export default function CreatePage() {
  return (
    <main className="flex-1">
      <Suspense fallback={<LoadingBlock />}>
        <Wizard />
      </Suspense>
    </main>
  );
}

async function Wizard() {
  const user = await requireRegisteredUser("/create");
  const supabase = await createClient();
  const [catalog, { data: profile }, { data: draftRow }] = await Promise.all([
    getCatalog(),
    supabase.from("profiles").select("display_name, username").eq("id", user.id).single(),
    supabase.from("tree_drafts").select("step, data").eq("user_id", user.id).maybeSingle(),
  ]);

  let draft: Draft | null = null;
  if (draftRow) {
    const data = (draftRow.data ?? {}) as { requestId?: string; values?: unknown };
    const parsed = draftSchema.safeParse({ step: draftRow.step, requestId: data.requestId, values: data.values ?? {} });
    draft = parsed.success ? parsed.data : null;
  }

  return (
    <CreateTreeWizard
      catalog={catalog}
      draft={draft}
      profile={{ displayName: profile?.display_name ?? null, username: profile?.username ?? null }}
      siteUrl={publicEnv.NEXT_PUBLIC_SITE_URL}
    />
  );
}
