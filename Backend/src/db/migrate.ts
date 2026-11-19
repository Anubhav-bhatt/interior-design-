/**
 * Migration command. This is the only way migrations are applied; the API
 * never migrates on startup.
 *
 *   node src/db/migrate.ts status   list applied and pending migrations
 *   node src/db/migrate.ts up       apply pending migrations
 *
 * Reads MIGRATION_DATABASE_URL, falling back to DATABASE_URL, so production
 * can migrate with a role that owns the schema while the API uses a lesser one.
 */
import { describeDatabaseError } from "./database.ts";
import {
  assertMigrationTarget,
  MigrationError,
  migrationStatus,
  runMigrations,
  type MigrationFile,
} from "./migrations.ts";

function list(title: string, files: readonly MigrationFile[]): void {
  console.log(`${title}: ${files.length}`);
  for (const file of files) console.log(`  ${file.tag}`);
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "status";
  if (command !== "status" && command !== "up") {
    throw new MigrationError(`Unknown command "${command}". Use "status" or "up".`);
  }

  const databaseUrl = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
  const target = assertMigrationTarget(databaseUrl, process.env);
  console.log(`Database: ${target.database} on ${target.host}`);

  if (command === "status") {
    const plan = await migrationStatus(databaseUrl);
    list("Applied", plan.applied);
    list("Pending", plan.pending);
    return;
  }

  const plan = await runMigrations(databaseUrl);
  list("Already applied", plan.applied);
  list("Applied now", plan.pending);
}

main().catch((error: unknown) => {
  if (error instanceof MigrationError) {
    console.error(error.message);
  } else {
    // Driver errors are reduced to a code and a credential-free message.
    const described = describeDatabaseError(error);
    console.error(`Migration failed: ${described.code ?? "error"}: ${described.message}`);
  }
  process.exitCode = 1;
});
