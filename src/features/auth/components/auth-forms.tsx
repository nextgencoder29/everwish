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
import { Field, FormMessage, SubmitButton } from "./form-parts";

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
        className="w-full rounded-full border border-gold-muted px-4 py-2.5 text-snow disabled:opacity-60"
      >
        {pending ? "Opening Google…" : "Continue with Google"}
      </button>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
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
        <Link href="/forgot-password" className="text-gold-300 underline-offset-4 hover:underline">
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
