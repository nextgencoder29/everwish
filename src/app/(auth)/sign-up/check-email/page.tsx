import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/auth/components/form-parts";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage({ searchParams }: PageProps<"/sign-up/check-email">) {
  return (
    <AuthShell title="Check your email">
      <p className="text-center text-sm text-mist">
        We sent a confirmation link to{" "}
        <Suspense fallback={<span>your inbox</span>}>
          <Recipient searchParams={searchParams} />
        </Suspense>
        . Open it to finish creating your account.
      </p>
      <Link href="/sign-in" className="text-center text-sm text-gold-300 underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
}

async function Recipient({ searchParams }: Pick<PageProps<"/sign-up/check-email">, "searchParams">) {
  const { email } = await searchParams;
  return <strong className="text-snow" data-testid="check-email-address">{typeof email === "string" ? email : "your inbox"}</strong>;
}
