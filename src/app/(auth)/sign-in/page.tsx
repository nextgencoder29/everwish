import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/auth/components/form-parts";
import { GoogleButton, SignInForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to see your trees and wishes.">
      <Suspense fallback={<LoadingBlock />}>
        <SignInOptions searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function SignInOptions({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  const signUpHref = nextPath ? `/sign-up?next=${encodeURIComponent(nextPath)}` : "/sign-up";
  return (
    <>
      <GoogleButton next={nextPath} />
      <p className="text-center text-xs tracking-widest text-mist uppercase">or</p>
      <SignInForm next={nextPath} />
      <p className="text-center text-sm text-mist">
        New to Everwish?{" "}
        <Link href={signUpHref} className="text-gold-300 underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
