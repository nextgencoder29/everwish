import Link from "next/link";
import { Suspense } from "react";
import { TreePine } from "lucide-react";
import { getSessionUser } from "@/features/auth/dal";
import { ButtonLink } from "@/components/ui/button";

/** Functional placeholder; the landing page will be built from the owner's design. */
export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-4xl text-gold-300">Everwish</h1>
      <Suspense fallback={<div className="h-11" />}>
        <HomeActions />
      </Suspense>
    </main>
  );
}

async function HomeActions() {
  const user = await getSessionUser();
  if (user && !user.isGuest) {
    return (
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink href="/create" icon={<TreePine className="size-5" />}>Create Tree</ButtonLink>
        <ButtonLink href="/me" variant="outline">My Trees</ButtonLink>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <Link href="/sign-up" className="rounded-full bg-gold-400 px-5 py-2.5 text-ink-on-gold">Create account</Link>
      <Link href="/sign-in" className="rounded-full border border-gold-muted px-5 py-2.5">Sign in</Link>
    </div>
  );
}
