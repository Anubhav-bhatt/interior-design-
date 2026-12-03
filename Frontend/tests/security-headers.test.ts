import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { ServerConfig } from "~/lib/config.server";
import {
  applySecurityHeaders,
  baseSecurityHeaders,
  contentSecurityPolicy,
  documentSecurityHeaders,
  newNonce,
  PRE_PAINT_HASH,
} from "~/lib/security/headers.server";
import { PRE_PAINT_SCRIPT } from "~/lib/security/pre-paint";

/*
 * Phase 10: every rendered page carries security headers, including a content
 * security policy written from what the pages actually load.
 */

const config = (overrides: Partial<ServerConfig> = {}): ServerConfig => ({
  production: true,
  catalogApiUrl: "http://127.0.0.1:3001",
  catalogApiTimeoutMs: 4_000,
  siteUrl: "https://studio.example.com",
  media: { provider: "local" },
  ...overrides,
});

const directives = (policy: string): Record<string, string[]> =>
  Object.fromEntries(
    policy.split("; ").map((part) => {
      const [name = "", ...values] = part.split(" ");
      return [name, values];
    }),
  );

describe("content security policy", () => {
  it("allows scripts only from the site, by this response's nonce, or by the pre-paint hash", () => {
    const policy = directives(contentSecurityPolicy("abc123==", config()));
    expect(policy["script-src"]).toEqual(["'self'", "'nonce-abc123=='", PRE_PAINT_HASH]);
    expect(policy["script-src"]?.join(" ")).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
    expect(policy["default-src"]).toEqual(["'self'"]);
    expect(policy["object-src"]).toEqual(["'none'"]);
    expect(policy["frame-ancestors"]).toEqual(["'none'"]);
    expect(policy["base-uri"]).toEqual(["'self'"]);
    expect(policy["form-action"]).toEqual(["'self'"]);
  });

  it("carries the hash of exactly the script the document renders", () => {
    const hash = createHash("sha256").update(PRE_PAINT_SCRIPT).digest("base64");
    expect(PRE_PAINT_HASH).toBe(`'sha256-${hash}'`);
    // root.tsx renders that constant, and it is the only inline script the site writes itself.
    const root = readFileSync(path.resolve(import.meta.dirname, "../app/root.tsx"), "utf8");
    expect(root).toContain("dangerouslySetInnerHTML={{ __html: PRE_PAINT_SCRIPT }}");
    expect(root.match(/dangerouslySetInnerHTML/g)).toHaveLength(1);
  });

  it("allows the image host only when it is configured", () => {
    expect(contentSecurityPolicy("n", config())).not.toContain("cloudinary");
    expect(
      contentSecurityPolicy("n", config({ media: { provider: "cloudinary", cloudName: "demo" } })),
    ).toContain("img-src 'self' data: https://res.cloudinary.com");
  });

  it("uses a different, unguessable nonce each time", () => {
    const nonces = new Set(Array.from({ length: 50 }, newNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(Buffer.from(nonce, "base64")).toHaveLength(16);
  });
});

describe("security headers", () => {
  it("forbid framing and sniffing, and limit referrers and browser features", () => {
    expect(documentSecurityHeaders("n", config())).toMatchObject({
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
    expect(documentSecurityHeaders("n", config())["Permissions-Policy"]).toContain("camera=()");
  });

  it("send HSTS only from a production site served over https", () => {
    const hsts = (overrides: Partial<ServerConfig>) =>
      baseSecurityHeaders(config(overrides))["Strict-Transport-Security"];
    expect(hsts({})).toBe("max-age=31536000");
    expect(hsts({ production: false })).toBeUndefined();
    expect(hsts({ siteUrl: "http://localhost:4173" })).toBeUndefined();
    expect(hsts({ siteUrl: null })).toBeUndefined();
  });

  it("send no policy from the development server, which injects its own inline scripts", () => {
    const headers = documentSecurityHeaders(null, config({ production: false, siteUrl: null }));
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["X-Frame-Options"]).toBe("DENY");
  });

  it("keep a stricter value a route has already set (the account pages' referrer policy)", () => {
    const headers = new Headers({ "Referrer-Policy": "same-origin" });
    applySecurityHeaders(headers, documentSecurityHeaders("n", config()));
    expect(headers.get("Referrer-Policy")).toBe("same-origin");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
  });
});
