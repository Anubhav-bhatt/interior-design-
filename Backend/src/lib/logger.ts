import { pino, type Logger } from "pino";

export type { Logger };

export function createLogger(level: string): Logger {
  return pino({
    level,
    base: { service: "carpet-commerce-api" },
    timestamp: pino.stdTimeFunctions.isoTime,
    // Defence in depth: these fields are not logged today, but must never be.
    redact: {
      paths: ["*.password", "*.connectionString", "*.authorization", "*.cookie", "*.apiKey"],
      censor: "[redacted]",
    },
  });
}
