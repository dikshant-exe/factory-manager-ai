import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { LoginForm } from "@/features/auth/forms";

export default async function LoginPage() {
  if (await auth()) redirect("/dashboard");

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-300">Welcome back</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">Sign in to your workspace</h2>
      <p className="mb-8 mt-3 text-sm leading-6 text-slate-400">Pick up where your team left off.</p>
      <LoginForm />
    </div>
  );
}
