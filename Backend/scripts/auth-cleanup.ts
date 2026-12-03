/*
 * Deletes ended sessions, spent or expired one-time tokens, idle attempt
 * counters, security events older than the retention period, and guest carts
 * that have expired (60 days after their last change).
 *
 *   npm run auth:cleanup --workspace Backend
 *
 * Meant to run on a schedule (for example hourly) with the migration role,
 * which may delete security events; the API's runtime role may not.
 * Prints counts only, never identities or tokens. Runs one at a time: if
 * another run is still going, this one says so and ends without doing anything.
 */
import { loadConfig } from "../src/config/env.ts";
import { createDatabase } from "../src/db/database.ts";
import { withJobLock } from "../src/db/job-lock.ts";
import { createCartRepository } from "../src/db/repositories/cart.repository.ts";
import { createIdentityRepository } from "../src/db/repositories/identity.repository.ts";
import { createLogger } from "../src/lib/logger.ts";

const EVENT_RETENTION_DAYS = 365;

const config = loadConfig();
const url = process.env.MIGRATION_DATABASE_URL ?? config.database?.url;
if (url === undefined || url === "") {
  console.error("No database URL: set MIGRATION_DATABASE_URL or DATABASE_URL.");
  process.exit(1);
}

const database = createDatabase(
  { url, poolMax: 1, connectionTimeoutMs: 5_000, idleTimeoutMs: 5_000, queryTimeoutMs: 60_000 },
  createLogger("silent"),
);
try {
  const outcome = await withJobLock(url, "cleanup", async () => {
    const removed = await createIdentityRepository(database.orm).cleanup({
      idleMs: config.auth.idleTimeoutMs,
      eventRetentionDays: EVENT_RETENTION_DAYS,
    });
    const guestCarts = await createCartRepository(database.orm).deleteExpiredGuestCarts();
    return { ...removed, guestCarts };
  });
  console.log(
    outcome.ran
      ? `Removed: ${JSON.stringify(outcome.result)}`
      : "Another clean-up is still running; nothing was done.",
  );
} finally {
  await database.close();
}
