import { createHash, randomBytes } from "node:crypto";

import type { ServerConfig } from "../config.server";
import { PRE_PAINT_SCRIPT } from "./pre-paint";

/*
 * Security headers for every page this server renders (Phase 10).
 *
 * The content security policy is written from what the pages actually load:
 * - scripts: the site's own bundles ('self'); React Router's and React's inline
 *   hydration and streaming scripts, by a fresh nonce per response; and the one
 *   pre-paint script, by its hash;
 * - styles: the site's stylesheet, plus inline `style` attributes (animation
 *   delays and view-transition names are set that way), hence 'unsafe-inline'
 *   for styles only;
 * - images: the site itself, and Cloudinary when it is the media provider;
 * - fonts, fetches and form posts: the site itself;
 * - nothing may frame the site, and no plugins may load.
 *
 * The policy applies to production builds. The development server (Vite)
 * injects its own inline scripts for hot reloading, so it is not sent there;
 * every other header is.
 */

const sha256 = (text: string): string => createHash("sha256").update(text).digest("base64");

/** The CSP source that allows exactly the pre-paint script. */
export const PRE_PAINT_HASH = `'sha256-${sha256(PRE_PAINT_SCRIPT)}'`;

/** A fresh, unguessable nonce for one response. */
export function newNonce(): string {
  return randomBytes(16).toString("base64");
}

export function contentSecurityPolicy(
  nonce: string,
  config: Pick<ServerConfig, "media" | "siteUrl">,
): string {
  const images = ["'self'", "data:"];
  if (config.media.provider === "cloudinary") images.push("https://res.cloudinary.com");
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, PRE_PAINT_HASH],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", ...images],
    ["font-src", "'self'"],
    ["connect-src", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
    ["base-uri", "'self'"],
    ["object-src", "'none'"],
    ["manifest-src", "'self'"],
  ];
  if (config.siteUrl?.startsWith("https://") === true)
    directives.push(["upgrade-insecure-requests"]);
  return directives.map((parts) => parts.join(" ")).join("; ");
}

/** Headers for responses other than pages (data requests, resource routes). */
export function baseSecurityHeaders(
  config: Pick<ServerConfig, "production" | "siteUrl">,
): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // Only once the site is served over https in production: browsers then refuse plain http
    // for a year. Subdomains are not included: they may be other services the studio runs.
    ...(config.production && config.siteUrl?.startsWith("https://") === true
      ? { "Strict-Transport-Security": "max-age=31536000" }
      : {}),
  };
}

/**
 * Adds the headers a response does not have yet. A route that chose its own
 * value keeps it: the account pages send a stricter Referrer-Policy.
 */
export function applySecurityHeaders(headers: Headers, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    if (!headers.has(name)) headers.set(name, value);
  }
}

/** Headers for a rendered page. `nonce` is null in development (no policy is sent). */
export function documentSecurityHeaders(
  nonce: string | null,
  config: Pick<ServerConfig, "production" | "siteUrl" | "media">,
): Record<string, string> {
  return {
    ...baseSecurityHeaders(config),
    ...(nonce === null ? {} : { "Content-Security-Policy": contentSecurityPolicy(nonce, config) }),
    // The legacy form of frame-ancestors, for browsers that predate it.
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy":
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  };
}
