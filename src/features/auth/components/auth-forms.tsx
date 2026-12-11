"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type SignInInput,
  type SignUpInput,
} from "../schemas";
import {
  requestPasswordReset,
  signIn,
  signInWithGoogle,
  signUp,
  updatePassword,
  type ActionResult,
} from "../actions";
import { Field, FormMessage, SubmitButton, useAuthTone } from "./form-parts";

/** Applies server-side field errors to the form and returns the form-level message. */
function applyResult<T extends FieldValues>(result: ActionResult | undefined, setError: UseFormSetError<T>) {
  if (!result || result.ok) return null;
  for (const [field, messages] of Object.entries(result.fieldErrors ?? {})) {
    setError(field as Path<T>, { message: messages[0] });
  }
  return result.error;
}

export function GoogleButton({ next }: { next?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const festive = useAuthTone() === "festive";
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await signInWithGoogle(next);
            if (r && !r.ok) setError(r.error);
          })
        }
        className={
          festive
            ? "flex w-full items-center justify-center gap-3 rounded-[1.4rem] border border-cream/30 bg-cream/[0.06] px-6 py-3.5 font-semibold text-cream transition hover:border-cream/60 hover:bg-cream/10 disabled:opacity-60"
            : "w-full rounded-full border border-gold-muted px-4 py-2.5 text-snow disabled:opacity-60"
        }
      >
        {festive ? <GoogleMark /> : null}
        {pending ? "Opening Google…" : "Continue with Google"}
      </button>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-5">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.7-.4-3.9z" />
    </svg>
  );
}

export function SignUpForm({ next }: { next?: string }) {
  const [pending, start] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        start(async () => setFormError(applyResult(await signUp(values, next), setError))),
      )}
    >
      <Field label="Your name" autoComplete="name" {...register("displayName")} error={errors.displayName?.message} />
      <Field label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
      <Field label="Password" type="password" autoComplete="new-password" {...register("password")} error={errors.password?.message} />
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      <SubmitButton pending={pending}>Create account</SubmitButton>
    </form>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const festive = useAuthTone() === "festive";
  const [pending, start] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        start(async () => setFormError(applyResult(await signIn(values, next), setError))),
      )}
    >
      <Field label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
      <Field label="Password" type="password" autoComplete="current-password" {...register("password")} error={errors.password?.message} />
      <div className="text-right text-sm">
        <Link href="/forgot-password" className={`font-semibold underline-offset-4 hover:underline ${festive ? "text-gilt" : "text-gold-300"}`}>
          Forgot password?
        </Link>
      </div>
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      <SubmitButton pending={pending}>Sign in</SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  if (result?.ok) return <FormMessage kind="success">{result.message}</FormMessage>;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        start(async () => {
          const r = await requestPasswordReset(values);
          applyResult(r, setError);
          setResult(r);
        }),
      )}
    >
      <Field label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
      {result && !result.ok ? <FormMessage kind="error">{result.error}</FormMessage> : null}
      <SubmitButton pending={pending}>Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [pending, start] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((values) =>
        start(async () => setFormError(applyResult(await updatePassword(values), setError))),
      )}
    >
      <Field label="New password" type="password" autoComplete="new-password" {...register("password")} error={errors.password?.message} />
      <Field label="Confirm new password" type="password" autoComplete="new-password" {...register("confirmPassword")} error={errors.confirmPassword?.message} />
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      <SubmitButton pending={pending}>Save new password</SubmitButton>
    </form>
  );
}
