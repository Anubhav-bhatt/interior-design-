import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createCatalogApp,
  openTestDatabase,
  serve,
  TEST_ORIGIN,
  violation,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";

interface ErrorBody {
  error: { code: string; message: string; details?: { path: string; message: string }[] };
}

const VALID = {
  name: "Asha Rao",
  email: "asha@example.in",
  projectType: "hospitality",
  location: "Pune",
  timeline: "3_to_6_months",
  message: "A small restaurant of twelve tables, reached along a narrow corridor.",
  consent: true,
};

describe("enquiries API", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let proxied: RunningApp;
  let counter = 0;

  /** A fresh address for each test, so the per-address limit never carries over. */
  const address = (): string => `client-${Date.now()}-${(counter += 1)}@example.in`;

  async function post(
    body: unknown,
    {
      origin = TEST_ORIGIN,
      headers = {},
      base = app.baseUrl,
      raw,
    }: {
      origin?: string | null;
      headers?: Record<string, string>;
      base?: string;
      raw?: string;
    } = {},
  ) {
    const response = await fetch(`${base}/api/v1/enquiries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(origin === null ? {} : { origin }),
        ...headers,
      },
      // Each form carries its own submission ID; tests that repeat one pass it explicitly.
      body:
        raw ??
        JSON.stringify(
          body !== null && typeof body === "object" && !("submissionId" in body)
            ? { submissionId: randomUUID(), ...body }
            : body,
        ),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      text,
      json: JSON.parse(text) as unknown,
    };
  }

  async function stored(email: string) {
    const { rows } = await db.admin.query<Record<string, unknown>>(
      "SELECT * FROM enquiries WHERE email = $1 ORDER BY created_at",
      [email],
    );
    return rows;
  }

  beforeAll(async () => {
    db = await openTestDatabase("enquiry");
    app = await serve(createCatalogApp(db.database));
    proxied = await serve(createCatalogApp(db.database, { trustProxy: 1 }));
  });

  afterAll(async () => {
    await proxied.close();
    await app.close();
    await db.close();
  });

  it("stores a valid enquiry and says only that it was received", async () => {
    const email = address();
    const reply = await post({ ...VALID, email });

    expect(reply.status).toBe(201);
    expect(reply.json).toEqual({
      data: { received: true, reference: expect.stringMatching(/^E-[0-9A-F]{10}$/) as string },
    });
    expect(reply.headers.get("cache-control")).toBe("no-store");
    expect(reply.text).not.toContain(email);

    const rows = await stored(email);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Asha Rao",
      email,
      project_type: "hospitality",
      location: "Pune",
      timeline: "3_to_6_months",
      budget: null,
      preferred_contact: "email",
      phone: null,
      message: VALID.message,
      status: "new",
      reference: (reply.json as { data: { reference: string } }).data.reference,
    });
    expect(rows[0]?.consented_at).toBeInstanceOf(Date);
    // Nothing about the sender's device or network is kept.
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
      [
        "consented_at",
        "created_at",
        "email",
        "id",
        "location",
        "message",
        "name",
        "project_type",
        "status",
        "timeline",
        "updated_at",
        "submission_id",
        "reference",
        "budget",
        "preferred_contact",
        "phone",
      ].sort(),
    );
  });

  it("stores optional answers left blank as not given, and requires a location", async () => {
    const email = address();
    const reply = await post({ ...VALID, email, timeline: null, budget: " ", phone: "" });
    expect(reply.status).toBe(201);
    expect(await stored(email)).toMatchObject([{ timeline: null, budget: null, phone: null }]);
    const noPlace = await post({ ...VALID, email: address(), location: "  " });
    expect(noPlace.status).toBe(400);
  });

  it("stores the same form once, however often it is sent, with one reference", async () => {
    const email = address();
    const submissionId = randomUUID();
    const first = await post({ ...VALID, email, submissionId });
    const again = await post({ ...VALID, email, submissionId });
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.json).toEqual(first.json);
    expect(await stored(email)).toHaveLength(1);
    // A repeat does not use up the address's allowance: two more new forms are accepted.
    expect((await post({ ...VALID, email })).status).toBe(201);
    expect((await post({ ...VALID, email })).status).toBe(201);
  });

  it("keeps a phone number only when one is given, and requires it for a call back", async () => {
    const email = address();
    expect(
      (await post({ ...VALID, email, preferredContact: "phone", phone: "+91 98765 43210" })).status,
    ).toBe(201);
    expect(await stored(email)).toMatchObject([
      { preferred_contact: "phone", phone: "+91 98765 43210" },
    ]);
    const noNumber = await post({ ...VALID, email: address(), preferredContact: "phone" });
    expect(noNumber.status).toBe(400);
    expect((noNumber.json as ErrorBody).error.details?.map((detail) => detail.path)).toEqual([
      "phone",
    ]);
  });

  it("queues the studio's notification in the same transaction as the enquiry", async () => {
    const email = address();
    expect((await post({ ...VALID, email })).status).toBe(201);
    const { rows } = await db.admin.query<Record<string, unknown>>(
      `SELECT n.kind, n.status, n.attempts, e.email
         FROM enquiry_notifications n JOIN enquiries e ON e.id = n.enquiry_id
        WHERE e.email = $1`,
      [email],
    );
    expect(rows).toEqual([{ kind: "studio_new_enquiry", status: "pending", attempts: 0, email }]);
  });

  it("names each invalid field, and stores nothing", async () => {
    const email = address();
    const reply = await post({
      ...VALID,
      email,
      name: "",
      projectType: "castle",
      message: "Short",
      consent: false,
    });
    expect(reply.status).toBe(400);
    const body = reply.json as ErrorBody;
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details?.map((detail) => detail.path).sort()).toEqual(
      ["consent", "message", "name", "projectType"].sort(),
    );
    expect(await stored(email)).toEqual([]);
  });

  it("refuses fields a client should not set", async () => {
    const reply = await post({ ...VALID, email: address(), status: "read" });
    expect(reply.status).toBe(400);
  });

  it("refuses the hidden field that only automated form fillers complete", async () => {
    const email = address();
    const reply = await post({ ...VALID, email, website: "https://spam.example" });
    expect(reply.status).toBe(400);
    expect(await stored(email)).toEqual([]);
  });

  it("refuses requests that did not come from the storefront", async () => {
    expect((await post({ ...VALID, email: address() }, { origin: null })).status).toBe(403);
    expect(
      (await post({ ...VALID, email: address() }, { origin: "https://elsewhere.example" })).status,
    ).toBe(403);
    expect(
      (await post({ ...VALID, email: address() }, { headers: { "sec-fetch-site": "cross-site" } }))
        .status,
    ).toBe(403);
    // A cross-site HTML form cannot send JSON; anything else is refused.
    expect(
      (
        await post(null, {
          headers: { "content-type": "application/x-www-form-urlencoded" },
          raw: "name=a",
        })
      ).status,
    ).toBe(415);
  });

  it("refuses a body over 16 KB before reading it", async () => {
    const reply = await post({ ...VALID, email: address(), message: "x".repeat(17_000) });
    expect(reply.status).toBe(413);
  });

  it("accepts three enquiries an hour from one address, then asks it to wait", async () => {
    const email = address();
    for (let index = 0; index < 3; index += 1) {
      expect((await post({ ...VALID, email })).status).toBe(201);
    }
    const blocked = await post({ ...VALID, email: email.toUpperCase() });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await stored(email)).toHaveLength(3);
    // Someone else is unaffected.
    expect((await post({ ...VALID, email: address() })).status).toBe(201);
  });

  it("limits one client to ten an hour, but only when a trusted proxy names it", async () => {
    const headers = { "x-forwarded-for": "198.51.100.23" };
    for (let index = 0; index < 10; index += 1) {
      expect(
        (await post({ ...VALID, email: address() }, { headers, base: proxied.baseUrl })).status,
      ).toBe(201);
    }
    expect(
      (await post({ ...VALID, email: address() }, { headers, base: proxied.baseUrl })).status,
    ).toBe(429);
    // Without a trusted proxy the header is ignored: it cannot be used to lock others out.
    expect((await post({ ...VALID, email: address() }, { headers })).status).toBe(201);
  });

  it("enforces its rules in PostgreSQL too", async () => {
    const insert = (email: string, message: string) =>
      db.admin.query(
        `INSERT INTO enquiries (name, email, project_type, message, consented_at)
         VALUES ('Test', $1, 'other', $2, now())`,
        [email, message],
      );
    expect((await violation(insert("no-at-sign", VALID.message))).constraint).toBe(
      "enquiries_email_format",
    );
    expect((await violation(insert("a@b.in", "short"))).constraint).toBe(
      "enquiries_message_length",
    );
    const contact = (preferred: string, phone: string | null) =>
      db.admin.query(
        `INSERT INTO enquiries (name, email, project_type, message, consented_at, preferred_contact, phone)
         VALUES ('Test', 'a@b.in', 'other', $1, now(), $2::enquiry_contact_method, $3)`,
        [VALID.message, preferred, phone],
      );
    expect((await violation(contact("phone", null))).constraint).toBe(
      "enquiries_phone_when_preferred",
    );
    expect((await violation(contact("email", "call me"))).constraint).toBe(
      "enquiries_phone_format",
    );
    // The reference is derived by the database and cannot be written.
    expect(
      (
        await violation(
          db.admin.query(
            `INSERT INTO enquiries (name, email, project_type, message, consented_at, reference)
             VALUES ('Test', 'a@b.in', 'other', $1, now(), 'E-0000000000')`,
            [VALID.message],
          ),
        )
      ).code,
    ).toBe("428C9");
  });
});
