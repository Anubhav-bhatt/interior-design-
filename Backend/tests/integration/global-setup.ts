import type { TestProject } from "vitest/node";

import { describeDatabaseError } from "../../src/db/database.ts";
import { runMigrations } from "../../src/db/migrations.ts";
import {
  createTestDatabase,
  databaseUrl,
  dropRunDatabases,
  dropStaleTestDatabases,
  newRunId,
  resolveServerUrl,
  TEST_DATABASE_PREFIX,
} from "../support/test-database.ts";

declare module "vitest" {
  export interface ProvidedContext {
    testDatabase: { serverUrl: string; runId: string; template: string };
  }
}

/**
 * Runs once before the integration project: creates a disposable template
 * database and applies the real migrations to it through the production
 * migration code. Each test file then clones its own database from the
 * template, so files can run in parallel without sharing state.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const serverUrl = resolveServerUrl();

  try {
    await dropStaleTestDatabases(serverUrl);
  } catch (error) {
    const { code, message } = describeDatabaseError(error);
    throw new Error(
      `Integration tests need a running PostgreSQL (${code ?? "error"}: ${message}). ` +
        `Start it with "npm run db:up", or run "npm run test:unit --workspace Backend" for tests that need no database.`,
      { cause: error },
    );
  }

  const runId = newRunId();
  const template = `${TEST_DATABASE_PREFIX}${runId}_template`;
  await createTestDatabase(serverUrl, template);
  await runMigrations(databaseUrl(serverUrl, template));

  project.provide("testDatabase", { serverUrl, runId, template });

  return () => dropRunDatabases(serverUrl, runId);
}
