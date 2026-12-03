import { catalogFor } from "~/lib/catalog/client.server";
import { getServerConfig } from "~/lib/config.server";
import { baseSecurityHeaders } from "~/lib/security/headers.server";
import { buildSitemap, sitemapXml } from "~/lib/sitemap.server";

import type { Route } from "./+types/sitemap";

/** GET /sitemap.xml: the public, indexable pages, on the site's canonical origin. */
export async function loader({ request }: Route.LoaderArgs) {
  const config = getServerConfig();
  const origin = config.siteUrl ?? new URL(request.url).origin;
  const { paths, complete } = await buildSitemap(catalogFor(request));
  return new Response(sitemapXml(origin, paths), {
    headers: {
      ...baseSecurityHeaders(config),
      "Content-Type": "application/xml; charset=utf-8",
      // A sitemap missing the shop (the API was down) must not be kept.
      "Cache-Control": complete ? "public, max-age=3600" : "no-store",
    },
  });
}
