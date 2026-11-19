import { defineConfig } from "drizzle-kit";

/**
 * Drizzle Kit is used only to turn the schema definitions into SQL migration
 * files (`npm run db:generate`). It is deliberately given no database
 * credentials, so `drizzle-kit push` and `drizzle-kit migrate` cannot run:
 * migrations are applied solely by `npm run db:migrate` (src/db/migrate.ts).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./migrations",
});
