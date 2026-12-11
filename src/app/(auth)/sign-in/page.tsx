import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthHero, Highlight, OrDivider } from "@/features/auth/components/auth-hero";
import { GoogleButton, SignInForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthHero
      active="sign-in"
      title="Welcome back to your wish tree!"
      lede={
        <p>
          Sign in to see your trees and the wishes waiting for you, decorate your tree, and make this Christmas truly{" "}
          <Highlight>unforgettable</Highlight>.
        </p>
      }
    >
      <Suspense fallback={<LoadingBlock />}>
        <SignInOptions searchParams={searchParams} />
      </Suspense>
    </AuthHero>
  );
}

async function SignInOptions({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  const signUpHref = nextPath ? `/sign-up?next=${encodeURIComponent(nextPath)}` : "/sign-up";
  return (
    <>
      <GoogleButton next={nextPath} />
      <OrDivider />
      <SignInForm next={nextPath} />
      <p className="text-center text-sm text-cream/80">
        New to Everwish?{" "}
        <Link href={signUpHref} className="font-bold text-ember underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
