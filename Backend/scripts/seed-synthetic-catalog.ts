/**
 * Loads the small SYNTHETIC fixture catalogue into the local development
 * database, so the API can be explored by hand. None of it is real merchandise.
 *
 *   npm run db:seed:synthetic --workspace Backend -- --confirm
 *
 * Writes as MIGRATION_DATABASE_URL's role when set (the API's own role is
 * read-only once separated), otherwise as DATABASE_URL's.
 *
 * Guards: refuses in production, refuses any database other than the local
 * `carpet_commerce_dev` (or a disposable test database), and requires
 * `--confirm`. It only inserts: it never updates or deletes, and does nothing
 * if the fixtures are already present.
 */
import { loadConfig } from "../src/config/env.ts";
import { createDatabase, describeDatabaseError } from "../src/db/database.ts";
import { createLogger } from "../src/lib/logger.ts";
import { seedSyntheticCatalog } from "../tests/support/synthetic-catalog.ts";
import { isDisposable } from "../tests/support/test-database.ts";

const ALLOWED_DATABASE = "carpet_commerce_dev";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.database === null) throw new Error("DATABASE_URL is not set.");

  const connection = process.env.MIGRATION_DATABASE_URL ?? config.database.url;
  const url = new URL(connection);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (config.env === "production") throw new Error("Refusing to seed: NODE_ENV is production.");
  const allowed = database === ALLOWED_DATABASE || isDisposable(database);
  if (!allowed || !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      `Refusing to seed "${database}" on ${url.hostname}: only the local ${ALLOWED_DATABASE} is allowed.`,
    );
  }
  if (!process.argv.includes("--confirm")) {
    throw new Error(
      `This inserts SYNTHETIC test products into ${database}. Re-run with "-- --confirm" to proceed.`,
    );
  }

  const db = createDatabase({ ...config.database, url: connection }, createLogger("silent"));
  try {
    const outcome = await seedSyntheticCatalog(db.orm);
    console.log(
      outcome === "seeded"
        ? `Inserted the synthetic fixture catalogue into ${database}.`
        : `Synthetic fixtures are already present in ${database}; nothing was changed.`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  const described = describeDatabaseError(error);
  console.error(
    described.code === undefined ? described.message : `${described.code}: ${described.message}`,
  );
  process.exitCode = 1;
});
