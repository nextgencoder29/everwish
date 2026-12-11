import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthHero, Highlight } from "@/features/auth/components/auth-hero";
import { ResetPasswordForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";
import { getSessionUser } from "@/features/auth/dal";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from the recovery email via /auth/confirm, which creates a short-lived session. */
export default function ResetPasswordPage() {
  return (
    <AuthHero
      title="Choose a new password"
      lede={
        <p>
          Pick a new password and you&apos;re straight back to your <Highlight>wish tree</Highlight>.
        </p>
      }
    >
      <Suspense fallback={<LoadingBlock />}>
        <ResetPasswordContent />
      </Suspense>
    </AuthHero>
  );
}

async function ResetPasswordContent() {
  const user = await getSessionUser();
  if (!user || user.isGuest) {
    return (
      <div className="space-y-3 text-center" data-testid="reset-expired">
        <p className="text-sm text-cream/85">This password reset link is no longer valid.</p>
        <Link href="/forgot-password" className="text-sm font-bold text-ember underline-offset-4 hover:underline">
          Request a new link
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="text-sm text-cream/80">For {user.email ?? "your account"}</p>
      <ResetPasswordForm />
    </>
  );
}
