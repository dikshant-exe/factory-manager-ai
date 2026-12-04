import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(320));

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const registrationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: emailSchema,
  password: z.string().min(12).max(128),
  organizationName: z.string().trim().min(2).max(160),
});

export type AuthFormState = {
  error?: string;
  message?: string;
  success?: boolean;
};
