import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { RegisterForm } from "@/features/auth/forms";

export default async function RegisterPage() {
  if (await auth()) redirect("/dashboard");

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-300">Start with a clear view</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">Create your workspace</h2>
      <p className="mb-7 mt-3 text-sm leading-6 text-slate-400">Your account will own the first organization. Invite teammates when you’re ready.</p>
      <RegisterForm />
    </div>
  );
}
