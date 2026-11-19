import { randomUUID } from "node:crypto";

import type { z } from "zod";

import { getServerConfig, type ServerConfig } from "../config.server";
import {
  collectionDetailResponseSchema,
  collectionListResponseSchema,
  productDetailResponseSchema,
  productListResponseSchema,
  searchResponseSchema,
  suggestionsResponseSchema,
  type SearchResponse,
  type SuggestionsResponse,
} from "./schemas.server";

/*
 * The only code that talks to the catalogue API. It runs on the server, inside
 * route loaders; browsers never call the API directly and never learn its address.
 *
 * Each call makes exactly one HTTP request with a bounded timeout, and every
 * response is validated against the contract before it is returned.
 */

/** Why a catalogue request did not produce data. */
export type CatalogFailure =
  /** The resource does not exist, or is not published. */
  | "not-found"
  /** The API rejected the request, in practice an expired or malformed cursor. */
  | "invalid-request"
  /** Timeout, network failure, 5xx, or a response that breaks the contract. */
  | "unavailable";

export class CatalogError extends Error {
  override readonly name = "CatalogError";
  readonly kind: CatalogFailure;
  /** For "invalid-request": the query parameters the API rejected, when it said which. */
  readonly fields: readonly string[];

  constructor(kind: CatalogFailure, fields: readonly string[] = []) {
    super(`Catalogue request failed: ${kind}`);
    this.kind = kind;
    this.fields = fields;
  }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CURSOR = /^[A-Za-z0-9_-]+$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** Page size requested for product and collection lists. */
export const PAGE_SIZE = 24;

/** One structured line per failure. Never includes the API's address or response bodies. */
function logFailure(fields: Record<string, unknown>): void {
  console.error(JSON.stringify({ level: "error", service: "carpet-commerce-web", ...fields }));
}

type ApiConfig = Pick<ServerConfig, "catalogApiUrl" | "catalogApiTimeoutMs">;

async function get<T>(
  { catalogApiUrl, catalogApiTimeoutMs }: ApiConfig,
  path: string,
  schema: z.ZodType<T>,
  requestId: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${catalogApiUrl}/api/v1${path}`, {
      headers: { accept: "application/json", "x-request-id": requestId },
      signal: AbortSignal.timeout(catalogApiTimeoutMs),
      redirect: "error",
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logFailure({
      msg: timedOut ? "Catalogue API timed out" : "Catalogue API unreachable",
      requestId,
      path,
    });
    throw new CatalogError("unavailable");
  }

  if (response.status === 404) throw new CatalogError("not-found");
  if (response.status === 400) {
    const body = (await response.json().catch(() => null)) as {
      error?: { details?: { path?: unknown }[] };
    } | null;
    const fields = (body?.error?.details ?? []).flatMap((detail) =>
      typeof detail.path === "string" ? [detail.path] : [],
    );
    throw new CatalogError("invalid-request", fields);
  }
  if (!response.ok) {
    logFailure({ msg: "Catalogue API error", requestId, path, status: response.status });
    throw new CatalogError("unavailable");
  }

  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) {
    logFailure({
      msg: "Catalogue API response does not match the expected contract",
      requestId,
      path,
      fields: parsed.error.issues.slice(0, 5).map((issue) => issue.path.join(".")),
    });
    throw new CatalogError("unavailable");
  }
  return parsed.data;
}

function listQuery(cursor: string | null): string {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (cursor !== null) query.set("cursor", cursor);
  return `?${query.toString()}`;
}

/**
 * Reads `?cursor=` from a page URL. A value that could not have been issued by
 * the API is rejected here rather than forwarded. Search cursors may carry a
 * product name, so the shop allows them to be longer.
 */
export function readCursor(request: Request, maxLength = 512): string | null {
  const cursor = new URL(request.url).searchParams.get("cursor");
  if (cursor === null) return null;
  if (cursor.length > maxLength || !CURSOR.test(cursor)) throw new CatalogError("invalid-request");
  return cursor;
}

/** Longest search cursor accepted from a page URL. */
export const MAX_SEARCH_CURSOR = 2048;

export interface CatalogClient {
  listProducts(cursor: string | null): Promise<z.infer<typeof productListResponseSchema>>;
  getProduct(slug: string): Promise<z.infer<typeof productDetailResponseSchema>["data"]>;
  listCollections(cursor: string | null): Promise<z.infer<typeof collectionListResponseSchema>>;
  getCollection(
    slug: string,
    cursor: string | null,
  ): Promise<z.infer<typeof collectionDetailResponseSchema>>;
  /** Product discovery. `params` are the shop's canonical parameters (see discovery.ts). */
  search(params: URLSearchParams): Promise<SearchResponse>;
  suggest(q: string): Promise<SuggestionsResponse["data"]>;
}

export function createCatalogClient(config: ApiConfig, requestId: string): CatalogClient {
  // A slug that cannot exist is "not found" without asking the API.
  const requireSlug = (slug: string): string => {
    if (slug.length > 120 || !SLUG.test(slug)) throw new CatalogError("not-found");
    return slug;
  };

  return {
    listProducts: (cursor) =>
      get(config, `/products${listQuery(cursor)}`, productListResponseSchema, requestId),
    getProduct: async (slug) =>
      (await get(config, `/products/${requireSlug(slug)}`, productDetailResponseSchema, requestId))
        .data,
    listCollections: (cursor) =>
      get(config, `/collections${listQuery(cursor)}`, collectionListResponseSchema, requestId),
    // async, so a rejected slug is a rejected promise like every other failure.
    getCollection: async (slug, cursor) =>
      get(
        config,
        `/collections/${requireSlug(slug)}${listQuery(cursor)}`,
        collectionDetailResponseSchema,
        requestId,
      ),
    search: (params) => {
      const query = new URLSearchParams(params);
      query.set("limit", String(PAGE_SIZE));
      return get(config, `/search?${query.toString()}`, searchResponseSchema, requestId);
    },
    suggest: async (q) =>
      (
        await get(
          config,
          `/search/suggestions?${new URLSearchParams({ q }).toString()}`,
          suggestionsResponseSchema,
          requestId,
        )
      ).data,
  };
}

/**
 * A client bound to one incoming page request. The request ID is taken from an
 * upstream gateway when present, otherwise generated, and forwarded to the API
 * so one customer request can be followed across both services' logs.
 */
export function catalogFor(request: Request): CatalogClient {
  const incoming = request.headers.get("x-request-id");
  const requestId = incoming !== null && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  return createCatalogClient(getServerConfig(), requestId);
}
