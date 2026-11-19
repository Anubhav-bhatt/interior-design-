import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { CatalogError, createCatalogClient, readCursor } from "~/lib/catalog/client.server";

import collectionMonsoon from "./fixtures/api/collection-monsoon.json";
import collections from "./fixtures/api/collections.json";
import productColourStudy from "./fixtures/api/product-colour-study.json";
import products from "./fixtures/api/products.json";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server;
let apiUrl: string;
let handler: Handler;
const seen: { url: string; requestId: string | undefined }[] = [];

const json =
  (body: unknown, status = 200): Handler =>
  (_request, response) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };

beforeAll(async () => {
  server = createServer((request, response) => {
    seen.push({ url: request.url ?? "", requestId: request.headers["x-request-id"] as string });
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

afterEach(() => {
  seen.length = 0;
  vi.restoreAllMocks();
});

const client = (timeoutMs = 2_000) =>
  createCatalogClient({ catalogApiUrl: apiUrl, catalogApiTimeoutMs: timeoutMs }, "request-id-1234");

/** Resolves with the failure kind of a rejected catalogue call. */
async function failure(call: Promise<unknown>): Promise<string> {
  try {
    await call;
  } catch (error) {
    if (error instanceof CatalogError) return error.kind;
    throw error;
  }
  throw new Error("Expected the call to fail");
}

describe("catalogue client: successful requests", () => {
  it("makes exactly one request per call, to the versioned endpoint, with the request ID", async () => {
    handler = json(products);

    const page = await client().listProducts(null);

    expect(page.data).toHaveLength(5);
    expect(seen).toEqual([{ url: "/api/v1/products?limit=24", requestId: "request-id-1234" }]);
  });

  it("passes a cursor through unchanged", async () => {
    handler = json(products);

    await client().listProducts("eyJrIjoicCJ9");

    expect(seen[0]?.url).toBe("/api/v1/products?limit=24&cursor=eyJrIjoicCJ9");
  });

  it("requests a product, the collections and one collection", async () => {
    handler = json(productColourStudy);
    expect((await client().getProduct("synthetic-colour-study")).variants).toHaveLength(3);

    handler = json(collections);
    expect((await client().listCollections(null)).data).toHaveLength(2);

    handler = json(collectionMonsoon);
    expect(
      (await client().getCollection("synthetic-monsoon-edit", null)).data.products,
    ).toHaveLength(3);

    expect(seen.map((request) => request.url)).toEqual([
      "/api/v1/products/synthetic-colour-study",
      "/api/v1/collections?limit=24",
      "/api/v1/collections/synthetic-monsoon-edit?limit=24",
    ]);
  });
});

describe("catalogue client: failures", () => {
  it("reports 404 as not-found", async () => {
    handler = json({ error: { code: "NOT_FOUND" } }, 404);

    expect(await failure(client().getProduct("synthetic-nothing"))).toBe("not-found");
  });

  it("treats a slug that cannot exist as not-found without calling the API", async () => {
    handler = json(productColourStudy);

    for (const slug of ["Bad_Slug", "../admin", "a".repeat(121), "has space", ""]) {
      expect(await failure(client().getProduct(slug)), slug).toBe("not-found");
      expect(await failure(client().getCollection(slug, null)), slug).toBe("not-found");
    }
    expect(seen).toEqual([]);
  });

  it("reports 400 as an invalid request", async () => {
    handler = json({ error: { code: "VALIDATION_ERROR" } }, 400);

    expect(await failure(client().listProducts("expired"))).toBe("invalid-request");
  });

  it.each([500, 502, 503])("reports %d as unavailable", async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    handler = json({ error: { code: "SERVICE_UNAVAILABLE" } }, status);

    expect(await failure(client().listProducts(null))).toBe("unavailable");
  });

  it("gives up after the timeout instead of waiting on a slow API", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    handler = () => undefined; // never answers

    const started = Date.now();
    expect(await failure(client(150).listProducts(null))).toBe("unavailable");
    expect(Date.now() - started).toBeLessThan(1_500);
  });

  it("reports an unreachable API as unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unreachable = createCatalogClient(
      { catalogApiUrl: "http://127.0.0.1:1", catalogApiTimeoutMs: 1_000 },
      "request-id-1234",
    );

    expect(await failure(unreachable.listProducts(null))).toBe("unavailable");
  });

  it("refuses to follow redirects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    handler = (_request, response) => {
      response.writeHead(302, { location: "http://127.0.0.1:1/elsewhere" });
      response.end();
    };

    expect(await failure(client().listProducts(null))).toBe("unavailable");
  });

  it.each([
    ["a body that is not JSON", "<html>gateway error</html>"],
    ["a different shape", JSON.stringify({ items: [] })],
    [
      "a product with no variants",
      JSON.stringify({ data: { ...productColourStudy.data, variants: [] } }),
    ],
    [
      "a price that is not a whole number of paise",
      JSON.stringify({
        ...products,
        data: [{ ...products.data[0], price: { currency: "INR", fromPaise: 480.5, toPaise: 900 } }],
      }),
    ],
    [
      "a currency other than INR",
      JSON.stringify({
        ...products,
        data: [{ ...products.data[0], price: { currency: "USD", fromPaise: 1, toPaise: 2 } }],
      }),
    ],
    [
      "an availability this release does not understand",
      JSON.stringify({ ...products, data: [{ ...products.data[0], availability: "preorder" }] }),
    ],
  ])("reports %s as unavailable rather than rendering it", async (_label, body) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    handler = (_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(body);
    };

    const call = body.includes("variants")
      ? client().getProduct("synthetic-colour-study")
      : client().listProducts(null);
    expect(await failure(call)).toBe("unavailable");
    expect(logged).toHaveBeenCalledOnce();
  });

  it("logs failures without the API's address or any response body", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    handler = json({ error: { message: "password=hunter2 at db.internal" } }, 500);

    await failure(client().listProducts(null));

    const line = String(logged.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({
      level: "error",
      requestId: "request-id-1234",
      status: 500,
    });
    expect(line).not.toMatch(/127\.0\.0\.1|hunter2|db\.internal/);
  });

  it("tolerates fields the API adds later", async () => {
    handler = json({
      ...products,
      data: products.data.map((product) => ({ ...product, addedLater: true })),
      page: { ...products.page, total: 5 },
    });

    expect((await client().listProducts(null)).data).toHaveLength(5);
  });
});

describe("readCursor", () => {
  const request = (query: string) => new Request(`http://localhost/shop${query}`);

  it("returns null when there is no cursor", () => {
    expect(readCursor(request(""))).toBeNull();
    expect(readCursor(request("?utm_source=newsletter"))).toBeNull();
  });

  it("returns a cursor that looks like one the API issues", () => {
    expect(readCursor(request("?cursor=eyJrIjoicCIsInQiOjF9"))).toBe("eyJrIjoicCIsInQiOjF9");
  });

  it.each([
    "?cursor=",
    "?cursor=%3Cscript%3E",
    "?cursor=a+b",
    `?cursor=${"a".repeat(513)}`,
    "?cursor=a/b",
  ])("rejects %s without forwarding it", (query) => {
    expect(() => readCursor(request(query))).toThrow(CatalogError);
  });
});
