import { randomBytes, randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDatabase, type PostgresDatabase } from "../../src/db/database.ts";
import { migrationStatus, runMigrations } from "../../src/db/migrations.ts";
import { isOverPrivileged, provisionRuntimeRole } from "../../src/db/roles.ts";
import type { ListResponse, ProductSummary } from "../../src/modules/catalog/catalog.types.ts";
import { createLogger } from "../../src/lib/logger.ts";
import {
  createCatalogApp,
  getJson,
  openTestDatabase,
  serve,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import { PUBLIC_PRODUCT_SLUGS, seedSyntheticCatalog } from "../support/synthetic-catalog.ts";
import { dropTestRole, TEST_DATABASE_PREFIX } from "../support/test-database.ts";

const DENIED = "42501"; // insufficient_privilege

const TABLES = [
  "categories",
  "collections",
  "inventory_levels",
  "materials",
  "product_collections",
  "product_materials",
  "product_media",
  "product_search",
  "product_variants",
  "products",
];

describe("the API's runtime database role", () => {
  const { serverUrl, runId } = inject("testDatabase");
  const role = `${TEST_DATABASE_PREFIX}${runId}_role_${randomBytes(2).toString("hex")}`;
  let db: TestDatabase;
  let runtimeUrl: string;
  let runtime: PostgresDatabase;
  let asRuntime: pg.Pool;
  let app: RunningApp;

  function urlFor(password: string): string {
    const url = new URL(db.url);
    url.username = role;
    url.password = password;
    return url.toString();
  }

  /** Runs a statement as the runtime role and returns the SQLSTATE it was refused with. */
  async function refusal(statement: string): Promise<string | undefined> {
    try {
      await asRuntime.query(statement);
    } catch (error) {
      return (error as { code?: string }).code;
    }
    return undefined;
  }

  beforeAll(async () => {
    db = await openTestDatabase("role");
    await seedSyntheticCatalog(db.database.orm);

    runtimeUrl = urlFor(randomBytes(16).toString("hex"));
    const result = await provisionRuntimeRole(db.url, runtimeUrl, {});
    expect(result).toEqual({ role, database: db.name, created: true });

    runtime = createDatabase(
      {
        url: runtimeUrl,
        poolMax: 3,
        connectionTimeoutMs: 5_000,
        idleTimeoutMs: 10_000,
        queryTimeoutMs: 10_000,
      },
      createLogger("silent"),
    );
    asRuntime = new pg.Pool({ connectionString: runtimeUrl, max: 2 });
    app = await serve(createCatalogApp(runtime));
  });

  afterAll(async () => {
    await app.close();
    await asRuntime.end();
    await runtime.close();
    await db.close();
    await dropTestRole(serverUrl, role);
  });

  it("serves the whole public catalogue", async () => {
    const api = `${app.baseUrl}/api/v1`;

    const list = await getJson<ListResponse<ProductSummary>>(`${api}/products`);
    const detail = await getJson(`${api}/products/synthetic-colour-study`);
    const collections = await getJson(`${api}/collections`);
    const collection = await getJson(`${api}/collections/synthetic-monsoon-edit`);
    const ready = await getJson(`${api}/health/ready`);

    expect(list.status).toBe(200);
    expect(list.body.data.map((product) => product.slug)).toEqual(PUBLIC_PRODUCT_SLUGS);
    expect([detail.status, collections.status, collection.status, ready.status]).toEqual([
      200, 200, 200, 200,
    ]);
  });

  it("is recognised as correctly limited, and the owning role as over-privileged", async () => {
    const limited = await runtime.privileges();
    const owner = await db.database.privileges();

    expect(limited).toEqual({
      role,
      superuser: false,
      ownsTables: false,
      canCreateInSchema: false,
    });
    expect(isOverPrivileged(limited)).toBe(false);
    expect(isOverPrivileged(owner)).toBe(true);
  });

  it.each(TABLES)("may read %s and do nothing else to it", async (table) => {
    const { rows } = await asRuntime.query<Record<string, boolean>>(
      `SELECT ${["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]
        .map(
          (privilege) => `has_table_privilege(current_user, $1, '${privilege}') AS "${privilege}"`,
        )
        .join(", ")}`,
      [`public.${table}`],
    );

    expect(rows[0]).toEqual({
      SELECT: true,
      INSERT: false,
      UPDATE: false,
      DELETE: false,
      TRUNCATE: false,
      REFERENCES: false,
      TRIGGER: false,
    });
  });

  it("has exactly the account privileges the API needs, column by column (Phase 06)", async () => {
    const tables: Record<string, string[]> = {
      customers: ["SELECT", "INSERT"],
      customer_credentials: ["SELECT", "INSERT"],
      customer_sessions: ["SELECT", "INSERT", "DELETE"],
      customer_tokens: ["SELECT", "INSERT", "DELETE"],
      auth_throttles: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      customer_security_events: ["INSERT"],
    };
    for (const [table, allowed] of Object.entries(tables)) {
      for (const privilege of [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER",
      ]) {
        const { rows } = await asRuntime.query<{ can: boolean }>(
          "SELECT has_table_privilege(current_user, $1, $2) AS can",
          [`public.${table}`, privilege],
        );
        expect(rows[0]?.can, `${table} ${privilege}`).toBe(allowed.includes(privilege));
      }
    }

    const columns: [string, string, boolean][] = [
      ["customers", "name", true],
      ["customers", "email_verified_at", true],
      ["customers", "email", false],
      ["customers", "status", false],
      ["customer_credentials", "password_hash", true],
      ["customer_credentials", "customer_id", false],
      ["customer_sessions", "revoked_at", true],
      ["customer_sessions", "last_seen_at", true],
      ["customer_sessions", "token_hash", false],
      ["customer_sessions", "expires_at", false],
      ["customer_tokens", "used_at", true],
      ["customer_tokens", "expires_at", false],
    ];
    for (const [table, column, expected] of columns) {
      const { rows } = await asRuntime.query<{ can: boolean }>(
        "SELECT has_column_privilege(current_user, $1, $2, 'UPDATE') AS can",
        [`public.${table}`, column],
      );
      expect(rows[0]?.can, `${table}.${column}`).toBe(expected);
    }
    expect(await refusal("SELECT * FROM customer_security_events")).toBe(DENIED);
    expect(await refusal("UPDATE customers SET status = 'active'")).toBe(DENIED);
  });

  it("may store an enquiry and nothing more: no reading, changing or deleting (Phase 08)", async () => {
    for (const privilege of [
      "SELECT",
      "INSERT",
      "UPDATE",
      "DELETE",
      "TRUNCATE",
      "REFERENCES",
      "TRIGGER",
    ]) {
      const { rows } = await asRuntime.query<{ can: boolean }>(
        "SELECT has_table_privilege(current_user, 'public.enquiries', $1) AS can",
        [privilege],
      );
      // INSERT is granted column by column, never on the whole table.
      expect(rows[0]?.can, `enquiries ${privilege}`).toBe(false);
    }
    const columns: [string, boolean][] = [
      ["name", true],
      ["email", true],
      ["project_type", true],
      ["location", true],
      ["timeline", true],
      ["message", true],
      ["consented_at", true],
      ["submission_id", true],
      ["budget", true],
      ["preferred_contact", true],
      ["phone", true],
      ["reference", false],
      ["id", false],
      ["status", false],
      ["created_at", false],
      ["updated_at", false],
    ];
    for (const [column, expected] of columns) {
      const { rows } = await asRuntime.query<{ can: boolean }>(
        "SELECT has_column_privilege(current_user, 'public.enquiries', $1, 'INSERT') AS can",
        [column],
      );
      expect(rows[0]?.can, `enquiries.${column}`).toBe(expected);
    }

    const email = `runtime-enquiry-${Date.now()}@example.in`;
    const body = JSON.stringify({
      submissionId: randomUUID(),
      name: "Runtime",
      email,
      projectType: "residential",
      location: "Pune",
      message: "Stored through the API with the runtime role.",
      consent: true,
    });
    const send = () =>
      fetch(`${app.baseUrl}/api/v1/enquiries`, {
        method: "POST",
        headers: { origin: "http://storefront.test", "content-type": "application/json" },
        body,
      });
    expect((await send()).status).toBe(201);
    // The same form again: recognised as already stored, with only INSERT privilege.
    expect((await send()).status).toBe(200);
    expect(await refusal("SELECT * FROM enquiries")).toBe(DENIED);
    expect(await refusal("UPDATE enquiries SET status = 'read'")).toBe(DENIED);
    expect(await refusal("DELETE FROM enquiries")).toBe(DENIED);
    const { rows } = await db.admin.query<{ n: number; queued: number }>(
      `SELECT count(*)::int AS n,
              (SELECT count(*)::int FROM enquiry_notifications n JOIN enquiries e2 ON e2.id = n.enquiry_id
                WHERE e2.email = $1) AS queued
         FROM enquiries WHERE email = $1`,
      [email],
    );
    expect(rows[0]).toEqual({ n: 1, queued: 1 });
  });

  it("has no privilege at all on the notification outbox, which the trigger fills (Phase 09)", async () => {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
      const { rows } = await asRuntime.query<{ can: boolean }>(
        "SELECT has_table_privilege(current_user, 'public.enquiry_notifications', $1) AS can",
        [privilege],
      );
      expect(rows[0]?.can, `enquiry_notifications ${privilege}`).toBe(false);
    }
    expect(await refusal("SELECT * FROM enquiry_notifications")).toBe(DENIED);
    expect(await refusal("UPDATE enquiry_notifications SET status = 'sent'")).toBe(DENIED);
    // The trigger function cannot be called directly by the runtime role either.
    const { rows } = await asRuntime.query<{ can: boolean }>(
      "SELECT has_function_privilege(current_user, 'public.enqueue_enquiry_notification()', 'EXECUTE') AS can",
    );
    expect(rows[0]?.can).toBe(false);
  });

  it("runs the whole account flow (Phase 06)", async () => {
    const api = `${app.baseUrl}/api/v1`;
    const headers = { origin: "http://storefront.test", "content-type": "application/json" };
    const email = `runtime-${Date.now()}@example.in`;
    const registered = await fetch(`${api}/auth/register`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password: "quiet-linen-harbour-42" }),
    });
    expect(registered.status).toBe(201);
    const cookie = registered.headers.getSetCookie()[0]?.split(";")[0] ?? "";

    const profile = await fetch(`${api}/account/profile`, { headers: { cookie } });
    expect(profile.status).toBe(200);
    const renamed = await fetch(`${api}/account/profile`, {
      method: "PATCH",
      headers: { ...headers, cookie },
      body: JSON.stringify({ name: "Runtime" }),
    });
    expect(renamed.status).toBe(200);
    const out = await fetch(`${api}/auth/logout`, {
      method: "POST",
      headers: { ...headers, cookie },
      body: "{}",
    });
    expect(out.status).toBe(204);
  });

  it("has exactly the cart privileges the API needs, and still cannot touch inventory (Phase 07)", async () => {
    const tables: Record<string, string[]> = {
      carts: ["SELECT", "INSERT", "DELETE"],
      cart_items: ["SELECT", "INSERT", "DELETE"],
    };
    for (const [table, allowed] of Object.entries(tables)) {
      for (const privilege of [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER",
      ]) {
        const { rows } = await asRuntime.query<{ can: boolean }>(
          "SELECT has_table_privilege(current_user, $1, $2) AS can",
          [`public.${table}`, privilege],
        );
        expect(rows[0]?.can, `${table} ${privilege}`).toBe(allowed.includes(privilege));
      }
    }

    const columns: [string, string, boolean][] = [
      ["carts", "expires_at", true],
      ["carts", "customer_id", false],
      ["carts", "guest_token_hash", false],
      ["cart_items", "quantity", true],
      ["cart_items", "unit_price_paise_at_add", true],
      ["cart_items", "last_request_key", true],
      ["cart_items", "cart_id", false],
      ["cart_items", "variant_id", false],
      ["inventory_levels", "on_hand", false],
      ["inventory_levels", "reserved", false],
    ];
    for (const [table, column, expected] of columns) {
      const { rows } = await asRuntime.query<{ can: boolean }>(
        "SELECT has_column_privilege(current_user, $1, $2, 'UPDATE') AS can",
        [`public.${table}`, column],
      );
      expect(rows[0]?.can, `${table}.${column}`).toBe(expected);
    }
    // A cart cannot be handed to another owner, nor a line moved to another cart.
    expect(await refusal("UPDATE carts SET customer_id = NULL")).toBe(DENIED);
    expect(await refusal("UPDATE cart_items SET cart_id = cart_id")).toBe(DENIED);
    expect(await refusal("UPDATE inventory_levels SET reserved = 1")).toBe(DENIED);
  });

  it("runs the whole cart flow, including the sign-in merge (Phase 07)", async () => {
    const api = `${app.baseUrl}/api/v1`;
    const headers = { origin: "http://storefront.test", "content-type": "application/json" };
    const stock = () =>
      db.admin.query(
        "SELECT variant_id, on_hand, reserved, updated_at FROM inventory_levels ORDER BY 1",
      );
    const before = (await stock()).rows;
    const cookieOf = (response: Response, name: string): string =>
      response.headers
        .getSetCookie()
        .find((value) => value.startsWith(`${name}=`))
        ?.split(";")[0] ?? "";

    const added = await fetch(`${api}/cart/items`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        sku: "SYN-PLAIN-CHALK-120X180",
        quantity: 2,
        requestKey: "runtime-add-1",
      }),
    });
    expect(added.status).toBe(200);
    const guest = cookieOf(added, "cc_cart");
    const { data: bag } = (await added.json()) as { data: { lines: { id: string }[] } };
    const lineId = bag.lines[0]?.id ?? "";

    const changed = await fetch(`${api}/cart/items/${lineId}`, {
      method: "PATCH",
      headers: { ...headers, cookie: guest },
      body: JSON.stringify({ quantity: 1 }),
    });
    expect(changed.status).toBe(200);

    const registered = await fetch(`${api}/auth/register`, {
      method: "POST",
      headers: { ...headers, cookie: guest },
      body: JSON.stringify({
        email: `runtime-bag-${Date.now()}@example.in`,
        password: "quiet-linen-harbour-42",
      }),
    });
    expect(registered.status).toBe(201);
    const session = cookieOf(registered, "cc_session");

    const merged = await fetch(`${api}/cart`, { headers: { cookie: session } });
    expect(merged.status).toBe(200);
    const { data: mine } = (await merged.json()) as {
      data: { count: number; lines: { id: string; sku: string }[] };
    };
    expect(mine.count).toBe(1);
    expect(mine.lines.map((item) => item.sku)).toEqual(["SYN-PLAIN-CHALK-120X180"]);

    const removed = await fetch(`${api}/cart/items/${mine.lines[0]?.id ?? ""}`, {
      method: "DELETE",
      headers: { origin: "http://storefront.test", cookie: session },
    });
    expect(removed.status).toBe(200);
    expect((await stock()).rows).toEqual(before);
  });

  it("is refused when it tries to write catalogue data", async () => {
    const before = await db.admin.query("SELECT count(*)::int AS n FROM products");

    expect(await refusal("INSERT INTO materials (slug, name) VALUES ('nylon', 'Nylon')")).toBe(
      DENIED,
    );
    expect(await refusal("UPDATE product_variants SET price_paise = 1")).toBe(DENIED);
    expect(await refusal("UPDATE inventory_levels SET on_hand = 99")).toBe(DENIED);
    expect(await refusal("UPDATE products SET status = 'published'")).toBe(DENIED);
    expect(await refusal("DELETE FROM product_media")).toBe(DENIED);
    expect(await refusal("TRUNCATE products CASCADE")).toBe(DENIED);

    const after = await db.admin.query("SELECT count(*)::int AS n FROM products");
    expect(after.rows).toEqual(before.rows);
  });

  it("is refused when it tries to change the schema", async () => {
    expect(await refusal("CREATE TABLE public.intruder (id integer)")).toBe(DENIED);
    expect(await refusal("ALTER TABLE products ADD COLUMN intruder text")).toBe(DENIED);
    expect(await refusal("DROP TABLE product_media")).toBe(DENIED);
    expect(await refusal("DROP INDEX products_published_listing_idx")).toBe(DENIED);
    expect(await refusal("ALTER TABLE products DISABLE TRIGGER products_set_updated_at")).toBe(
      DENIED,
    );
    expect(await refusal("CREATE SCHEMA intruder")).toBe(DENIED);
    expect(
      await refusal("CREATE FUNCTION public.intruder() RETURNS int LANGUAGE sql AS 'SELECT 1'"),
    ).toBe(DENIED);
  });

  it("cannot read or alter migration history, or run migrations", async () => {
    expect(await refusal("SELECT * FROM drizzle.__drizzle_migrations")).toBe(DENIED);
    expect(await refusal("DELETE FROM drizzle.__drizzle_migrations")).toBe(DENIED);

    await expect(runMigrations(runtimeUrl)).rejects.toMatchObject({ code: DENIED });
    const status = await migrationStatus(db.url);
    expect(status.pending).toEqual([]);
  });

  it("cannot raise its own privileges", async () => {
    const admin = decodeURIComponent(new URL(db.url).username);

    expect(await refusal(`SET ROLE "${admin}"`)).toBe(DENIED);
    expect(await refusal(`ALTER ROLE "${role}" SUPERUSER`)).toBe(DENIED);
    expect(await refusal(`ALTER ROLE "${role}" CREATEROLE`)).toBe(DENIED);
    expect(await refusal("CREATE ROLE intruder LOGIN")).toBe(DENIED);
    expect(await refusal(`GRANT "${admin}" TO "${role}"`)).toBe(DENIED);
    // PostgreSQL answers a GRANT from a role without grant option with a warning, not an
    // error, so check the outcome rather than the response: nothing was granted.
    await refusal(`GRANT INSERT ON products TO "${role}"`);
    const { rows } = await asRuntime.query<{ can: boolean }>(
      "SELECT has_table_privilege(current_user, 'public.products', 'INSERT') AS can",
    );
    expect(rows[0]?.can).toBe(false);
    expect(await refusal(`ALTER TABLE products OWNER TO "${role}"`)).toBe(DENIED);
  });

  it("has no attributes beyond logging in", async () => {
    const { rows } = await db.admin.query(
      `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
       FROM pg_roles WHERE rolname = $1`,
      [role],
    );

    expect(rows[0]).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolbypassrls: false,
    });
  });

  it("can be provisioned again to rotate the password, without losing access", async () => {
    const rotatedUrl = urlFor(randomBytes(16).toString("hex"));

    const result = await provisionRuntimeRole(db.url, rotatedUrl, {});

    expect(result.created).toBe(false);
    const old = new pg.Client({ connectionString: runtimeUrl });
    await expect(old.connect()).rejects.toMatchObject({ code: "28P01" });
    const rotated = new pg.Client({ connectionString: rotatedUrl });
    await rotated.connect();
    const { rowCount } = await rotated.query("SELECT 1 FROM products LIMIT 1");
    await rotated.end();
    expect(rowCount).toBe(1);
  });

  it("refuses to take over a role that already owns database objects", async () => {
    const owner = `${TEST_DATABASE_PREFIX}${runId}_owner_${randomBytes(2).toString("hex")}`;
    await db.admin.query(`CREATE ROLE "${owner}" NOLOGIN`);
    await db.admin.query(`CREATE TABLE owned_elsewhere (id integer)`);
    await db.admin.query(`ALTER TABLE owned_elsewhere OWNER TO "${owner}"`);
    const target = new URL(db.url);
    target.username = owner;
    target.password = "a-sufficiently-long-password";

    try {
      await expect(provisionRuntimeRole(db.url, target.toString(), {})).rejects.toThrow(
        /superuser or owns database objects/,
      );
      const { rows } = await db.admin.query("SELECT rolcanlogin FROM pg_roles WHERE rolname = $1", [
        owner,
      ]);
      expect(rows[0]).toEqual({ rolcanlogin: false });
    } finally {
      await db.admin.query("DROP TABLE owned_elsewhere");
      await dropTestRole(serverUrl, owner);
    }
  });
});
