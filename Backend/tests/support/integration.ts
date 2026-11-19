import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import pg from "pg";
import { inject } from "vitest";

import { createApp } from "../../src/app.ts";
import {
  createDatabase,
  type DatabaseOptions,
  type PostgresDatabase,
} from "../../src/db/database.ts";
import { createCartRepository } from "../../src/db/repositories/cart.repository.ts";
import { createCatalogRepository } from "../../src/db/repositories/catalog.repository.ts";
import { createEnquiryRepository } from "../../src/db/repositories/enquiry.repository.ts";
import { createIdentityRepository } from "../../src/db/repositories/identity.repository.ts";
import { createSearchRepository } from "../../src/db/repositories/search.repository.ts";
import { createLogger } from "../../src/lib/logger.ts";
import { createMemoryMailer, type Mailer } from "../../src/lib/mailer.ts";
import { cartIdentityHooks } from "../../src/modules/cart/cart.router.ts";
import { createCartService } from "../../src/modules/cart/cart.service.ts";
import { createCatalogService } from "../../src/modules/catalog/catalog.service.ts";
import { createEnquiryService } from "../../src/modules/enquiry/enquiry.service.ts";
import {
  createIdentityService,
  DEFAULT_POLICY,
  type IdentityService,
} from "../../src/modules/identity/identity.service.ts";
import { createSearchService } from "../../src/modules/search/search.service.ts";
import {
  createTestDatabase,
  databaseUrl,
  dropTestDatabase,
  TEST_DATABASE_PREFIX,
} from "./test-database.ts";

export interface TestDatabase {
  readonly name: string;
  readonly url: string;
  /** The application's own database layer, pointed at this disposable database. */
  readonly database: PostgresDatabase;
  /** A separate raw connection for test setup and inspection. */
  readonly admin: pg.Pool;
  close(): Promise<void>;
}

/**
 * Gives a test file its own database. By default it is cloned from the
 * migrated template; pass `empty: true` to start with no schema at all.
 */
export async function openTestDatabase(
  label: string,
  options: DatabaseOptions & { poolMax?: number; empty?: boolean } = {},
): Promise<TestDatabase> {
  const { serverUrl, runId, template } = inject("testDatabase");
  const name = `${TEST_DATABASE_PREFIX}${runId}_${label}_${randomBytes(2).toString("hex")}`;
  await createTestDatabase(serverUrl, name, options.empty === true ? undefined : template);

  const url = databaseUrl(serverUrl, name);
  const database = createDatabase(
    {
      url,
      poolMax: options.poolMax ?? 5,
      connectionTimeoutMs: 5_000,
      idleTimeoutMs: 10_000,
      queryTimeoutMs: 10_000,
    },
    createLogger("silent"),
    options.onQuery === undefined ? {} : { onQuery: options.onQuery },
  );
  const admin = new pg.Pool({ connectionString: url, max: 2 });

  return {
    name,
    url,
    database,
    admin,
    async close() {
      await admin.end();
      await database.close();
      await dropTestDatabase(serverUrl, name);
    },
  };
}

/** The storefront origin that test requests claim; the only one the test app accepts. */
export const TEST_ORIGIN = "http://storefront.test";

export const TEST_SESSION_POLICY = {
  ...DEFAULT_POLICY,
  idleMs: 7 * 24 * 60 * 60 * 1000,
  absoluteMs: 30 * 24 * 60 * 60 * 1000,
  publicSiteUrl: TEST_ORIGIN,
};

export interface TestAppOptions {
  mailer?: Mailer;
  trustProxy?: number;
  /** Receives the identity service, to await background work in tests. */
  onIdentity?: (service: IdentityService) => void;
}

/** The real application, wired to the given database exactly as `server.ts` wires it. */
export function createCatalogApp(
  database: PostgresDatabase,
  options: TestAppOptions = {},
): Express {
  const identity = createIdentityService(
    createIdentityRepository(database.orm),
    options.mailer ?? createMemoryMailer(),
    TEST_SESSION_POLICY,
    createLogger("silent"),
  );
  options.onIdentity?.(identity);
  const cart = createCartService(createCartRepository(database.orm));
  return createApp({
    logger: createLogger("silent"),
    database,
    databaseRequired: true,
    isShuttingDown: () => false,
    trustProxy: options.trustProxy ?? 0,
    catalog: createCatalogService(createCatalogRepository(database.orm)),
    search: createSearchService(createSearchRepository(database.orm)),
    identity: {
      service: identity,
      http: {
        allowedOrigins: [TEST_ORIGIN],
        cookieSecure: false,
        trustsProxy: (options.trustProxy ?? 0) > 0,
        hooks: cartIdentityHooks(cart, {
          cookieSecure: false,
          sessionIdleMs: TEST_SESSION_POLICY.idleMs,
        }),
      },
    },
    cart: {
      service: cart,
      http: {
        allowedOrigins: [TEST_ORIGIN],
        cookieSecure: false,
        sessionIdleMs: TEST_SESSION_POLICY.idleMs,
      },
    },
    enquiries: {
      service: createEnquiryService(
        createEnquiryRepository(database.orm),
        createIdentityRepository(database.orm),
      ),
      http: { allowedOrigins: [TEST_ORIGIN], trustsProxy: (options.trustProxy ?? 0) > 0 },
    },
  });
}

export interface RunningApp {
  readonly baseUrl: string;
  close(): Promise<void>;
}

/** Serves an app over real HTTP on an ephemeral loopback port. */
export async function serve(app: Express): Promise<RunningApp> {
  const server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => {
      resolve(instance);
    });
  });
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}

export interface JsonResponse<T> {
  status: number;
  headers: Headers;
  body: T;
  text: string;
}

export async function getJson<T = unknown>(
  url: string,
  init?: RequestInit,
): Promise<JsonResponse<T>> {
  const response = await fetch(url, init);
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: JSON.parse(text) as T, text };
}

/** Resolves with the driver's error code and constraint name for a rejected statement. */
export async function violation(
  statement: PromiseLike<unknown>,
): Promise<{ code: string | undefined; constraint: string | undefined }> {
  try {
    await statement;
  } catch (error) {
    const cause = ((error as { cause?: unknown }).cause ?? error) as {
      code?: string;
      constraint?: string;
    };
    return { code: cause.code, constraint: cause.constraint };
  }
  throw new Error("Expected the statement to violate a constraint, but it succeeded.");
}
