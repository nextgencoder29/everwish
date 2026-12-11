import type { Metadata } from "next";
import { Suspense } from "react";
import { ArrowLeft, Settings2, ShieldAlert, Trash2 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { requireTreeOwner } from "@/features/auth/dal";
import { LoadingBlock } from "@/features/auth/components/loading";
import { TreeSettingsForm } from "@/features/trees/components/settings/tree-settings-form";
import { DeleteTree } from "@/features/trees/components/settings/delete-tree";
import { treePath } from "@/features/trees/urls";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tree settings", robots: { index: false } };

/** OWNER-ONLY route. Non-owners are redirected to the public tree; guests to sign-in. */
export default function TreeSettingsPage({ params }: PageProps<"/t/[slug]/settings">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 py-10">
      <Suspense fallback={<LoadingBlock />}>
        <Settings params={params} />
      </Suspense>
    </main>
  );
}

async function Settings({ params }: Pick<PageProps<"/t/[slug]/settings">, "params">) {
  const { slug } = await params;
  const { user, tree } = await requireTreeOwner(slug, `/t/${slug}/settings`);
  const { data: profile } = await (await createClient()).from("profiles").select("username").eq("id", user.id).single();
  const publicPath = profile?.username ? treePath(profile.username, slug) : `/t/${slug}`;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-gold-300">Tree settings</p>
          <h1 className="text-[30px] leading-tight font-semibold text-snow" data-testid="settings-heading">{tree.title}</h1>
        </div>
        <ButtonLink href={publicPath} variant="outline" className="h-10 px-4 text-[15px]" icon={<ArrowLeft className="size-4" />}>
          Back to tree
        </ButtonLink>
      </header>

      {tree.suspended_at ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-danger/40 bg-night-900/80 px-4 py-3 text-[15px] text-mist" data-testid="settings-suspended">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          <span>
            Everwish has closed this tree{tree.suspended_reason ? `: ${tree.suspended_reason}` : ""}. Visitors can&apos;t see it and it can&apos;t take wishes.
          </span>
        </p>
      ) : null}

      <Panel icon={<Settings2 />} title="Top Fans and wishes">
        <TreeSettingsForm
          slug={tree.slug}
          visibility={tree.leaderboard_visibility}
          showAnonymous={tree.leaderboard_show_anonymous}
          accepting={tree.accepting_wishes}
          suspended={Boolean(tree.suspended_at)}
        />
      </Panel>

      <Panel icon={<Trash2 />} title="Delete tree">
        <DeleteTree slug={tree.slug} title={tree.title} wishCount={tree.wish_count} />
      </Panel>
    </>
  );
}
