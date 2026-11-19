/*
 * Development only: prints the newest message in the local email outbox, so a
 * verification or password-reset link can be opened without an email provider.
 *
 *   npm run mail:latest --workspace Backend
 *
 * The outbox exists only when MAIL_TRANSPORT is "outbox", which the API
 * refuses in production.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { loadConfig } from "../src/config/env.ts";

const config = loadConfig();
if (config.env === "production") {
  console.error("The local outbox is not available in production.");
  process.exit(1);
}

const directory = config.mail.outboxDir;
const files = (await readdir(directory).catch(() => []))
  .filter((name) => name.endsWith(".json"))
  .sort();
const newest = files.at(-1);
if (newest === undefined) {
  console.log(`No messages in ${directory}.`);
} else {
  const message = JSON.parse(await readFile(path.join(directory, newest), "utf8")) as {
    to: string;
    subject: string;
    text: string;
    sentAt: string;
  };
  console.log(
    `To: ${message.to}\nSubject: ${message.subject}\nSent: ${message.sentAt}\n\n${message.text}`,
  );
}
