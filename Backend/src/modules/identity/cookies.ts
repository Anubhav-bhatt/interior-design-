/*
 * The session cookie.
 *
 * - HttpOnly: page scripts can never read it.
 * - SameSite=Lax: sent on top-level navigations (a link from an email opens the
 *   account signed in), never on cross-site POSTs, images or frames.
 * - Path=/ and no Domain: it belongs to the storefront's exact origin only.
 * - In production it is Secure and named with the __Host- prefix, which browsers
 *   accept only from HTTPS, without Domain, with Path=/.
 * - It expires with the session's absolute limit; the server enforces the idle
 *   limit itself.
 */

export function sessionCookieName(secure: boolean): string {
  return secure ? "__Host-cc_session" : "cc_session";
}

/** The value of one cookie in a Cookie header, or null. Malformed pairs are ignored. */
export function readCookie(header: string | undefined, name: string): string | null {
  if (header === undefined || header.length > 8192) return null;
  for (const pair of header.split(";")) {
    const index = pair.indexOf("=");
    if (index === -1) continue;
    if (pair.slice(0, index).trim() === name) return pair.slice(index + 1).trim();
  }
  return null;
}

interface CookieOptions {
  secure: boolean;
}

export function sessionCookie(
  value: string,
  expiresAt: Date,
  { secure }: CookieOptions,
  now: Date = new Date(),
): string {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return [
    `${sessionCookieName(secure)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    `Expires=${expiresAt.toUTCString()}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function clearedSessionCookie({ secure }: CookieOptions): string {
  return [
    `${sessionCookieName(secure)}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
