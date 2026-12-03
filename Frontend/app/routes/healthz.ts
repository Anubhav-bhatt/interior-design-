import { getServerConfig } from "~/lib/config.server";
import { baseSecurityHeaders } from "~/lib/security/headers.server";

/**
 * GET /healthz: this server is up and its configuration is valid. It does not
 * ask the API or the database, because the studio's pages work without them;
 * the API has its own checks (/api/v1/health/live and /ready).
 */
export function loader() {
  return new Response("ok\n", {
    headers: {
      ...baseSecurityHeaders(getServerConfig()),
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
