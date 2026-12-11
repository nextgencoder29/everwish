import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/auth/components/form-parts";
import { authErrorMessage } from "@/features/auth/errors";

export const metadata: Metadata = { title: "Sign-in problem" };

export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <AuthShell title="We couldn't sign you in">
      <Suspense fallback={null}>
        <Reason searchParams={searchParams} />
      </Suspense>
      <Link href="/sign-in" className="text-center text-sm text-gold-300 underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
}

async function Reason({ searchParams }: Pick<PageProps<"/auth/error">, "searchParams">) {
  const { reason } = await searchParams;
  const message =
    reason === "invalid_link" || reason === "missing_code"
      ? "This link is incomplete or invalid."
      : authErrorMessage({ code: typeof reason === "string" ? reason : null });
  return <p className="text-center text-sm text-mist" data-testid="auth-error-reason">{message}</p>;
}
