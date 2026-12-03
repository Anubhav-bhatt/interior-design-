/*
 * The studio's enquiry desk: read and manage project enquiries from a terminal.
 *
 *   npm run enquiries --workspace Backend -- list [--status new|read|archived|all] [--limit 50]
 *   npm run enquiries --workspace Backend -- show E-3F9A21C0B4
 *   npm run enquiries --workspace Backend -- mark E-3F9A21C0B4 read|archived|new
 *   npm run enquiries --workspace Backend -- export --out ~/enquiries.csv [--status …]
 *   npm run enquiries --workspace Backend -- notify [--watch]
 *   npm run enquiries --workspace Backend -- retry-failed
 *   npm run enquiries --workspace Backend -- status [--max-age 60]
 *
 * Safeguards:
 * - It connects with MIGRATION_DATABASE_URL (or DATABASE_URL): the
 *   administrative role. The API's runtime role cannot read enquiries, by
 *   design, and no HTTP route reads them.
 * - With NODE_ENV=production it refuses to run unless --production is given.
 * - Personal data goes only to this terminal or to an export file. An export
 *   is written with mode 0600, never over an existing file, and never inside
 *   the repository (where it could be committed).
 * - `notify` sends the studio's pending notifications (see
 *   src/modules/enquiry/enquiry.notifications.ts); it prints counts only.
 *
 * For a scheduler (exit code 1 means somebody should look):
 * - `notify` exits 1 when a notification failed for the last time, or when
 *   production cannot send at all (no address, no provider, refused);
 * - `status` exits 1 when any notification has failed, or one has waited longer
 *   than --max-age minutes. It prints counts only, never personal data.
 */
import { existsSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import pg from "pg";

import { loadConfig } from "../src/config/env.ts";
import { createMailer } from "../src/lib/mailer.ts";
import {
  dispatchEnquiryNotifications,
  PROPERTY_SIZE_LABELS,
  REQUEST_LABELS,
  retryFailedNotifications,
  SERVICE_LABELS,
  type DispatchReport,
} from "../src/modules/enquiry/enquiry.notifications.ts";
import {
  ENQUIRY_STATUSES,
  exportEnquiries,
  findEnquiries,
  listEnquiries,
  notificationHealth,
  setEnquiryStatus,
  toCsv,
  type EnquiryStatus,
} from "../src/modules/enquiry/enquiry.operator.ts";

const REPOSITORY = path.resolve(import.meta.dirname, "../..");
const WATCH_INTERVAL_MS = 60_000;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(`--${name}`);
const option = (name: string): string | undefined => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const positional = args.filter(
  (arg, index) =>
    !arg.startsWith("--") && !/^--(status|limit|out|max-age)$/.test(args[index - 1] ?? ""),
);

const config = loadConfig();
if (config.env === "production" && !flag("production")) {
  fail("NODE_ENV is production. Re-run with --production to confirm you mean the live enquiries.");
}
const url = process.env.MIGRATION_DATABASE_URL ?? config.database?.url;
if (url === undefined || url === "")
  fail("No database URL: set MIGRATION_DATABASE_URL or DATABASE_URL.");

function statusOption(fallback: EnquiryStatus | null): EnquiryStatus | null {
  const value = option("status");
  if (value === undefined) return fallback;
  if (value === "all") return null;
  if ((ENQUIRY_STATUSES as readonly string[]).includes(value)) return value as EnquiryStatus;
  return fail(`--status must be one of: ${ENQUIRY_STATUSES.join(", ")}, all.`);
}

const date = (value: Date | null): string =>
  value === null ? "—" : `${value.toISOString().slice(0, 16).replace("T", " ")} UTC`;

function describe(report: DispatchReport): string {
  if (report.blocked === "no_recipient") {
    return `Not sent: STUDIO_NOTIFICATION_EMAIL is not set. ${report.waiting} notification(s) waiting.`;
  }
  if (report.blocked === "no_provider") {
    return `Not sent: no email provider is configured (MAIL_TRANSPORT=disabled). ${report.waiting} notification(s) waiting.`;
  }
  if (report.blocked === "provider_refused") {
    return `Stopped: the email provider refused the key or the sender's domain. Sent ${report.sent}; ${report.waiting} notification(s) waiting.`;
  }
  if (report.blocked === "provider_busy") {
    return `Stopped: the email provider's sending limit was reached. Sent ${report.sent}; ${report.waiting} notification(s) waiting for the next run.`;
  }
  return `Sent ${report.sent}; retrying later ${report.retrying}; failed ${report.failed}; still waiting ${report.waiting}.`;
}

const pool = new pg.Pool({ connectionString: url, max: 2 });
try {
  switch (command) {
    case "list": {
      const status = statusOption("new");
      const limit = Number(option("limit") ?? 50);
      const rows = await listEnquiries(pool, {
        status,
        limit: Number.isFinite(limit) ? limit : 50,
      });
      if (rows.length === 0) {
        console.log(`No ${status ?? ""} enquiries.`.replace("  ", " "));
        break;
      }
      for (const row of rows) {
        console.log(
          [
            row.reference,
            date(row.createdAt),
            row.status.padEnd(8),
            (REQUEST_LABELS[row.requestType] ?? "Project enquiry").padEnd(22),
            row.projectType.padEnd(11),
            (row.location ?? "—").slice(0, 24).padEnd(24),
            `${row.name} <${row.email}>`,
            `notification: ${row.notification ?? "none"}`,
          ].join("  "),
        );
      }
      break;
    }
    case "show": {
      const records = await findEnquiries(pool, positional[0] ?? "");
      if (records.length === 0) fail("No enquiry has that reference (it looks like E-3F9A21C0B4).");
      if (records.length > 1) console.log(`${records.length} enquiries share this reference:\n`);
      for (const record of records)
        console.log(
          [
            `Reference:          ${record.reference}`,
            `Received:           ${date(record.createdAt)}`,
            `Status:             ${record.status}`,
            `Asked for:          ${REQUEST_LABELS[record.requestType] ?? "Project enquiry"}`,
            ...(record.preferredDate === null
              ? []
              : [
                  `Preferred date:     ${record.preferredDate}, ${record.preferredTime === null ? "any time" : `${record.preferredTime} IST`} (a request, not a confirmed appointment)`,
                ]),
            `Name:               ${record.name}`,
            `Email:              ${record.email}`,
            `Preferred contact:  ${record.preferredContact}${record.phone === null ? "" : ` (${record.phone})`}`,
            `Kind of space:      ${record.projectType}`,
            `Location:           ${record.location ?? "—"}`,
            ...(record.requestType === "project_enquiry"
              ? []
              : [
                  `Services:           ${record.services.map((item) => SERVICE_LABELS[item] ?? item).join(", ") || "—"}`,
                  `Property size:      ${PROPERTY_SIZE_LABELS[record.propertySize ?? ""] ?? "—"}`,
                ]),
            `Timing:             ${record.timeline ?? "—"}`,
            `Budget:             ${record.budget ?? "—"}`,
            `Consent given:      ${date(record.consentedAt)}`,
            `Notification:       ${record.notification ?? "none"}${record.notificationSentAt === null ? "" : `, sent ${date(record.notificationSentAt)}`}${record.notificationError === null ? "" : `, last error ${record.notificationError}`}`,
            "",
            record.message ?? "(no description given)",
            "",
          ].join("\n"),
        );
      break;
    }
    case "mark": {
      const [reference, status] = positional;
      if (
        reference === undefined ||
        !(ENQUIRY_STATUSES as readonly string[]).includes(status ?? "")
      ) {
        fail(`Usage: mark <reference> <${ENQUIRY_STATUSES.join("|")}>`);
      }
      const outcome = await setEnquiryStatus(pool, reference, status as EnquiryStatus);
      if (outcome === "not_found") fail("No enquiry has that reference.");
      if (outcome === "ambiguous") {
        fail(
          "More than one enquiry has that reference; nothing was changed. Use `show` to see them.",
        );
      }
      console.log(`${reference.toUpperCase()} is now ${status}.`);
      break;
    }
    case "export": {
      const out = option("out");
      if (out === undefined)
        fail("Usage: export --out <file.csv> [--status new|read|archived|all]");
      const target = path.resolve(out.replace(/^~(?=$|\/)/, homedir()));
      const parent = realpathSync(path.dirname(target));
      if (parent === REPOSITORY || parent.startsWith(`${REPOSITORY}${path.sep}`)) {
        fail("Refusing to write personal data inside the repository. Choose a path outside it.");
      }
      if (existsSync(target)) fail(`Refusing to overwrite ${target}.`);
      const records = await exportEnquiries(pool, { status: statusOption(null) });
      writeFileSync(target, toCsv(records), { mode: 0o600, flag: "wx" });
      console.log(
        `Wrote ${records.length} enquiries to ${target} (readable only by you). It contains personal data: keep it private and delete it when done.`,
      );
      break;
    }
    case "notify": {
      const mailer = createMailer(config.mail.settings);
      const recipient = config.mail.studioNotificationEmail;
      const runOnce = async (): Promise<void> => {
        const report = await dispatchEnquiryNotifications(pool, mailer, { recipient });
        console.log(`${new Date().toISOString()}  ${describe(report)}`);
        // A sending limit passes by itself; everything else here needs somebody to look.
        const cannotSend = report.blocked !== null && report.blocked !== "provider_busy";
        if (report.failed > 0 || (config.env === "production" && cannotSend)) process.exitCode = 1;
      };
      await runOnce();
      if (flag("watch")) {
        console.log(`Watching: every ${WATCH_INTERVAL_MS / 1000} s. Ctrl-C to stop.`);
        for (;;) {
          await new Promise((resolve) => setTimeout(resolve, WATCH_INTERVAL_MS));
          await runOnce();
        }
      }
      break;
    }
    case "retry-failed": {
      console.log(
        `${await retryFailedNotifications(pool)} failed notification(s) will be retried.`,
      );
      break;
    }
    case "status": {
      const maxAge = Number(option("max-age") ?? 60);
      if (!Number.isInteger(maxAge) || maxAge < 1)
        fail("--max-age must be a whole number of minutes.");
      const health = await notificationHealth(pool);
      const late = (health.oldestPendingMinutes ?? 0) > maxAge;
      console.log(
        `Notifications: ${health.pending} pending (oldest ${health.oldestPendingMinutes === null ? "—" : `${health.oldestPendingMinutes} min`}), ${health.failed} failed, ${health.sent} sent. ${late || health.failed > 0 ? "NEEDS ATTENTION" : "OK"}`,
      );
      if (late || health.failed > 0) process.exitCode = 1;
      break;
    }
    default:
      fail(
        "Usage: enquiries list|show|mark|export|notify|retry-failed|status (see the top of scripts/enquiries.ts).",
      );
  }
} catch (error) {
  if (error instanceof Error && "code" in error && error.code === "42501") {
    fail(
      "Permission denied. This command needs the migration role (MIGRATION_DATABASE_URL): the API's runtime role cannot read enquiries, by design.",
    );
  }
  throw error;
} finally {
  await pool.end();
}
