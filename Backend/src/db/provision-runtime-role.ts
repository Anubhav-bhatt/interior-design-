/**
 * Creates or updates the least-privilege role the API connects with.
 *
 *   node src/db/provision-runtime-role.ts
 *
 * Reads two connection strings:
 *   MIGRATION_DATABASE_URL  the administrative role (runs migrations, may create roles)
 *   DATABASE_URL            the role and password the API should use
 *
 * Run `npm run db:migrate` first: the migrations define what the role may do.
 */
import { describeDatabaseError } from "./database.ts";
import { MigrationError } from "./migrations.ts";
import { provisionRuntimeRole, RUNTIME_GROUP_ROLE } from "./roles.ts";

provisionRuntimeRole(process.env.MIGRATION_DATABASE_URL, process.env.DATABASE_URL, process.env)
  .then((result) => {
    console.log(
      `${result.created ? "Created" : "Updated"} role ${result.role} for ${result.database}: ` +
        `login only, member of ${RUNTIME_GROUP_ROLE} (read-only catalogue access).`,
    );
  })
  .catch((error: unknown) => {
    if (error instanceof MigrationError) {
      console.error(error.message);
    } else {
      const described = describeDatabaseError(error);
      console.error(`Provisioning failed: ${described.code ?? "error"}: ${described.message}`);
    }
    process.exitCode = 1;
  });
