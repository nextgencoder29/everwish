import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthHero, Highlight } from "@/features/auth/components/auth-hero";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage({ searchParams }: PageProps<"/sign-up/check-email">) {
  return (
    <AuthHero
      active="sign-up"
      title="Check your email"
      lede={
        <p>
          One last step and your <Highlight>wish tree</Highlight> is ready to grow.
        </p>
      }
    >
      <p className="text-base leading-relaxed text-cream/85">
        We sent a confirmation link to{" "}
        <Suspense fallback={<span>your inbox</span>}>
          <Recipient searchParams={searchParams} />
        </Suspense>
        . Open it to finish creating your account.
      </p>
      <Link href="/sign-in" className="text-sm font-bold text-ember underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthHero>
  );
}

async function Recipient({ searchParams }: Pick<PageProps<"/sign-up/check-email">, "searchParams">) {
  const { email } = await searchParams;
  return <strong className="text-ember" data-testid="check-email-address">{typeof email === "string" ? email : "your inbox"}</strong>;
}
