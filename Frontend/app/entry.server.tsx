import { PassThrough } from "node:stream";

import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream, type RenderToPipeableStreamOptions } from "react-dom/server";
import { ServerRouter, type EntryContext, type HandleDataRequestFunction } from "react-router";

import { getServerConfig } from "~/lib/config.server";
import {
  applySecurityHeaders,
  baseSecurityHeaders,
  documentSecurityHeaders,
  newNonce,
} from "~/lib/security/headers.server";

/*
 * React Router's default server entry, with two additions (Phase 10): the
 * configuration is checked when the server starts, and every rendered page
 * carries security headers, including a content security policy whose nonce
 * is fresh for each response.
 */

// Read when the server build is loaded, so a production server that is missing
// SITE_URL, or has an insecure one, stops at once instead of on its first visitor.
const config = getServerConfig();

export const streamTimeout = 5_000;

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
): Promise<Response> | Response {
  // The development server injects inline scripts of its own, so no policy is sent there.
  const nonce = import.meta.env.DEV ? null : newNonce();
  applySecurityHeaders(responseHeaders, documentSecurityHeaders(nonce, config));

  // https://httpwg.org/specs/rfc9110.html#HEAD
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, { status: responseStatusCode, headers: responseHeaders });
  }

  return new Promise((resolve, reject) => {
    let shellRendered = false;
    let status = responseStatusCode;
    const userAgent = request.headers.get("user-agent");

    // Bots, and SPA mode, wait for the whole page instead of the shell.
    const readyOption: keyof RenderToPipeableStreamOptions =
      (userAgent !== null && isbot(userAgent)) || routerContext.isSpaMode
        ? "onAllReady"
        : "onShellReady";

    // Abort the rendering stream after `streamTimeout`, leaving time to flush rejected boundaries.
    const timeout = setTimeout(() => {
      abort();
    }, streamTimeout + 1_000);

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter
        context={routerContext}
        url={request.url}
        {...(nonce === null ? {} : { nonce })}
      />,
      {
        ...(nonce === null ? {} : { nonce }),
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough({
            final(callback) {
              clearTimeout(timeout);
              callback();
            },
          });
          const stream = createReadableStreamFromReadable(body);
          responseHeaders.set("Content-Type", "text/html");
          pipe(body);
          resolve(new Response(stream, { headers: responseHeaders, status }));
        },
        onShellError(error: unknown) {
          clearTimeout(timeout);
          reject(error instanceof Error ? error : new Error("The page could not be rendered."));
        },
        onError(error: unknown) {
          status = 500;
          // Errors before the shell is ready reject above and are logged by the framework.
          if (shellRendered) console.error(error);
        },
      },
    );
  });
}

/** Data requests made by client-side navigation. */
export const handleDataRequest: HandleDataRequestFunction = (response) => {
  applySecurityHeaders(response.headers, baseSecurityHeaders(config));
  return response;
};
