"use server";

import { randomBytes } from "node:crypto";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { signIn, signOut } from "@/auth";
import type { AuthFormState } from "@/features/auth/schemas";
import { loginSchema, registrationSchema } from "@/features/auth/schemas";
import { createOwnerAccount } from "@/lib/db/prisma";
import { hashPassword } from "@/lib/auth/password";
import { consumeAuthAttempt } from "@/lib/auth/rate-limit";

export async function registerAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = registrationSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    organizationName: formData.get("organizationName"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the submitted details." };
  }

  const { name, email, password, organizationName } = parsed.data;
  if (!consumeAuthAttempt("registration", email, await headers()).allowed) {
    return { error: "Too many attempts. Please try again later." };
  }

  const passwordHash = await hashPassword(password);
  const baseSlug = organizationName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 75);
  const organizationSlug = `${baseSlug || "factory"}-${randomBytes(8).toString("hex")}`;

  try {
    await createOwnerAccount({
      email,
      name,
      passwordHash,
      organizationName,
      organizationSlug,
    });
  } catch {
    return { error: "We could not create the account with those details." };
  }

  return {
    success: true,
    message: "Your account and Owner workspace are ready. Sign in to continue.",
  };
}

export async function loginAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "Enter a valid email and password." };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/dashboard",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Email or password is incorrect." };
    }
    throw error;
  }

  return { error: "Email or password is incorrect." };
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
