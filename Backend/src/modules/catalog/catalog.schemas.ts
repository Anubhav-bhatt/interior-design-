import { z } from "zod";

import { ValidationError } from "../../lib/errors.ts";

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 48;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Query string shared by every list endpoint. `strictObject` rejects unknown
 * parameters, so a filter this API does not support fails loudly instead of
 * being silently ignored.
 */
export const pageQuerySchema = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/, "Must be a whole number between 1 and 48")
    .transform(Number)
    .pipe(z.number().max(MAX_PAGE_SIZE, `Must be at most ${MAX_PAGE_SIZE}`))
    .default(DEFAULT_PAGE_SIZE),
  cursor: z.string().min(1).max(512).optional(),
});

/** For endpoints that take no query parameters at all. */
export const noQuerySchema = z.strictObject({});

export const slugParamsSchema = z.strictObject({
  slug: z
    .string()
    .max(120, "Must be at most 120 characters")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Must be lowercase letters, digits and single hyphens"),
});

/*
 * Cursors are opaque to clients: base64url-encoded JSON holding the sort key
 * of the last row returned. `k` names the list a cursor belongs to, so one
 * issued by a different endpoint is rejected rather than misread.
 */
const MAX_DATE_MS = 8.64e15;
const MAX_INT32 = 2_147_483_647;

export const productCursorSchema = z.strictObject({
  k: z.literal("p"),
  /** `published_at` in epoch milliseconds. */
  t: z.number().int().min(0).max(MAX_DATE_MS),
  id: z.string().regex(UUID),
});

export const collectionCursorSchema = z.strictObject({
  k: z.literal("c"),
  p: z.number().int().min(0).max(MAX_INT32),
  id: z.string().regex(UUID),
});

export const collectionProductCursorSchema = z.strictObject({
  k: z.literal("cp"),
  p: z.number().int().min(0).max(MAX_INT32),
  id: z.string().regex(UUID),
});

export function encodeCursor(value: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

/** Decodes and validates a client-supplied cursor, or throws a `ValidationError`. */
export function decodeCursor<T>(cursor: string | undefined, schema: z.ZodType<T>): T | null {
  if (cursor === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    return schema.parse(parsed);
  } catch {
    throw new ValidationError([{ path: "cursor", message: "Not a valid cursor for this list" }]);
  }
}

/** Validates request input, converting Zod issues into the API's 400 response. */
export function parseRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map((issue) => ({
      path: issue.path.join(".") || "(request)",
      message: issue.message,
    })),
  );
}
