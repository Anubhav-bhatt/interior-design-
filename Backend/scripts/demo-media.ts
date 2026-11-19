/**
 * Attaches the licensed DEMONSTRATION images listed in Frontend/media/manifest.json
 * to the synthetic test products in a development database.
 *
 *   npm run db:demo-media --workspace Backend -- --confirm
 *
 * Development only. It:
 *   - refuses production, any database other than the local carpet_commerce_dev
 *     (or a disposable test database), and runs only with --confirm;
 *   - touches only products whose slug starts with "synthetic-", and only
 *     manifest entries in the "demo" category with keys under "demo/";
 *   - runs in one transaction and never deletes anything;
 *   - is idempotent: a second run changes nothing.
 *
 * The synthetic fixtures' own media rows point at files that were never
 * created (keys under "synthetic/"). They are kept, but moved behind the
 * demonstration images (position + 10) so a product's first image is one that
 * exists. Product, variant, price and inventory rows are never modified.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { and, eq, like, lt, sql } from "drizzle-orm";

import { loadConfig } from "../src/config/env.ts";
import { createDatabase, describeDatabaseError, type Orm } from "../src/db/database.ts";
import { productMedia, products } from "../src/db/schema/index.ts";
import { createLogger } from "../src/lib/logger.ts";
import { isDisposable } from "../tests/support/test-database.ts";

export const MANIFEST_PATH = path.resolve(
  import.meta.dirname,
  "../../Frontend/media/manifest.json",
);
const PLACEHOLDER_OFFSET = 10;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

interface ManifestAsset {
  key: string;
  category: string;
  alt: string;
  generated?: { width: number; height: number };
  use: { products?: { slug: string; position: number }[] };
}

export interface DemoMediaResult {
  inserted: number;
  updated: number;
  unchanged: number;
  placeholdersMoved: number;
  missingProducts: string[];
}

export function readDemoPlacements(file: string = MANIFEST_PATH) {
  const manifest = JSON.parse(readFileSync(file, "utf8")) as { assets: ManifestAsset[] };
  return manifest.assets.flatMap((asset) =>
    (asset.use.products ?? []).map((use) => ({ asset, slug: use.slug, position: use.position })),
  );
}

/** Refuses anything that is not a demonstration image on a synthetic product. */
function assertPlacement(placement: ReturnType<typeof readDemoPlacements>[number]): void {
  const { asset, slug, position } = placement;
  if (asset.category !== "demo" || !asset.key.startsWith("demo/")) {
    throw new Error(
      `Refusing ${asset.key}: only "demo" images under demo/ may be attached by this command.`,
    );
  }
  if (!slug.startsWith("synthetic-")) {
    throw new Error(
      `Refusing to attach ${asset.key} to "${slug}": only synthetic test products are allowed.`,
    );
  }
  if (!Number.isInteger(position) || position < 0 || position >= PLACEHOLDER_OFFSET) {
    throw new Error(`Refusing ${asset.key}: position must be 0–${PLACEHOLDER_OFFSET - 1}.`);
  }
  if (asset.generated === undefined)
    throw new Error(`${asset.key} has not been built (npm run media:build).`);
}

export async function importDemoMedia(
  orm: Orm,
  placements: ReturnType<typeof readDemoPlacements>,
): Promise<DemoMediaResult> {
  for (const placement of placements) assertPlacement(placement);

  return orm.transaction(async (tx) => {
    const result: DemoMediaResult = {
      inserted: 0,
      updated: 0,
      unchanged: 0,
      placeholdersMoved: 0,
      missingProducts: [],
    };
    const moved = new Set<string>();

    for (const { asset, slug, position } of placements) {
      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.slug, slug))
        .limit(1);
      if (product === undefined) {
        if (!result.missingProducts.includes(slug)) result.missingProducts.push(slug);
        continue;
      }

      if (!moved.has(product.id)) {
        moved.add(product.id);
        const shifted = await tx
          .update(productMedia)
          .set({ position: sql`${productMedia.position} + ${PLACEHOLDER_OFFSET}` })
          .where(
            and(
              eq(productMedia.productId, product.id),
              like(productMedia.storageKey, "synthetic/%"),
              lt(productMedia.position, PLACEHOLDER_OFFSET),
            ),
          )
          .returning({ id: productMedia.id });
        result.placeholdersMoved += shifted.length;
      }

      const values = {
        altText: asset.alt,
        widthPx: asset.generated?.width ?? null,
        heightPx: asset.generated?.height ?? null,
        position,
      };
      const [existing] = await tx
        .select({
          id: productMedia.id,
          altText: productMedia.altText,
          widthPx: productMedia.widthPx,
          heightPx: productMedia.heightPx,
          position: productMedia.position,
        })
        .from(productMedia)
        .where(and(eq(productMedia.productId, product.id), eq(productMedia.storageKey, asset.key)))
        .limit(1);

      if (existing === undefined) {
        await tx.insert(productMedia).values({
          productId: product.id,
          mediaType: "image",
          storageKey: asset.key,
          ...values,
        });
        result.inserted += 1;
      } else if (
        existing.altText !== values.altText ||
        existing.widthPx !== values.widthPx ||
        existing.heightPx !== values.heightPx ||
        existing.position !== values.position
      ) {
        await tx.update(productMedia).set(values).where(eq(productMedia.id, existing.id));
        result.updated += 1;
      } else {
        result.unchanged += 1;
      }
    }
    return result;
  });
}

/** The same target rules as the synthetic seed: local development database, or a disposable test database. */
export function assertDemoTarget(
  databaseUrl: string,
  env: Record<string, string | undefined>,
  argv: string[],
): string {
  const url = new URL(databaseUrl);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (env.NODE_ENV === "production") throw new Error("Refusing: NODE_ENV is production.");
  if (
    (database !== "carpet_commerce_dev" && !isDisposable(database)) ||
    !LOCAL_HOSTS.has(url.hostname)
  ) {
    throw new Error(
      `Refusing "${database}" on ${url.hostname}: only the local carpet_commerce_dev is allowed.`,
    );
  }
  if (!argv.includes("--confirm")) {
    throw new Error(
      `This attaches DEMONSTRATION images to synthetic test products in ${database}. Re-run with "-- --confirm".`,
    );
  }
  return database;
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.database === null) throw new Error("DATABASE_URL is not set.");
  // The API's own role is read-only once separated; write as the administrative role when configured.
  const connection = process.env.MIGRATION_DATABASE_URL ?? config.database.url;
  const database = assertDemoTarget(connection, process.env, process.argv);

  const db = createDatabase({ ...config.database, url: connection }, createLogger("silent"));
  try {
    const result = await importDemoMedia(db.orm, readDemoPlacements());
    console.log(
      `${database}: ${result.inserted} inserted, ${result.updated} updated, ${result.unchanged} unchanged; ${result.placeholdersMoved} fixture placeholder records moved behind them.`,
    );
    if (result.missingProducts.length > 0) {
      console.log(
        `Not present (seed them first with db:seed:synthetic): ${result.missingProducts.join(", ")}`,
      );
    }
  } finally {
    await db.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => {
    const described = describeDatabaseError(error);
    console.error(
      described.code === undefined ? described.message : `${described.code}: ${described.message}`,
    );
    process.exitCode = 1;
  });
}
