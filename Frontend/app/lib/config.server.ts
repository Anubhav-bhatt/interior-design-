import { z } from "zod";

/*
 * Server-only configuration. The `.server` suffix keeps this module, and every
 * value in it, out of the browser bundle.
 *
 * Read from the process environment (not from Vite's `import.meta.env`), so
 * nothing here can be inlined into client code.
 */

const origin = (name: string) =>
  z
    .url({ protocol: /^https?$/, error: `${name} must be an http(s) URL` })
    .transform((value) => new URL(value).origin);

/** Hosts that may use plain http for SITE_URL in production: previewing a production build locally. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /** Where the catalogue API is reached from this server. Never sent to browsers. */
    CATALOG_API_URL: origin("CATALOG_API_URL").default("http://127.0.0.1:3001"),
    CATALOG_API_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(4_000),
    /**
     * The site's public origin, used for canonical URLs, social previews, the
     * sitemap and the security headers. Required in production (https), so the
     * Host header a client sends can never decide them. In development it
     * defaults to the origin of each request.
     */
    SITE_URL: origin("SITE_URL").optional(),
    MEDIA_PROVIDER: z.enum(["local", "cloudinary"]).default("local"),
    MEDIA_CLOUDINARY_CLOUD_NAME: z
      .string()
      .regex(/^[a-z0-9_-]+$/i, "Must be a Cloudinary cloud name")
      .optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (env.SITE_URL === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["SITE_URL"],
          message:
            "Required in production: the site's public https origin, e.g. https://www.example.com",
        });
      } else {
        // A value that is not a URL at all is already reported by the rule above.
        const url = URL.parse(env.SITE_URL);
        if (url !== null && url.protocol !== "https:" && !LOCAL_HOSTS.has(url.hostname)) {
          ctx.addIssue({
            code: "custom",
            path: ["SITE_URL"],
            message: "Must use https in production (plain http is allowed only for localhost)",
          });
        }
      }
    }
    if (env.MEDIA_PROVIDER === "cloudinary" && env.MEDIA_CLOUDINARY_CLOUD_NAME === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["MEDIA_CLOUDINARY_CLOUD_NAME"],
        message: "Required when MEDIA_PROVIDER is cloudinary",
      });
    }
  });

export interface ServerConfig {
  /** True when NODE_ENV is production: SITE_URL is then guaranteed. */
  readonly production: boolean;
  readonly catalogApiUrl: string;
  readonly catalogApiTimeoutMs: number;
  readonly siteUrl: string | null;
  readonly media:
    | { readonly provider: "local" }
    | { readonly provider: "cloudinary"; readonly cloudName: string };
}

export function loadServerConfig(source: Record<string, string | undefined>): ServerConfig {
  const defined = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    // Names and rules only; values are never echoed.
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid frontend server configuration:\n${problems}`);
  }

  const env = result.data;
  return {
    production: env.NODE_ENV === "production",
    catalogApiUrl: env.CATALOG_API_URL,
    catalogApiTimeoutMs: env.CATALOG_API_TIMEOUT_MS,
    siteUrl: env.SITE_URL ?? null,
    media:
      env.MEDIA_PROVIDER === "cloudinary"
        ? { provider: "cloudinary", cloudName: env.MEDIA_CLOUDINARY_CLOUD_NAME ?? "" }
        : { provider: "local" },
  };
}

let cached: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  cached ??= loadServerConfig(process.env);
  return cached;
}
