import { getServerConfig } from "~/lib/config.server";
import { baseSecurityHeaders } from "~/lib/security/headers.server";
import { robotsTxt } from "~/lib/sitemap.server";

import type { Route } from "./+types/robots";

/** GET /robots.txt */
export function loader({ request }: Route.LoaderArgs) {
  const config = getServerConfig();
  return new Response(robotsTxt(config.siteUrl ?? new URL(request.url).origin), {
    headers: {
      ...baseSecurityHeaders(config),
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
