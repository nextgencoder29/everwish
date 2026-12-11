import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/features/auth/components/form-parts";
import { ResetPasswordForm } from "@/features/auth/components/auth-forms";
import { LoadingBlock } from "@/features/auth/components/loading";
import { getSessionUser } from "@/features/auth/dal";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from the recovery email via /auth/confirm, which creates a short-lived session. */
export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password">
      <Suspense fallback={<LoadingBlock />}>
        <ResetPasswordContent />
      </Suspense>
    </AuthShell>
  );
}

async function ResetPasswordContent() {
  const user = await getSessionUser();
  if (!user || user.isGuest) {
    return (
      <div className="space-y-3 text-center" data-testid="reset-expired">
        <p className="text-sm text-mist">This password reset link is no longer valid.</p>
        <Link href="/forgot-password" className="text-sm text-gold-300 underline-offset-4 hover:underline">
          Request a new link
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="text-center text-sm text-mist">For {user.email ?? "your account"}</p>
      <ResetPasswordForm />
    </>
  );
}
