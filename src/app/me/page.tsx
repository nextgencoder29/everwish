import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireRegisteredUser } from "@/features/auth/dal";
import { signOut } from "@/features/auth/actions";
import { LoadingBlock } from "@/features/auth/components/loading";
import { createClient } from "@/lib/supabase/server";
import { TreePine } from "lucide-react";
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
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 py-8">
      <Suspense fallback={<LoadingBlock />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/me">, "searchParams">) {
  const user = await requireRegisteredUser("/me");
  const { password } = await searchParams;
  const supabase = await createClient();

  const [{ data: profile }, { data: trees }, role] = await Promise.all([
    supabase.from("profiles").select("display_name, username").eq("id", user.id).single(),
    supabase.from("trees").select("slug, title, created_at").order("created_at", { ascending: false }),
    getStaffRole(),
  ]);

  return (
    <>
      <AccountNav current="trees" isStaff={Boolean(role)} />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold" data-testid="me-heading">
          Hi, {profile?.display_name ?? user.email}
        </h1>
        <p className="text-sm text-mist" data-testid="me-email">{user.email}</p>
        {password === "updated" ? (
          <p role="status" className="text-sm text-gold-100">Your password has been updated.</p>
        ) : null}
      </header>

      <section className="space-y-3">
        <h2 className="font-medium">My trees</h2>
        <ButtonLink href="/create" icon={<TreePine className="size-5" />} data-testid="create-tree-link">
          Create Tree
        </ButtonLink>
        {trees && trees.length > 0 ? (
          <ul className="space-y-1" data-testid="my-trees">
            {trees.map((t) => (
              <li key={t.slug} className="flex items-center gap-3">
                <Link href={profile?.username ? treePath(profile.username, t.slug) : `/t/${t.slug}`} className="text-gold-300 underline-offset-4 hover:underline">
                  {t.title}
                </Link>
                <Link href={`/t/${t.slug}/edit`} className="text-sm text-mist underline-offset-4 hover:underline" aria-label={`Customize ${t.title}`}>
                  Customize
                </Link>
                <Link href={wishesPath(t.slug)} className="text-sm text-mist underline-offset-4 hover:underline" aria-label={`Wishes on ${t.title}`}>
                  Wishes
                </Link>
                <Link href={settingsPath(t.slug)} className="text-sm text-mist underline-offset-4 hover:underline" aria-label={`Settings for ${t.title}`}>
                  Settings
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mist">You haven&apos;t created a tree yet.</p>
        )}
      </section>

      <form action={signOut}>
        <button type="submit" className="rounded-full border border-gold-muted px-4 py-2 text-sm">
          Sign out
        </button>
      </form>
    </>
  );
}
