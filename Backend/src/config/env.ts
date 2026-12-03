import { z } from "zod";

import type { MailerSettings } from "../lib/mailer.ts";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    DATABASE_REQUIRED: z.stringbool().default(true),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5_000),
    DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(600_000).default(30_000),
    DATABASE_QUERY_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),

    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(10_000),

    // --- Customer accounts (Phase 06) ---
    /** The storefront's public origin: links in emails, and the default allowed origin. */
    PUBLIC_SITE_URL: z.url({ protocol: /^https?$/ }).optional(),
    /** Origins allowed to make state-changing requests (comma-separated). Defaults to PUBLIC_SITE_URL. */
    ALLOWED_ORIGINS: z.string().optional(),
    /**
     * How many proxies in front of the API to trust for the client address
     * (X-Forwarded-For). 0, the default, trusts none: the socket address is used.
     */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    /** Secure, __Host- prefixed session cookie. Defaults to true in production. */
    SESSION_COOKIE_SECURE: z.stringbool().optional(),
    SESSION_IDLE_TIMEOUT_HOURS: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .default(24 * 7),
    SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 90)
      .default(24 * 30),
    /**
     * `outbox` writes messages to local files (development and tests only);
     * `disabled` sends nothing; `resend` delivers through Resend and needs
     * RESEND_API_KEY and MAIL_FROM.
     */
    MAIL_TRANSPORT: z.enum(["outbox", "disabled", "resend"]).optional(),
    MAIL_OUTBOX_DIR: z.string().min(1).optional(),
    /** The provider's key. A secret: only ever in the environment. */
    RESEND_API_KEY: z
      .string()
      .regex(/^re_[A-Za-z0-9_]{8,}$/, "Must be a Resend API key")
      .optional(),
    /** The sender, on a domain verified with the provider: an address, or `Name <address>`. */
    MAIL_FROM: z
      .string()
      .max(320)
      .regex(
        /^(?:[^<>@\r\n]+ <[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)$/,
        "Must be an email address, or a name and an address like Studio <enquiries@studio.example>",
      )
      .optional(),
    // --- Enquiry notifications (Phase 09) ---
    /** The studio inbox told about each new enquiry. No default: nothing is sent until it is set. */
    STUDIO_NOTIFICATION_EMAIL: z.email().max(254).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.DATABASE_REQUIRED && env.DATABASE_URL === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "Required when DATABASE_REQUIRED is true",
      });
    }
    if (env.MAIL_TRANSPORT === "resend") {
      for (const name of ["RESEND_API_KEY", "MAIL_FROM"] as const) {
        if (env[name] === undefined) {
          ctx.addIssue({
            code: "custom",
            path: [name],
            message: "Required when MAIL_TRANSPORT is resend",
          });
        }
      }
    }
    if (env.NODE_ENV === "production") {
      if (env.PUBLIC_SITE_URL?.startsWith("https://") !== true) {
        ctx.addIssue({
          code: "custom",
          path: ["PUBLIC_SITE_URL"],
          message: "Required in production, and must use https",
        });
      }
      if (env.MAIL_TRANSPORT === "outbox") {
        ctx.addIssue({
          code: "custom",
          path: ["MAIL_TRANSPORT"],
          message: "The local outbox may not be used in production",
        });
      }
      if (env.SESSION_COOKIE_SECURE === false) {
        ctx.addIssue({
          code: "custom",
          path: ["SESSION_COOKIE_SECURE"],
          message: "Session cookies must be Secure in production",
        });
      }
    }
    if (env.SESSION_ABSOLUTE_TIMEOUT_HOURS < env.SESSION_IDLE_TIMEOUT_HOURS) {
      ctx.addIssue({
        code: "custom",
        path: ["SESSION_ABSOLUTE_TIMEOUT_HOURS"],
        message: "Must not be shorter than SESSION_IDLE_TIMEOUT_HOURS",
      });
    }
    for (const origin of (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .filter((value) => value.trim() !== "")) {
      if (!/^https?:\/\/[^/\s]+$/.test(origin.trim())) {
        ctx.addIssue({
          code: "custom",
          path: ["ALLOWED_ORIGINS"],
          message: "Must be a comma-separated list of origins (scheme://host[:port], no path)",
        });
        break;
      }
    }
  });

export interface DatabaseConfig {
  readonly url: string;
  readonly poolMax: number;
  readonly connectionTimeoutMs: number;
  readonly idleTimeoutMs: number;
  readonly queryTimeoutMs: number;
}

export interface AppConfig {
  readonly env: "development" | "test" | "production";
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  /** `null` only when no DATABASE_URL is set and the database is not required. */
  readonly database: DatabaseConfig | null;
  readonly databaseRequired: boolean;
  readonly shutdownTimeoutMs: number;
  readonly auth: AuthConfig;
  readonly mail: MailConfig;
}

export interface AuthConfig {
  /** The storefront's public origin, for links in emails. */
  readonly publicSiteUrl: string;
  /** Origins whose state-changing requests are accepted (CSRF protection). */
  readonly allowedOrigins: readonly string[];
  /** Proxy hops trusted for the client address; 0 trusts none. */
  readonly trustProxy: number;
  /** Secure cookie with the __Host- prefix (HTTPS only). */
  readonly cookieSecure: boolean;
  readonly idleTimeoutMs: number;
  readonly absoluteTimeoutMs: number;
}

export interface MailConfig {
  readonly transport: "outbox" | "disabled" | "resend";
  /** Directory the outbox transport writes to. */
  readonly outboxDir: string;
  /** How to build the mailer (lib/mailer.ts). Holds the provider's key: never log it. */
  readonly settings: MailerSettings;
  /** Where new-enquiry notifications go; null until the studio provides an address. */
  readonly studioNotificationEmail: string | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_OUTBOX_DIR = new URL("../../.mail-outbox", import.meta.url).pathname;

/**
 * Raised when the environment is invalid. The message names the offending
 * variables and the rule they broke, but never includes their values.
 */
export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  // Treat empty values (e.g. `DATABASE_URL=`) as unset so defaults apply.
  const defined = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );

  const result = envSchema.safeParse(defined);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(environment)"}: ${issue.message}`)
      .join("\n");
    throw new ConfigError(`Invalid environment configuration:\n${problems}`);
  }

  const env = result.data;
  const mailTransport =
    env.MAIL_TRANSPORT ?? (env.NODE_ENV === "production" ? "disabled" : "outbox");
  const outboxDir = env.MAIL_OUTBOX_DIR ?? DEFAULT_OUTBOX_DIR;
  const mailerSettings = (): MailerSettings => {
    if (mailTransport === "outbox") return { transport: "outbox", outboxDir };
    if (mailTransport === "disabled") return { transport: "disabled" };
    // The schema requires both when this transport is chosen.
    return {
      transport: "resend",
      resend: { apiKey: env.RESEND_API_KEY ?? "", from: env.MAIL_FROM ?? "" },
    };
  };
  // Development default: the storefront's Vite dev server.
  const publicSiteUrl = env.PUBLIC_SITE_URL ?? "http://localhost:5173";
  return Object.freeze({
    env: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    database:
      env.DATABASE_URL === undefined
        ? null
        : Object.freeze({
            url: env.DATABASE_URL,
            poolMax: env.DATABASE_POOL_MAX,
            connectionTimeoutMs: env.DATABASE_CONNECTION_TIMEOUT_MS,
            idleTimeoutMs: env.DATABASE_IDLE_TIMEOUT_MS,
            queryTimeoutMs: env.DATABASE_QUERY_TIMEOUT_MS,
          }),
    databaseRequired: env.DATABASE_REQUIRED,
    shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    auth: Object.freeze({
      publicSiteUrl: new URL(publicSiteUrl).origin,
      allowedOrigins: Object.freeze(
        env.ALLOWED_ORIGINS === undefined
          ? [new URL(publicSiteUrl).origin]
          : env.ALLOWED_ORIGINS.split(",")
              .map((origin) => origin.trim())
              .filter((origin) => origin !== ""),
      ),
      trustProxy: env.TRUST_PROXY,
      cookieSecure: env.SESSION_COOKIE_SECURE ?? env.NODE_ENV === "production",
      idleTimeoutMs: env.SESSION_IDLE_TIMEOUT_HOURS * HOUR_MS,
      absoluteTimeoutMs: env.SESSION_ABSOLUTE_TIMEOUT_HOURS * HOUR_MS,
    }),
    mail: Object.freeze({
      transport: mailTransport,
      outboxDir,
      settings: mailerSettings(),
      studioNotificationEmail: env.STUDIO_NOTIFICATION_EMAIL ?? null,
    }),
  });
}
