import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/auth/components/form-parts";
import { GoogleButton, SignUpForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <AuthShell title="Create your account" subtitle="Make your wish tree and share it with friends.">
      <Suspense fallback={<LoadingBlock />}>
        <SignUpOptions searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function SignUpOptions({ searchParams }: Pick<PageProps<"/sign-up">, "searchParams">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  return (
    <>
      <GoogleButton next={nextPath} />
      <p className="text-center text-xs tracking-widest text-mist uppercase">or</p>
      <SignUpForm next={nextPath} />
      <p className="text-center text-sm text-mist">
        Already have an account?{" "}
        <Link href="/sign-in" className="text-gold-300 underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
