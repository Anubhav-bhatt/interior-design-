import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createDisabledMailer,
  createMemoryMailer,
  MailUnavailableError,
  type Mailer,
} from "../../src/lib/mailer.ts";
import {
  dispatchEnquiryNotifications,
  MAX_ATTEMPTS,
  retryFailedNotifications,
} from "../../src/modules/enquiry/enquiry.notifications.ts";
import {
  exportEnquiries,
  findEnquiries,
  listEnquiries,
  setEnquiryStatus,
  toCsv,
} from "../../src/modules/enquiry/enquiry.operator.ts";
import { openTestDatabase, type TestDatabase } from "../support/integration.ts";

const run = promisify(execFile);
const SCRIPT = path.resolve(import.meta.dirname, "../../scripts/enquiries.ts");
const REPOSITORY = path.resolve(import.meta.dirname, "../../..");
const MESSAGE = "A two-bedroom apartment with a long living room facing east.";

/*
 * The operator's side of enquiries: delivering the studio's notifications from
 * the outbox, and reading, marking and exporting enquiries. All of it runs
 * with the migration role; none of it is reachable over HTTP.
 */
describe("enquiry operations", () => {
  let db: TestDatabase;

  /** Stores an enquiry the way the API does; the trigger queues its notification. */
  async function enquiry(
    overrides: { email?: string; submissionId?: string; phone?: string | null } = {},
  ): Promise<{ email: string; submissionId: string }> {
    const email = overrides.email ?? `ops-${randomUUID()}@example.in`;
    const submissionId = overrides.submissionId ?? randomUUID();
    const phone = overrides.phone ?? null;
    await db.admin.query(
      `INSERT INTO enquiries (submission_id, name, email, project_type, location, timeline,
                              budget, preferred_contact, phone, message, consented_at)
       VALUES ($1, 'Asha Rao', $2, 'residential', 'Pune', '3_to_6_months', 'Around 40 lakh',
               $3::enquiry_contact_method, $4, $5, now())`,
      [submissionId, email, phone === null ? "email" : "phone", phone, MESSAGE],
    );
    return { email, submissionId };
  }

  async function notifications(): Promise<
    { status: string; attempts: number; last_error: string | null; due: boolean }[]
  > {
    const { rows } = await db.admin.query<{
      status: string;
      attempts: number;
      last_error: string | null;
      due: boolean;
    }>(
      `SELECT status::text, attempts, last_error, next_attempt_at <= now() AS due
         FROM enquiry_notifications ORDER BY created_at`,
    );
    return rows;
  }

  beforeAll(async () => {
    db = await openTestDatabase("enquiry_ops");
  });

  beforeEach(async () => {
    await db.admin.query("DELETE FROM enquiries");
  });

  afterAll(async () => {
    await db.close();
  });

  describe("notification delivery", () => {
    it("waits, changing nothing, while the studio has given no address", async () => {
      await enquiry();
      const mailer = createMemoryMailer();
      const report = await dispatchEnquiryNotifications(db.admin, mailer, { recipient: null });
      expect(report).toMatchObject({ blocked: "no_recipient", sent: 0, waiting: 1 });
      expect(mailer.messages).toEqual([]);
      expect(await notifications()).toEqual([
        { status: "pending", attempts: 0, last_error: null, due: true },
      ]);
    });

    it("waits, changing nothing, while no email provider is configured", async () => {
      await enquiry();
      const report = await dispatchEnquiryNotifications(db.admin, createDisabledMailer(), {
        recipient: "studio@example.in",
      });
      expect(report).toMatchObject({ blocked: "no_provider", sent: 0, waiting: 1 });
      expect(await notifications()).toMatchObject([{ status: "pending", attempts: 0 }]);
    });

    it("sends each notification once, to the studio, with everything the sender gave", async () => {
      const { email, submissionId } = await enquiry({ phone: "+91 98765 43210" });
      const mailer = createMemoryMailer();
      const first = await dispatchEnquiryNotifications(db.admin, mailer, {
        recipient: "studio@example.in",
      });
      expect(first).toEqual({ sent: 1, retrying: 0, failed: 0, waiting: 0, blocked: null });
      const again = await dispatchEnquiryNotifications(db.admin, mailer, {
        recipient: "studio@example.in",
      });
      expect(again.sent).toBe(0);
      expect(mailer.messages).toHaveLength(1);

      const reference = `E-${submissionId.replaceAll("-", "").slice(0, 10).toUpperCase()}`;
      const [message] = mailer.messages;
      const { rows } = await db.admin.query<{ id: string }>("SELECT id FROM enquiry_notifications");
      expect(message).toMatchObject({
        to: "studio@example.in",
        replyTo: email,
        idempotencyKey: rows[0]?.id,
        subject: `New enquiry ${reference}: A home, Pune`,
      });
      for (const part of [
        `Reference: ${reference}`,
        "Name: Asha Rao",
        `Email: ${email}`,
        "Preferred contact: Phone, +91 98765 43210",
        "Timing: In three to six months",
        "Budget: Around 40 lakh",
        MESSAGE,
      ]) {
        expect(message?.text).toContain(part);
      }
      expect(await notifications()).toMatchObject([{ status: "sent", attempts: 1 }]);
    });

    it("records a failure without its content, backs off, and keeps the enquiry", async () => {
      await enquiry();
      const failing: Mailer = {
        transport: "outbox",
        send: () => Promise.reject(new TypeError("connection reset by provider for asha@…")),
      };
      const report = await dispatchEnquiryNotifications(db.admin, failing, {
        recipient: "studio@example.in",
      });
      expect(report).toMatchObject({ sent: 0, retrying: 1, failed: 0, waiting: 1 });
      // Only the error's class is kept, never what it said.
      expect(await notifications()).toEqual([
        { status: "pending", attempts: 1, last_error: "TypeError", due: false },
      ]);
      // Not due yet: a second run attempts nothing.
      expect(
        (await dispatchEnquiryNotifications(db.admin, failing, { recipient: "studio@example.in" }))
          .retrying,
      ).toBe(0);
      const { rows } = await db.admin.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM enquiries",
      );
      expect(rows[0]?.n).toBe(1);
    });

    it("gives up after the last attempt, until an operator retries", async () => {
      await enquiry();
      await db.admin.query("UPDATE enquiry_notifications SET attempts = $1", [MAX_ATTEMPTS - 1]);
      const failing: Mailer = { transport: "outbox", send: () => Promise.reject(new Error("no")) };
      const report = await dispatchEnquiryNotifications(db.admin, failing, {
        recipient: "studio@example.in",
      });
      expect(report).toMatchObject({ failed: 1, waiting: 0 });
      expect(await notifications()).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS }]);

      expect(await retryFailedNotifications(db.admin)).toBe(1);
      const mailer = createMemoryMailer();
      await dispatchEnquiryNotifications(db.admin, mailer, { recipient: "studio@example.in" });
      expect(mailer.messages).toHaveLength(1);
      expect(await notifications()).toMatchObject([{ status: "sent" }]);
    });

    it("leaves a notification untouched when the provider turns out to be unavailable", async () => {
      await enquiry();
      const unavailable: Mailer = {
        transport: "outbox",
        send: () => Promise.reject(new MailUnavailableError("provider not configured")),
      };
      const report = await dispatchEnquiryNotifications(db.admin, unavailable, {
        recipient: "studio@example.in",
      });
      expect(report.blocked).toBe("no_provider");
      expect(await notifications()).toEqual([
        { status: "pending", attempts: 0, last_error: null, due: true },
      ]);
    });

    it("never sends one notification twice, even with two dispatchers at once", async () => {
      for (let index = 0; index < 6; index += 1) await enquiry();
      const mailer = createMemoryMailer();
      const slow: Mailer = {
        transport: "outbox",
        async send(message) {
          await new Promise((resolve) => setTimeout(resolve, 20));
          await mailer.send(message);
        },
      };
      const [a, b] = await Promise.all([
        dispatchEnquiryNotifications(db.admin, slow, { recipient: "studio@example.in" }),
        dispatchEnquiryNotifications(db.admin, slow, { recipient: "studio@example.in" }),
      ]);
      expect(a.sent + b.sent).toBe(6);
      const keys = mailer.messages.map((message) => message.idempotencyKey);
      expect(new Set(keys).size).toBe(6);
      expect(keys).toHaveLength(6);
    });
  });

  describe("reading and managing enquiries", () => {
    it("lists new enquiries, newest first, and marks one read by its reference", async () => {
      const older = await enquiry();
      const newer = await enquiry();
      const listed = await listEnquiries(db.admin);
      expect(listed.map((row) => row.email)).toEqual([newer.email, older.email]);
      expect(listed[0]).toMatchObject({ status: "new", notification: "pending" });

      const reference = listed[1]?.reference ?? "";
      expect(await setEnquiryStatus(db.admin, reference.toLowerCase(), "read")).toBe("changed");
      expect((await listEnquiries(db.admin)).map((row) => row.email)).toEqual([newer.email]);
      expect(await listEnquiries(db.admin, { status: null })).toHaveLength(2);
      expect(await setEnquiryStatus(db.admin, "E-0000000000", "read")).toBe("not_found");
      expect(await setEnquiryStatus(db.admin, "not a reference", "read")).toBe("not_found");
    });

    it("shows every enquiry sharing a reference, and changes none of them by it", async () => {
      // Two submission IDs whose first ten hex digits match share a reference.
      const shared = "3f9a21c0b4";
      const first = await enquiry({
        submissionId: `${shared.slice(0, 8)}-${shared.slice(8)}11-4111-8111-111111111111`,
      });
      const second = await enquiry({
        submissionId: `${shared.slice(0, 8)}-${shared.slice(8)}22-4222-8222-222222222222`,
      });
      const found = await findEnquiries(db.admin, "e-3f9a21c0b4");
      expect(found.map((record) => record.email)).toEqual([first.email, second.email]);
      expect(found[0]).toMatchObject({ message: MESSAGE, budget: "Around 40 lakh" });
      expect(await setEnquiryStatus(db.admin, "E-3F9A21C0B4", "archived")).toBe("ambiguous");
      expect((await listEnquiries(db.admin)).every((row) => row.status === "new")).toBe(true);
    });

    it("exports CSV that a spreadsheet cannot mistake for formulas", async () => {
      await enquiry();
      await db.admin.query(
        `UPDATE enquiries SET name = '=HYPERLINK("http://x.example","click")', message = $1`,
        ['He said "a long room", then:\nsecond line, which is long enough'],
      );
      const csv = toCsv(await exportEnquiries(db.admin));
      const [header, ...rest] = csv.trimEnd().split("\r\n");
      expect(header).toBe(
        "reference,createdAt,status,name,email,preferredContact,phone,projectType,location,timeline,budget,message",
      );
      const body = rest.join("\r\n");
      expect(body).toContain(`"'=HYPERLINK(""http://x.example"",""click"")"`);
      expect(body).toContain(`"He said ""a long room"", then:\nsecond line, which is long enough"`);
    });
  });

  describe("the operator command's safeguards", () => {
    const env = (extra: Record<string, string> = {}) => ({
      PATH: process.env.PATH ?? "",
      DATABASE_URL: db.url,
      MIGRATION_DATABASE_URL: db.url,
      ...extra,
    });

    it("refuses production unless asked explicitly", async () => {
      const result = await run(process.execPath, [SCRIPT, "list"], {
        env: env({ NODE_ENV: "production", PUBLIC_SITE_URL: "https://studio.example" }),
      }).catch((error: unknown) => error as { code: number; stderr: string });
      expect(result).toMatchObject({ code: 1 });
      expect((result as { stderr: string }).stderr).toContain("--production");
    });

    it("never writes an export inside the repository, nor over an existing file", async () => {
      await enquiry();
      const inside = await run(
        process.execPath,
        [SCRIPT, "export", "--out", path.join(REPOSITORY, "enquiries.csv")],
        { env: env() },
      ).catch((error: unknown) => error as { code: number; stderr: string });
      expect(inside).toMatchObject({ code: 1 });
      expect((inside as { stderr: string }).stderr).toContain("inside the repository");

      const folder = mkdtempSync(path.join(tmpdir(), "enquiries-export-"));
      try {
        const out = path.join(folder, "enquiries.csv");
        await run(process.execPath, [SCRIPT, "export", "--out", out], { env: env() });
        expect(statSync(out).mode & 0o777).toBe(0o600);
        expect(readFileSync(out, "utf8")).toContain("Asha Rao");
        const again = await run(process.execPath, [SCRIPT, "export", "--out", out], {
          env: env(),
        }).catch((error: unknown) => error as { code: number; stderr: string });
        expect((again as { stderr: string }).stderr).toContain("Refusing to overwrite");
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });
});
