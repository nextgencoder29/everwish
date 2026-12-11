import type { Metadata } from "next";
import Link from "next/link";
import { AuthHero, Highlight } from "@/features/auth/components/auth-hero";
import { ForgotPasswordForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthHero
      title="Forgot your password?"
      lede={
        <p>
          Enter your email and we&apos;ll send you a reset link, so you can get back to your <Highlight>wish tree</Highlight>.
        </p>
      }
    >
      <ForgotPasswordForm />
      <Link href="/sign-in" className="text-center text-sm font-bold text-ember underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthHero>
  );
}
