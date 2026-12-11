import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthHero, Highlight, OrDivider } from "@/features/auth/components/auth-hero";
import { GoogleButton, SignUpForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <AuthHero
      active="sign-up"
      title="Grow the wish tree of your dreams!"
      lede={
        <p>
          Create your account, make your wish tree and share it with friends. Every wish they leave turns this Christmas into
          something <Highlight>unforgettable</Highlight>.
        </p>
      }
    >
      <Suspense fallback={<LoadingBlock />}>
        <SignUpOptions searchParams={searchParams} />
      </Suspense>
    </AuthHero>
  );
}

async function SignUpOptions({ searchParams }: Pick<PageProps<"/sign-up">, "searchParams">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  return (
    <>
      <GoogleButton next={nextPath} />
      <OrDivider />
      <SignUpForm next={nextPath} />
      <p className="text-center text-sm text-cream/80">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-bold text-ember underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
