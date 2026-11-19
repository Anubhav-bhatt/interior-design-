import { z } from "zod";

import { TOKEN_PATTERN } from "./secrets.ts";

/*
 * Request bodies for sign-in, registration and account changes. All are strict
 * objects: an unexpected field (an `id`, a `status`) is a 400, never ignored,
 * so no request can name another customer or change what it should not.
 */

/** Trimmed and lower-cased: one account per address, whatever its capitalisation. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Use at most 254 characters")
  .pipe(z.email("Enter a valid email address"));

/** Policy (length, common passwords) is applied by the service, which knows the email. */
const passwordInput = z.string().min(1, "Enter a password").max(512, "Too long");

const nameSchema = z
  .string()
  .trim()
  .max(80, "Use at most 80 characters")
  .transform((value) => (value === "" ? null : value));

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: passwordInput,
  name: nameSchema.optional(),
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: passwordInput,
});

export const profileSchema = z.strictObject({
  name: z.union([nameSchema, z.null()]),
});

export const passwordChangeSchema = z.strictObject({
  currentPassword: passwordInput,
  newPassword: passwordInput,
});

export const resetRequestSchema = z.strictObject({ email: emailSchema });

const token = z.string().regex(TOKEN_PATTERN, "Not a valid link");

export const resetConfirmSchema = z.strictObject({ token, password: passwordInput });

export const verifyConfirmSchema = z.strictObject({ token });
