/**
 * The client demonstration, on its own database.
 *
 *   npm run demo:setup --workspace Backend -- --confirm   create, migrate and fill carpet_commerce_demo
 *   npm run demo:api   --workspace Backend                run the API against it (port 3101)
 *   npm run demo:mail  --workspace Backend                print the newest demonstration email
 *   npm run demo:enquiries --workspace Backend -- list    read the requests sent in a demonstration
 *
 * Everything here works on one database, `carpet_commerce_demo`, on the same
 * local PostgreSQL server as development. The server and role come from
 * Backend/.env; the database named there is never connected to, and the file is
 * never written. Refused: production, a server that is not this machine, and
 * `setup` without --confirm. Nothing is ever dropped, and running setup again
 * changes nothing that is already there.
 *
 * The API it starts can send no email: messages go to a folder
 * (Backend/.mail-outbox/demo) and no provider or studio address is configured.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

import pg from "pg";

import { createDatabase, describeDatabaseError } from "../src/db/database.ts";
import { assertMigrationTarget, runMigrations } from "../src/db/migrations.ts";
import { createLogger } from "../src/lib/logger.ts";
import { seedDemoCatalog } from "./demo-catalog.ts";

export const DEMO_DATABASE = "carpet_commerce_demo";
export const DEMO_API_PORT = 3101;
export const DEMO_SITE = "http://localhost:5300";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

type Env = Record<string, string | undefined>;

function demoUrl(source: string, name: string): string {
  const url = new URL(source);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      `Refusing: ${name} names a server on ${url.hostname}. The demonstration is local only.`,
    );
  }
  url.pathname = `/${DEMO_DATABASE}`;
  return url.toString();
}

/**
 * The environment of every demonstration process: the caller's, with the
 * database, port, origins and email replaced by the demonstration's own.
 */
export function demoEnvironment(
  env: Env,
): Env & { DATABASE_URL: string; MIGRATION_DATABASE_URL: string } {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing: NODE_ENV is production. The demonstration is local only.");
  }
  if (env.DATABASE_URL === undefined || env.DATABASE_URL.trim() === "") {
    throw new Error("DATABASE_URL is not set: copy Backend/.env.example to Backend/.env first.");
  }
  // Empty in some Backend/.env files: the operator commands read it first, so it is always given.
  const administrative = (env.MIGRATION_DATABASE_URL?.trim() ?? "") || env.DATABASE_URL;
  return {
    ...env,
    NODE_ENV: "development",
    HOST: "127.0.0.1",
    PORT: String(DEMO_API_PORT),
    LOG_LEVEL: "warn",
    DATABASE_URL: demoUrl(env.DATABASE_URL, "DATABASE_URL"),
    MIGRATION_DATABASE_URL: demoUrl(administrative, "MIGRATION_DATABASE_URL"),
    DATABASE_REQUIRED: "true",
    PUBLIC_SITE_URL: DEMO_SITE,
    ALLOWED_ORIGINS: DEMO_SITE,
    TRUST_PROXY: "0",
    SESSION_COOKIE_SECURE: "false",
    MAIL_TRANSPORT: "outbox",
    MAIL_OUTBOX_DIR: path.resolve(import.meta.dirname, "../.mail-outbox/demo"),
    RESEND_API_KEY: "",
    MAIL_FROM: "",
    STUDIO_NOTIFICATION_EMAIL: "",
  };
}

/** Creates the database when it is missing. The only other one connected to is PostgreSQL's own. */
async function createIfMissing(target: string): Promise<boolean> {
  const maintenance = new URL(target);
  maintenance.pathname = "/postgres";
  const client = new pg.Client({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 5_000,
    application_name: "carpet-commerce-demo",
  });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      DEMO_DATABASE,
    ]);
    if ((found.rowCount ?? 0) > 0) return false;
    await client.query(`CREATE DATABASE "${DEMO_DATABASE}"`);
    return true;
  } finally {
    await client.end();
  }
}

async function setup(env: ReturnType<typeof demoEnvironment>, confirmed: boolean): Promise<void> {
  if (!confirmed) {
    throw new Error(
      `This creates and fills the demonstration database ${DEMO_DATABASE} on this machine. Re-run with "-- --confirm".`,
    );
  }
  const target = env.MIGRATION_DATABASE_URL;
  const { database } = assertMigrationTarget(target, env);
  const created = await createIfMissing(target);
  const plan = await runMigrations(target);
  console.log(
    `${database}: ${created ? "created" : "already there"}; ${plan.pending.length} migrations applied now, ${plan.applied.length} before.`,
  );

  const db = createDatabase(
    {
      url: target,
      poolMax: 2,
      connectionTimeoutMs: 5_000,
      idleTimeoutMs: 5_000,
      queryTimeoutMs: 30_000,
    },
    createLogger("silent"),
  );
  try {
    const result = await seedDemoCatalog(db.orm);
    console.log(
      result.outcome === "seeded"
        ? `Demonstration catalogue added: ${result.products} pieces, ${result.variants} variants, ${result.images} image records.`
        : `Demonstration catalogue already present (${result.products} pieces); nothing was changed.`,
    );
  } finally {
    await db.close();
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const env = demoEnvironment(process.env);
  // The scripts below read the environment when they load.
  Object.assign(process.env, env);
  switch (command) {
    case "setup":
      await setup(env, args.includes("--confirm"));
      return;
    case "api":
      console.log(
        `Demonstration API on http://127.0.0.1:${DEMO_API_PORT}, database ${DEMO_DATABASE}.`,
      );
      await import("../src/server.ts");
      return;
    case "mail":
      await import("./mail-latest.ts");
      return;
    case "enquiries":
      process.argv.splice(2, 1);
      await import("./enquiries.ts");
      return;
    default:
      throw new Error("Use one of: setup, api, mail, enquiries.");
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
