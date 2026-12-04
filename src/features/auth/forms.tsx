"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  loginAction,
  registerAction,
} from "@/features/auth/actions";
import type { AuthFormState } from "@/features/auth/schemas";

const initialState: AuthFormState = {};

function Feedback({ state }: { state: AuthFormState }) {
  if (!state.error && !state.message) return null;

  return (
    <p
      aria-live="polite"
      className={`rounded-lg border px-3 py-2.5 text-sm ${
        state.success
          ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200"
          : "border-rose-400/20 bg-rose-400/[0.07] text-rose-200"
      }`}
    >
      {state.message ?? state.error}
    </p>
  );
}

function Field({
  id,
  label,
  type = "text",
  autoComplete,
  minLength,
  maxLength,
}: {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-200">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        required
        className="w-full rounded-lg border border-white/10 bg-[#08111e] px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-blue-400/60 focus:ring-2 focus:ring-blue-400/10"
      />
    </div>
  );
}

function SubmitButton({ label, pending }: { label: string; pending: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-400 px-4 py-3 text-sm font-semibold text-[#07111e] transition hover:bg-blue-300 disabled:cursor-wait disabled:opacity-70"
    >
      {pending ? "Please wait…" : label}
      {!pending && <span aria-hidden="true">→</span>}
    </button>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, initialState);

  return (
    <form action={action} className="space-y-5">
      <Feedback state={state} />
      <Field id="email" label="Work email" type="email" autoComplete="email" maxLength={320} />
      <Field id="password" label="Password" type="password" autoComplete="current-password" maxLength={128} />
      <SubmitButton label="Sign in to your workspace" pending={pending} />
      <p className="text-center text-sm text-slate-500">
        New to Factory Manager AI?{" "}
        <Link href="/register" className="font-medium text-blue-300 hover:text-blue-200">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm() {
  const [state, action, pending] = useActionState(registerAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <Feedback state={state} />
      <Field id="name" label="Your name" autoComplete="name" minLength={2} maxLength={160} />
      <Field id="organizationName" label="Factory or organization" autoComplete="organization" minLength={2} maxLength={160} />
      <Field id="email" label="Work email" type="email" autoComplete="email" maxLength={320} />
      <Field id="password" label="Create password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
      <p className="-mt-1 text-xs leading-5 text-slate-500">Use at least 12 characters. Your password is stored as an Argon2id hash.</p>
      <SubmitButton label="Create your workspace" pending={pending} />
      {state.success ? (
        <p className="text-center text-sm text-slate-500">
          <Link href="/login" className="font-medium text-blue-300 hover:text-blue-200">Go to sign in →</Link>
        </p>
      ) : (
        <p className="text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-blue-300 hover:text-blue-200">Sign in</Link>
        </p>
      )}
    </form>
  );
}
