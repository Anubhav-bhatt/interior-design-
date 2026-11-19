import pg from "pg";

import { assertMigrationTarget, MigrationError } from "./migrations.ts";

/** The NOLOGIN group role created by migration 0002; it holds the API's privileges. */
export const RUNTIME_GROUP_ROLE = "carpet_commerce_runtime";

const ROLE_NAME_PATTERN = /^carpet_commerce_[a-z0-9_]+$/;
const MIN_PASSWORD_LENGTH = 16;

export interface RolePrivileges {
  role: string;
  superuser: boolean;
  /** Owns, directly or through membership, at least one table in `public`. */
  ownsTables: boolean;
  /** May create objects in the `public` schema. */
  canCreateInSchema: boolean;
}

/** A role with any of these powers must not be used by the public API. */
export function isOverPrivileged(privileges: RolePrivileges): boolean {
  return privileges.superuser || privileges.ownsTables || privileges.canCreateInSchema;
}

export const ROLE_PRIVILEGES_SQL = `
  SELECT current_user::text AS role,
         r.rolsuper AS superuser,
         EXISTS (
           SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND pg_has_role(current_user, c.relowner, 'USAGE')
         ) AS "ownsTables",
         has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreateInSchema"
  FROM pg_roles r WHERE r.rolname = current_user`;

export interface ProvisionResult {
  role: string;
  database: string;
  created: boolean;
}

function parse(url: string, label: string): URL {
  try {
    return new URL(url);
  } catch {
    throw new MigrationError(`${label} is not a valid URL.`);
  }
}

/**
 * Creates (or updates) the login role named in `runtimeUrl`, with that URL's
 * password and no powers of its own, and makes it a member of the runtime
 * group role. Connects as the administrative role in `adminUrl`.
 *
 * Safe to repeat: an existing role keeps its name and membership and has its
 * password and attributes reset. Nothing is ever dropped.
 */
export async function provisionRuntimeRole(
  adminUrl: string | undefined,
  runtimeUrl: string | undefined,
  env: Record<string, string | undefined>,
): Promise<ProvisionResult> {
  if (adminUrl === undefined || adminUrl.trim() === "") {
    throw new MigrationError(
      "Set MIGRATION_DATABASE_URL to the administrative connection (the role that runs migrations).",
    );
  }
  if (runtimeUrl === undefined || runtimeUrl.trim() === "") {
    throw new MigrationError("Set DATABASE_URL to the connection the API should use.");
  }
  const target = assertMigrationTarget(adminUrl, env);
  const admin = parse(adminUrl, "MIGRATION_DATABASE_URL");
  const runtime = parse(runtimeUrl, "DATABASE_URL");

  const role = decodeURIComponent(runtime.username);
  const password = decodeURIComponent(runtime.password);
  const sameServer =
    runtime.hostname === admin.hostname &&
    (runtime.port || "5432") === (admin.port || "5432") &&
    runtime.pathname === admin.pathname;

  if (!sameServer) {
    throw new MigrationError(
      "DATABASE_URL and MIGRATION_DATABASE_URL must name the same host, port and database.",
    );
  }
  if (!ROLE_NAME_PATTERN.test(role) || role === RUNTIME_GROUP_ROLE) {
    throw new MigrationError(
      `The runtime role in DATABASE_URL must be named carpet_commerce_<something> (for example carpet_commerce_api), not "${role}".`,
    );
  }
  if (role === decodeURIComponent(admin.username)) {
    throw new MigrationError(
      "DATABASE_URL still uses the administrative role. Change its user to a separate runtime role first.",
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new MigrationError(
      `The runtime role's password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  const client = new pg.Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: 5_000,
    application_name: "carpet-commerce-provision",
  });
  await client.connect();
  try {
    const group = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [
      RUNTIME_GROUP_ROLE,
    ]);
    if (group.rowCount === 0) {
      throw new MigrationError(
        `Role ${RUNTIME_GROUP_ROLE} does not exist yet. Run "npm run db:migrate" first.`,
      );
    }

    const existing = await client.query<{ rolsuper: boolean; owns: boolean }>(
      `SELECT rolsuper,
              EXISTS (SELECT 1 FROM pg_class c WHERE c.relowner = r.oid)
              OR EXISTS (SELECT 1 FROM pg_database d WHERE d.datdba = r.oid) AS owns
       FROM pg_roles r WHERE rolname = $1`,
      [role],
    );
    const found = existing.rows[0];
    if (found !== undefined && (found.rolsuper || found.owns)) {
      throw new MigrationError(
        `Role "${role}" already exists and is a superuser or owns database objects. Choose another name.`,
      );
    }

    // DDL cannot take bind parameters, so PostgreSQL quotes the identifier and
    // the password itself (%I, %L) before the statement is executed.
    const attributes =
      "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT PASSWORD %L";
    const statement = await client.query<{ sql: string }>(
      `SELECT format($1, $2::text, $3::text) AS sql`,
      [`${found === undefined ? "CREATE" : "ALTER"} ROLE %I ${attributes}`, role, password],
    );
    await client.query(statement.rows[0]?.sql ?? "");
    const grant = await client.query<{ sql: string }>(
      `SELECT format('GRANT %I TO %I', $1::text, $2::text) AS sql`,
      [RUNTIME_GROUP_ROLE, role],
    );
    await client.query(grant.rows[0]?.sql ?? "");

    return { role, database: target.database, created: found === undefined };
  } finally {
    await client.end();
  }
}
