import { randomUUID } from "node:crypto";

import { data, redirect } from "react-router";

import { getServerConfig } from "../config.server";

/*
 * The storefront's side of customer accounts.
 *
 * Browsers never call the account API directly. Account pages are rendered
 * and their forms handled by this server, which calls the API on the
 * customer's behalf:
 * - only the session cookie and the guest bag cookie are forwarded, nothing
 *   else the browser sent;
 * - the browser's Origin is checked here first, then forwarded so the API
 *   checks it again;
 * - the API's Set-Cookie headers (new session, cleared session) are passed
 *   back to the browser unchanged, so the cookie belongs to this origin.
 *
 * Account responses are private: every one carries Cache-Control: no-store.
 */

/** Both names the API may use: __Host- prefixed (HTTPS) and plain (local HTTP). */
const SESSION_COOKIES = ["__Host-cc_session", "cc_session"];
/** The guest's bag (Phase 07). Sent along so signing in can bring the bag into the account. */
const CART_COOKIES = ["__Host-cc_cart", "cc_cart"];

export const PRIVATE_HEADERS = { "Cache-Control": "no-store", Vary: "Cookie" } as const;

export interface ApiProblem {
  code: string;
  message: string;
  details?: { path: string; message: string }[];
}

export interface AccountReply<T> {
  status: number;
  data: T | null;
  problem: ApiProblem | null;
  /** Set-Cookie headers to pass back to the browser. */
  setCookies: string[];
  retryAfterSeconds: number | null;
}

/** Raised when the API cannot be reached; account routes turn it into a calm 503. */
export class AccountUnavailableError extends Error {
  override readonly name = "AccountUnavailableError";
}

function pickCookies(request: Request, names: readonly string[]): string | null {
  const header = request.headers.get("cookie");
  if (header === null) return null;
  const kept = header
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => names.includes(pair.slice(0, pair.indexOf("="))));
  return kept.length === 0 ? null : kept.join("; ");
}

/** Only the session cookie from a browser request. */
export function sessionCookieHeader(request: Request): string | null {
  return pickCookies(request, SESSION_COOKIES);
}

/** What the API is sent: the session and the guest bag, and no other cookie. */
export function apiCookieHeader(request: Request): string | null {
  return pickCookies(request, [...SESSION_COOKIES, ...CART_COOKIES]);
}

/** True when the browser holds a session or a guest bag: the only cases in which a bag can exist. */
export function mayHaveBag(request: Request): boolean {
  return apiCookieHeader(request) !== null;
}

export function hasSessionCookie(request: Request): boolean {
  return sessionCookieHeader(request) !== null;
}

/** The origin this storefront is served from: SITE_URL when set (behind a proxy), else the request's. */
function ownOrigin(request: Request): string {
  return getServerConfig().siteUrl ?? new URL(request.url).origin;
}

/**
 * CSRF protection for form posts: the request must come from a page of this
 * site. Browsers send Origin on every POST; Fetch Metadata marks cross-site ones.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (
    origin === null ||
    origin !== ownOrigin(request) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    throw data({ reason: "forbidden" }, { status: 403, headers: PRIVATE_HEADERS });
  }
}

/**
 * Only a path on this site may be a destination after signing in: "/account",
 * "/shop?q=wool". Anything else ("//evil.example", "https://…", "/\\evil")
 * falls back to the account page.
 */
export function safeRedirect(
  target: FormDataEntryValue | string | null,
  fallback = "/account",
): string {
  if (
    typeof target !== "string" ||
    !target.startsWith("/") ||
    target.startsWith("//") ||
    target.startsWith("/\\")
  ) {
    return fallback;
  }
  try {
    const url = new URL(target, "http://storefront.invalid");
    if (url.origin !== "http://storefront.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export async function accountApi<T>(
  request: Request,
  path: string,
  { method = "GET", body }: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<AccountReply<T>> {
  const { catalogApiUrl, catalogApiTimeoutMs } = getServerConfig();
  const cookie = apiCookieHeader(request);
  const origin = request.headers.get("origin");
  const incomingId = request.headers.get("x-request-id");
  const headers: Record<string, string> = {
    accept: "application/json",
    "x-request-id":
      incomingId !== null && /^[A-Za-z0-9_-]{8,64}$/.test(incomingId) ? incomingId : randomUUID(),
  };
  if (cookie !== null) headers.cookie = cookie;
  // A DELETE names its target in the path and carries no body.
  const sendsBody = method === "POST" || method === "PATCH";
  if (sendsBody) headers["content-type"] = "application/json";
  // Already checked by assertSameOrigin; the API checks it again.
  if (method !== "GET" && origin !== null) headers.origin = origin;

  let response: Response;
  try {
    response = await fetch(`${catalogApiUrl}/api/v1${path}`, {
      method,
      headers,
      ...(sendsBody ? { body: JSON.stringify(body ?? {}) } : {}),
      signal: AbortSignal.timeout(catalogApiTimeoutMs),
      redirect: "error",
    });
  } catch {
    console.error(
      JSON.stringify({
        level: "error",
        service: "carpet-commerce-web",
        msg: "Account API unreachable",
        path,
      }),
    );
    throw new AccountUnavailableError();
  }
  if (response.status >= 500) throw new AccountUnavailableError();

  const parsed = (await response.json().catch(() => null)) as {
    data?: T;
    error?: ApiProblem;
  } | null;
  const retryAfter = Number(response.headers.get("retry-after"));
  return {
    status: response.status,
    data: parsed?.data ?? null,
    problem: parsed?.error ?? null,
    setCookies: response.headers.getSetCookie(),
    retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
  };
}

/**
 * A route's `headers` export for account pages: private, with any cookie set
 * by its loader or action passed on to the browser.
 */
export function privateRouteHeaders({
  actionHeaders,
  loaderHeaders,
}: {
  actionHeaders: Headers;
  loaderHeaders: Headers;
}): Headers {
  const headers = new Headers(PRIVATE_HEADERS);
  // Not "no-referrer": that makes browsers send Origin: null on form posts, which the
  // same-origin checks rightly refuse. Fragments (where emailed tokens live) are never sent.
  headers.set("Referrer-Policy", "same-origin");
  for (const source of [actionHeaders, loaderHeaders]) {
    for (const cookie of source.getSetCookie()) headers.append("Set-Cookie", cookie);
  }
  return headers;
}

/**
 * A route's `headers` export for the public pages. Every page shows its
 * visitor's bag count, so none may be stored by a shared cache; and when the
 * page is the answer to a form (Add to bag), it is not stored at all. Cookies
 * set by loaders and actions are passed on by the framework.
 */
export function pageHeaders({ actionHeaders }: { actionHeaders: Headers }): Headers {
  return new Headers({
    "Cache-Control": actionHeaders.get("Cache-Control") ?? "private, no-cache",
    Vary: "Cookie",
  });
}

/** Response headers for an account page or form result: private, plus any cookie changes. */
export function accountHeaders(setCookies: readonly string[] = []): Headers {
  const headers = new Headers(PRIVATE_HEADERS);
  for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
  return headers;
}

/**
 * The page a request is for, as a path on this site. When a customer moves
 * between pages without a full reload, the framework asks for
 * "/account.data?_routes=…" rather than "/account"; this is the page itself.
 */
export function pagePath(request: Request): string {
  const url = new URL(request.url);
  const pathname =
    url.pathname === "/_root.data" ? "/" : url.pathname.replace(/\.data$/, "") || "/";
  url.searchParams.delete("_routes");
  const search = url.searchParams.toString();
  return search === "" ? pathname : `${pathname}?${search}`;
}

/** Sends a signed-out visitor to sign in, then back here; an ended session is said so. */
export function toSignIn(request: Request, setCookies: readonly string[] = []): Response {
  const params = new URLSearchParams({ redirectTo: pagePath(request) });
  if (hasSessionCookie(request)) params.set("expired", "1");
  return redirect(`/account/sign-in?${params.toString()}`, { headers: accountHeaders(setCookies) });
}

/** The customer as the API describes them. */
export interface AccountCustomer {
  email: string;
  name: string | null;
  emailVerified: boolean;
  memberSince: string;
}

/** A form's outcome, for the page to show next to the right fields. */
export interface FormResult {
  ok: boolean;
  message: string | null;
  fieldErrors: Record<string, string>;
  /** Values to put back into the form after a failure (never passwords). */
  values?: Record<string, string>;
}

export function formFailure(reply: AccountReply<unknown>, fallback: string): FormResult {
  if (reply.status === 429) {
    const minutes = Math.max(1, Math.ceil((reply.retryAfterSeconds ?? 900) / 60));
    return {
      ok: false,
      message: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      fieldErrors: {},
    };
  }
  if (reply.status === 403) {
    return {
      ok: false,
      message: "This form has expired. Reload the page and try again.",
      fieldErrors: {},
    };
  }
  const fieldErrors: Record<string, string> = {};
  for (const detail of reply.problem?.details ?? []) fieldErrors[detail.path] ??= detail.message;
  return {
    ok: false,
    message: Object.keys(fieldErrors).length > 0 ? null : (reply.problem?.message ?? fallback),
    fieldErrors,
  };
}

export const UNAVAILABLE_RESULT: FormResult = {
  ok: false,
  message: "We could not reach your account just now. Please try again in a moment.",
  fieldErrors: {},
};

/** A text field from a submitted form, bounded; files and missing fields read as "". */
export function formText(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}
