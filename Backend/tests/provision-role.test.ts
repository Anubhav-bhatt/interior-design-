import { describe, expect, it } from "vitest";

import { isOverPrivileged, provisionRuntimeRole } from "../src/db/roles.ts";

const ADMIN = "postgresql://carpet_commerce:admin-s3cret-value@127.0.0.1:5433/carpet_commerce_dev";
const runtime = (
  user: string,
  password = "a-long-runtime-password",
  rest = "127.0.0.1:5433/carpet_commerce_dev",
) => `postgresql://${user}:${password}@${rest}`;

// Every case below is refused before any connection is attempted.
describe("provisionRuntimeRole refuses unsafe requests", () => {
  it("needs both connection strings", async () => {
    await expect(
      provisionRuntimeRole(undefined, runtime("carpet_commerce_api"), {}),
    ).rejects.toThrow(/MIGRATION_DATABASE_URL/);
    await expect(provisionRuntimeRole(ADMIN, "", {})).rejects.toThrow(/DATABASE_URL/);
  });

  it("refuses when DATABASE_URL still names the administrative role", async () => {
    await expect(provisionRuntimeRole(ADMIN, runtime("carpet_commerce"), {})).rejects.toThrow(
      /must be named carpet_commerce_<something>|administrative role/,
    );
    const owner =
      "postgresql://carpet_commerce_owner:admin-s3cret-value@127.0.0.1:5433/carpet_commerce_dev";
    await expect(provisionRuntimeRole(owner, runtime("carpet_commerce_owner"), {})).rejects.toThrow(
      /still uses the administrative role/,
    );
  });

  it("refuses role names outside the project, and the group role itself", async () => {
    for (const user of ["postgres", "api", "Carpet_Commerce_Api", "carpet_commerce_runtime"]) {
      await expect(provisionRuntimeRole(ADMIN, runtime(user), {}), user).rejects.toThrow(
        /must be named carpet_commerce_<something>/,
      );
    }
  });

  it("refuses a different host, port or database", async () => {
    for (const rest of [
      "db.example.internal:5433/carpet_commerce_dev",
      "127.0.0.1:5432/carpet_commerce_dev",
      "127.0.0.1:5433/carpet_commerce_other",
    ]) {
      await expect(
        provisionRuntimeRole(
          ADMIN,
          runtime("carpet_commerce_api", "a-long-runtime-password", rest),
          {},
        ),
        rest,
      ).rejects.toThrow(/same host, port and database/);
    }
  });

  it("refuses a short password", async () => {
    await expect(
      provisionRuntimeRole(ADMIN, runtime("carpet_commerce_api", "short"), {}),
    ).rejects.toThrow(/at least 16 characters/);
  });

  it("applies the migration target rules to the administrative connection", async () => {
    const foreign = "postgresql://carpet_commerce:admin-s3cret-value@127.0.0.1:5433/postgres";
    await expect(
      provisionRuntimeRole(
        foreign,
        runtime("carpet_commerce_api", "a-long-runtime-password", "127.0.0.1:5433/postgres"),
        {},
      ),
    ).rejects.toThrow(/name must start with "carpet_commerce_"/);
    await expect(
      provisionRuntimeRole(ADMIN, runtime("carpet_commerce_api"), { NODE_ENV: "production" }),
    ).rejects.toThrow(/MIGRATE_CONFIRM_DATABASE/);
  });

  it("never echoes a password in a refusal", async () => {
    const attempts = [
      provisionRuntimeRole(ADMIN, runtime("postgres"), {}),
      provisionRuntimeRole(ADMIN, runtime("carpet_commerce_api", "short"), {}),
      provisionRuntimeRole(ADMIN, runtime("carpet_commerce_api"), { NODE_ENV: "production" }),
    ];
    for (const attempt of attempts) {
      const message = await attempt.then(
        () => "",
        (error: unknown) => (error as Error).message,
      );
      expect(message).not.toBe("");
      expect(message).not.toMatch(/admin-s3cret-value|a-long-runtime-password|short/);
    }
  });
});

describe("isOverPrivileged", () => {
  const base = { role: "r", superuser: false, ownsTables: false, canCreateInSchema: false };

  it("accepts a role that can only use what it was granted", () => {
    expect(isOverPrivileged(base)).toBe(false);
  });

  it("rejects superusers, owners and roles that can create objects", () => {
    expect(isOverPrivileged({ ...base, superuser: true })).toBe(true);
    expect(isOverPrivileged({ ...base, ownsTables: true })).toBe(true);
    expect(isOverPrivileged({ ...base, canCreateInSchema: true })).toBe(true);
  });
});
