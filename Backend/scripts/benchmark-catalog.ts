/**
 * Measures the catalogue API against a large SYNTHETIC catalogue.
 *
 *   npm run perf:catalog --workspace Backend
 *
 * Creates a disposable database, migrates it, loads 10,000 generated products,
 * serves the real application over HTTP on a loopback port, and reports
 * latency percentiles and the EXPLAIN ANALYZE output of the real queries.
 * The database is dropped afterwards. The development database is never touched.
 *
 * Environment: BENCH_PRODUCTS (10000), BENCH_REQUESTS (2000 per endpoint),
 * BENCH_CONCURRENCY (20), BENCH_POOL_MAX (10).
 */
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { performance } from "node:perf_hooks";

import pg from "pg";

import { createApp } from "../src/app.ts";
import { createDatabase } from "../src/db/database.ts";
import { runMigrations } from "../src/db/migrations.ts";
import { createCatalogRepository } from "../src/db/repositories/catalog.repository.ts";
import { createLogger } from "../src/lib/logger.ts";
import { encodeCursor } from "../src/modules/catalog/catalog.schemas.ts";
import { createCatalogService } from "../src/modules/catalog/catalog.service.ts";
import { seedLargeCatalog } from "../tests/support/large-catalog.ts";
import {
  createTestDatabase,
  databaseUrl,
  dropTestDatabase,
  newRunId,
  resolveServerUrl,
  TEST_DATABASE_PREFIX,
} from "../tests/support/test-database.ts";

const setting = (name: string, fallback: number): number => {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
};

const PRODUCTS = setting("BENCH_PRODUCTS", 10_000);
const REQUESTS = setting("BENCH_REQUESTS", 2_000);
const CONCURRENCY = setting("BENCH_CONCURRENCY", 20);
const POOL_MAX = setting("BENCH_POOL_MAX", 10);

interface Statement {
  sql: string;
  params: unknown[];
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
}

/** Sends `total` requests, `CONCURRENCY` at a time, and returns each latency in ms. */
async function load(
  urls: string[],
  total: number,
): Promise<{ latencies: number[]; seconds: number }> {
  const latencies: number[] = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < total) {
        const url = urls[next % urls.length];
        if (url === undefined) throw new Error("No URLs to request");
        next += 1;
        const before = performance.now();
        const response = await fetch(url);
        await response.arrayBuffer();
        if (response.status !== 200) throw new Error(`${response.status} from ${url}`);
        latencies.push(performance.now() - before);
      }
    }),
  );
  return {
    latencies: latencies.sort((a, b) => a - b),
    seconds: (performance.now() - started) / 1000,
  };
}

async function main(): Promise<void> {
  const serverUrl = resolveServerUrl();
  const name = `${TEST_DATABASE_PREFIX}${newRunId()}_bench`;
  const url = databaseUrl(serverUrl, name);
  const captured: Statement[] = [];

  await createTestDatabase(serverUrl, name);
  const admin = new pg.Client({ connectionString: url });
  const database = createDatabase(
    {
      url,
      poolMax: POOL_MAX,
      connectionTimeoutMs: 5_000,
      idleTimeoutMs: 30_000,
      queryTimeoutMs: 10_000,
    },
    createLogger("silent"),
    { onQuery: (sql, params) => captured.push({ sql, params }) },
  );
  let server: Server | undefined;

  try {
    await runMigrations(url);
    await admin.connect();
    const seedStarted = performance.now();
    await seedLargeCatalog(admin, PRODUCTS);
    const seedSeconds = (performance.now() - seedStarted) / 1000;

    const counts = (
      await admin.query<Record<string, string>>(`
        SELECT (SELECT count(*) FROM products) AS products,
               (SELECT count(*) FROM products p WHERE p.status = 'published' AND EXISTS (
                  SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.status = 'published')) AS public_products,
               (SELECT count(*) FROM product_variants) AS variants,
               (SELECT count(*) FROM product_media) AS media,
               (SELECT count(*) FROM product_collections) AS collection_links,
               (SELECT version()) AS postgres`)
    ).rows[0];

    const app = createApp({
      logger: createLogger("silent"),
      database,
      databaseRequired: true,
      isShuttingDown: () => false,
      catalog: createCatalogService(createCatalogRepository(database.orm)),
    });
    server = await new Promise<Server>((resolve) => {
      const instance = app.listen(0, "127.0.0.1", () => {
        resolve(instance);
      });
    });
    const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

    // Cursors spread evenly through the catalogue, so "deep" pages are measured too.
    const anchors = await admin.query<{ ms: string; id: string }>(`
      SELECT (extract(epoch from published_at) * 1000)::bigint AS ms, id FROM (
        SELECT published_at, id, row_number() OVER (ORDER BY published_at DESC, id DESC) AS rn
        FROM products WHERE status = 'published') ranked
      WHERE rn % 97 = 0`);
    const deepPages = anchors.rows.map(
      (row) =>
        `${api}/products?limit=24&cursor=${encodeCursor({ k: "p", t: Number(row.ms), id: row.id })}`,
    );
    const slugs = Array.from(
      { length: 500 },
      (_, index) => `synthetic-rug-${String(1 + ((index * 19) % PRODUCTS)).padStart(5, "0")}`,
    ).filter((slug) => Number(slug.slice(-5)) % 10 !== 0 && Number(slug.slice(-5)) % 50 !== 7);
    const collectionSlugs = Array.from(
      { length: 20 },
      (_, index) => `synthetic-collection-${String(index + 1).padStart(2, "0")}`,
    );

    const scenarios: [string, string[]][] = [
      ["GET /products (first page, limit 24)", [`${api}/products`]],
      ["GET /products (first page, limit 48)", [`${api}/products?limit=48`]],
      ["GET /products (pages throughout the catalogue)", deepPages],
      ["GET /products/:slug", slugs.map((slug) => `${api}/products/${slug}`)],
      ["GET /collections", [`${api}/collections`]],
      [
        "GET /collections/:slug (limit 24)",
        collectionSlugs.map((slug) => `${api}/collections/${slug}`),
      ],
    ];

    console.log("# Catalogue benchmark (SYNTHETIC data)\n");
    console.log(
      `Machine: ${os.cpus()[0]?.model ?? "unknown CPU"}, ${os.cpus().length} cores, Node ${process.version}`,
    );
    console.log(
      `PostgreSQL: ${counts?.postgres?.split(" on ")[0] ?? "unknown"} (local Docker container)`,
    );
    console.log(
      `Data: ${counts?.products} products (${counts?.public_products} public), ${counts?.variants} variants, ` +
        `${counts?.media} media, ${counts?.collection_links} collection links; seeded in ${seedSeconds.toFixed(1)}s`,
    );
    console.log(
      `Load: ${REQUESTS} requests per endpoint, ${CONCURRENCY} concurrent clients over loopback HTTP, pool max ${POOL_MAX}\n`,
    );

    console.log("| Endpoint | p50 ms | p95 ms | p99 ms | max ms | req/s |");
    console.log("| --- | ---: | ---: | ---: | ---: | ---: |");
    let peakConnections = 0;
    const sampler = setInterval(() => {
      peakConnections = Math.max(peakConnections, database.poolStats().total);
    }, 2);
    for (const [label, urls] of scenarios) {
      await load(urls, Math.min(200, REQUESTS)); // warm-up, discarded
      const { latencies, seconds } = await load(urls, REQUESTS);
      console.log(
        `| ${label} | ${percentile(latencies, 50).toFixed(1)} | ${percentile(latencies, 95).toFixed(1)} | ` +
          `${percentile(latencies, 99).toFixed(1)} | ${(latencies.at(-1) ?? NaN).toFixed(1)} | ${(REQUESTS / seconds).toFixed(0)} |`,
      );
    }
    clearInterval(sampler);
    console.log(`\nPeak open database connections: ${peakConnections} (limit ${POOL_MAX})`);

    // EXPLAIN ANALYZE of the real statements behind three representative requests.
    const explained: [string, string][] = [
      [
        "Product list, deep page",
        deepPages.at(Math.floor(deepPages.length * 0.8)) ?? `${api}/products`,
      ],
      ["Product detail", `${api}/products/${slugs[0]}`],
      ["Collection detail", `${api}/collections/${collectionSlugs[2]}?limit=24`],
    ];
    for (const [label, target] of explained) {
      captured.length = 0;
      await (await fetch(target)).arrayBuffer();
      const statements = captured.filter((statement) => /^select/i.test(statement.sql));
      console.log(`\n## ${label}: ${statements.length} SELECT statements`);
      for (const [index, statement] of statements.entries()) {
        const plan = await admin.query<{ "QUERY PLAN": string }>(
          `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING ON) ${statement.sql}`,
          statement.params,
        );
        console.log(`\n### Statement ${index + 1}\n`);
        console.log("```");
        console.log(plan.rows.map((row) => row["QUERY PLAN"]).join("\n"));
        console.log("```");
      }
    }
  } finally {
    if (server !== undefined) {
      server.closeAllConnections();
      await new Promise<void>((resolve) =>
        server?.close(() => {
          resolve();
        }),
      );
    }
    await admin.end().catch(() => undefined);
    await database.close();
    await dropTestDatabase(serverUrl, name);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
