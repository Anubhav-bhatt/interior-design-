/**
 * Adds the demonstration catalogue (48 pieces, their variants, collections and
 * image records) to the local development database, beside the test fixtures
 * already there, so that `npm run dev` shows it.
 *
 *   npm run db:seed:demo --workspace Backend                 look only: what it would add
 *   npm run db:seed:demo --workspace Backend -- --confirm    add it
 *
 * Guards: refuses in production, refuses any database other than the local
 * `carpet_commerce_dev` (or a disposable test database), and refuses one that
 * holds any product which is neither a demonstration piece nor a test fixture.
 * Without --confirm nothing can be written. With it, everything happens in one
 * transaction that only inserts, and that is rolled back unless every row
 * already there is unchanged (see demo-catalog.ts). Running it again changes
 * nothing. It copies no image: the catalogue names files that the storefront
 * already serves, and it refuses when one of them is missing.
 *
 * It applies no migration. The catalogue needs only those up to 0004.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { createDatabase, describeDatabaseError } from "../src/db/database.ts";
import { migrationStatus } from "../src/db/migrations.ts";
import { createLogger } from "../src/lib/logger.ts";
import { isDisposable } from "../tests/support/test-database.ts";
import {
  planDemoCatalog,
  readDemoImages,
  RENDERS_PATH,
  seedDemoCatalog,
  type CatalogueTable,
} from "./demo-catalog.ts";

export const DEVELOPMENT_DATABASE = "carpet_commerce_dev";
export const FIXTURE_PREFIX = "synthetic-";
const LAST_CATALOGUE_MIGRATION = "0004_product_search_maintenance";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const PUBLIC_IMAGES = path.resolve(import.meta.dirname, "../../Frontend/public/images");

const LABELS: Partial<Record<CatalogueTable, string>> = {
  products: "products",
  product_variants: "variants",
  inventory_levels: "stock levels",
  product_media: "image records",
  collections: "collections",
  product_collections: "places in collections",
  categories: "categories",
};

/** The only databases this may write to. Never repeats a credential. */
export function developmentTarget(env: Record<string, string | undefined>): {
  url: string;
  database: string;
} {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing: NODE_ENV is production. The demonstration is local only.");
  }
  const url = (env.MIGRATION_DATABASE_URL?.trim() ?? "") || (env.DATABASE_URL?.trim() ?? "");
  if (url === "") throw new Error("DATABASE_URL is not set.");
  const { hostname, pathname } = new URL(url);
  const database = decodeURIComponent(pathname.slice(1));
  const allowed = database === DEVELOPMENT_DATABASE || isDisposable(database);
  if (!allowed || !LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `Refusing "${database}" on ${hostname}: only the local ${DEVELOPMENT_DATABASE} is allowed.`,
    );
  }
  return { url, database };
}

/** Image files the catalogue names that the storefront does not have. */
function missingFiles(): string[] {
  const renders = JSON.parse(readFileSync(RENDERS_PATH, "utf8")) as {
    assets: { generated?: { files: { file: string }[] } }[];
  };
  return renders.assets
    .flatMap((asset) => asset.generated?.files ?? [])
    .map(({ file }) => file)
    .filter((file) => !existsSync(path.join(PUBLIC_IMAGES, file)));
}

function describe(rows: Record<CatalogueTable, number>): string {
  return Object.entries(LABELS)
    .map(([table, label]) => `${rows[table as CatalogueTable]} ${label}`)
    .join(", ");
}

async function main(): Promise<void> {
  const { url, database } = developmentTarget(process.env);
  const confirmed = process.argv.includes("--confirm");

  const migrations = await migrationStatus(url);
  if (!migrations.applied.some((file) => file.tag === LAST_CATALOGUE_MIGRATION)) {
    throw new Error(`Refusing: ${database} has not been migrated as far as the catalogue.`);
  }
  const missing = missingFiles();
  if (missing.length > 0) {
    throw new Error(
      `Refusing: ${missing.length} image files are missing, for example ${missing[0] ?? ""}.`,
    );
  }

  const db = createDatabase(
    {
      url,
      poolMax: 1,
      connectionTimeoutMs: 5_000,
      idleTimeoutMs: 5_000,
      queryTimeoutMs: 30_000,
    },
    createLogger("silent"),
  );
  try {
    const images = readDemoImages();
    const options = { beside: FIXTURE_PREFIX };
    const plan = await planDemoCatalog(db.orm, images, options);
    console.log(`Database:     ${database}`);
    console.log(`Already here: ${describe(plan.others)}. None of these is changed.`);
    if (plan.present) {
      console.log("The demonstration catalogue is already here; nothing was changed.");
    } else if (!confirmed) {
      console.log(`Would add:    ${describe(plan.adds)}, for ${images.size} pictures on disk.`);
      console.log('Nothing was written. Re-run with "-- --confirm" to add it.');
    } else {
      const result = await seedDemoCatalog(db.orm, images, options);
      console.log(
        result.outcome === "seeded"
          ? `Added:        ${describe(plan.adds)}.`
          : "The demonstration catalogue is already here; nothing was changed.",
      );
    }
    if (migrations.pending.length > 0) {
      console.log(
        `Note:         ${migrations.pending.length} migrations are pending. The catalogue does not need them; the bag, accounts and consultation requests do.`,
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
