import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireRegisteredUser } from "@/features/auth/dal";
import { signOut } from "@/features/auth/actions";
import { LoadingBlock } from "@/features/auth/components/loading";
import { createClient } from "@/lib/supabase/server";
import Image from "next/image";
import type { ReactNode } from "react";
import { Gift, Paintbrush, Settings, TreePine } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { settingsPath, treePath, wishesPath } from "@/features/trees/urls";
import { getStaffRole } from "@/features/auth/staff";
import { AccountNav } from "@/features/account/components/account-nav";

export const metadata: Metadata = { title: "My account" };

/**
 * Protected owner area (functional placeholder until the "My Trees" screen design arrives).
 * Guarded twice: optimistically in proxy.ts and authoritatively here + by RLS.
 */
export default function MePage({ searchParams }: PageProps<"/me">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 pt-8 pb-28 sm:pb-8">
      <Suspense fallback={<LoadingBlock />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/me">, "searchParams">) {
  const user = await requireRegisteredUser("/me");
  const { password, deleted } = await searchParams;
  const supabase = await createClient();

  const [{ data: profile }, { data: trees }, role] = await Promise.all([
    supabase.from("profiles").select("display_name, username").eq("id", user.id).single(),
    supabase.from("trees").select("slug, title, created_at, tree_templates(name, image_path)").order("created_at", { ascending: false }),
    getStaffRole(),
  ]);

  return (
    <>
      <AccountNav current="trees" isStaff={Boolean(role)} />
      <header className="space-y-1">
        <p className="font-mono text-[13px] text-fog" data-testid="me-email">{user.email}</p>
        <h1 className="text-3xl font-semibold tracking-tight" data-testid="me-heading">
          Hi, {profile?.display_name ?? user.email}
        </h1>
        {password === "updated" ? (
          <p role="status" className="text-sm text-ok">Your password has been updated.</p>
        ) : null}
        {deleted === "1" ? (
          <p role="status" className="text-sm text-ok" data-testid="tree-deleted">
            Your tree was deleted.
          </p>
        ) : null}
      </header>

      <section className="relative overflow-hidden rounded-[28px] bg-gold-400 p-6 text-white shadow-gold-glow">
        <p className="eyebrow text-white/75">Your wish trees</p>
        <p className="mt-2 max-w-sm text-2xl leading-tight font-semibold tracking-tight">One tree. Every wish from the people you love.</p>
        <ButtonLink
          href="/create"
          variant="outline"
          icon={<TreePine className="size-5" />}
          className="mt-5 border-transparent text-gold-500 shadow-[0_10px_24px_-8px_rgb(0_0_0/0.35)] [&_svg]:text-gold-400"
          data-testid="create-tree-link"
        >
          Create Tree
        </ButtonLink>
        <TreePine aria-hidden className="absolute -right-6 -bottom-8 size-44 text-white/10" strokeWidth={1.2} />
      </section>

      <section className="space-y-3">
        <h2 className="eyebrow text-mist">
          My trees{trees?.length ? <span data-testid="tree-count"> · {trees.length}/10</span> : null}
        </h2>
        {trees && trees.length > 0 ? (
          <ul className="grid gap-3" data-testid="my-trees">
            {trees.map((t) => {
              const design = Array.isArray(t.tree_templates) ? t.tree_templates[0] : t.tree_templates;
              return (
                <li key={t.slug} className="flex items-center gap-4 rounded-[24px] border border-line/70 bg-white p-3 pr-4 shadow-card">
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-[18px] bg-night-850">
                    {design?.image_path ? (
                      <Image src={design.image_path} alt="" fill sizes="80px" className="object-contain p-1.5" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <Link
                      href={profile?.username ? treePath(profile.username, t.slug) : `/t/${t.slug}`}
                      className="block truncate text-lg font-semibold text-snow underline-offset-4 hover:underline"
                    >
                      {t.title}
                    </Link>
                    <div className="flex flex-wrap gap-1.5">
                      <TreeChip href={`/t/${t.slug}/edit`} label={`Customize ${t.title}`} icon={<Paintbrush />}>Customize</TreeChip>
                      <TreeChip href={wishesPath(t.slug)} label={`Wishes on ${t.title}`} icon={<Gift />}>Wishes</TreeChip>
                      <TreeChip href={settingsPath(t.slug)} label={`Settings for ${t.title}`} icon={<Settings />}>Settings</TreeChip>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-[24px] border border-dashed border-gold-muted bg-white/60 p-6 text-center text-sm text-mist">
            You haven&apos;t created a tree yet.
          </p>
        )}
      </section>

      <form action={signOut}>
        <button type="submit" className="h-11 rounded-full border border-line bg-white px-5 text-sm font-medium text-mist hover:text-snow">
          Sign out
        </button>
      </form>
    </>
  );
}

function TreeChip({ href, label, icon, children }: { href: string; label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-night-850 px-3 text-[13px] font-medium text-mist transition hover:bg-blush hover:text-gold-500 [&_svg]:size-3.5 [&_svg]:text-gold-300"
    >
      {icon}
      {children}
    </Link>
  );
}
