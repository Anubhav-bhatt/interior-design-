import { describe, expect, it } from "vitest";

import { assertMigrationTarget, MigrationError } from "../src/db/migrations.ts";

const local = (database: string) => `postgresql://app_user:s3cret-value@127.0.0.1:5433/${database}`;

describe("assertMigrationTarget", () => {
  it("accepts a local project database without confirmation", () => {
    expect(assertMigrationTarget(local("carpet_commerce_dev"), {})).toEqual({
      host: "127.0.0.1",
      database: "carpet_commerce_dev",
    });
  });

  it("refuses when no URL is configured", () => {
    expect(() => assertMigrationTarget(undefined, {})).toThrow(MigrationError);
    expect(() => assertMigrationTarget("  ", {})).toThrow(/No database URL/);
  });

  it("refuses databases that do not belong to this project", () => {
    for (const database of [
      "postgres",
      "other_app",
      "carpet_commerce",
      "Carpet_Commerce_Dev",
      "",
    ]) {
      expect(() => assertMigrationTarget(local(database), {}), database).toThrow(
        /name must start with "carpet_commerce_"/,
      );
    }
  });

  it("refuses non-PostgreSQL and unparseable URLs", () => {
    expect(() => assertMigrationTarget("mysql://u:p@127.0.0.1/carpet_commerce_dev", {})).toThrow(
      /postgresql:\/\//,
    );
    expect(() => assertMigrationTarget("not a url", {})).toThrow(/not a valid URL/);
  });

  it("requires explicit confirmation for a remote host", () => {
    const remote = "postgresql://owner:s3cret-value@db.internal.example:5432/carpet_commerce_prod";

    expect(() => assertMigrationTarget(remote, {})).toThrow(/MIGRATE_CONFIRM_DATABASE/);
    expect(() =>
      assertMigrationTarget(remote, { MIGRATE_CONFIRM_DATABASE: "carpet_commerce_dev" }),
    ).toThrow(/without confirmation/);
    expect(
      assertMigrationTarget(remote, { MIGRATE_CONFIRM_DATABASE: "carpet_commerce_prod" }),
    ).toEqual({ host: "db.internal.example", database: "carpet_commerce_prod" });
  });

  it("requires explicit confirmation whenever NODE_ENV is production, even locally", () => {
    const url = local("carpet_commerce_prod");

    expect(() => assertMigrationTarget(url, { NODE_ENV: "production" })).toThrow(
      /without confirmation/,
    );
    expect(
      assertMigrationTarget(url, {
        NODE_ENV: "production",
        MIGRATE_CONFIRM_DATABASE: "carpet_commerce_prod",
      }).database,
    ).toBe("carpet_commerce_prod");
  });

  it("never includes credentials in a refusal", () => {
    const attempts = [
      "postgresql://owner:s3cret-value@db.internal.example:5432/carpet_commerce_prod",
      local("other_app"),
    ];

    for (const url of attempts) {
      let message = "";
      try {
        assertMigrationTarget(url, {});
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("s3cret-value");
      expect(message).not.toContain("owner");
      expect(message).not.toContain("app_user");
    }
  });
});
