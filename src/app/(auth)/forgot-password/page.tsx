import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/features/auth/components/form-parts";
import { ForgotPasswordForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your email and we'll send you a reset link.">
      <ForgotPasswordForm />
      <Link href="/sign-in" className="text-center text-sm text-gold-300 underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
