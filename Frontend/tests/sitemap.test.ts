import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogClient } from "~/lib/catalog/client.server";
import { CatalogError } from "~/lib/catalog/client.server";
import { listProjects } from "~/lib/portfolio/portfolio.server";
import {
  buildSitemap,
  LEGAL_PATHS,
  robotsTxt,
  sitemapXml,
  STUDIO_PATHS,
} from "~/lib/sitemap.server";
import routes from "~/routes";
import { loader as healthLoader } from "~/routes/healthz";
import { loader as robotsLoader } from "~/routes/robots";
import { loader as sitemapLoader } from "~/routes/sitemap";

/*
 * Phase 10: sitemap.xml and robots.txt are generated from the site's real
 * routes and content, on its canonical origin.
 */

type Catalog = Pick<CatalogClient, "listProducts" | "listCollections">;
type Products = Awaited<ReturnType<Catalog["listProducts"]>>;
type Collections = Awaited<ReturnType<Catalog["listCollections"]>>;

const product = (slug: string, availability = "in_stock") =>
  ({ slug, availability }) as unknown as Products["data"][number];

function catalog(
  pages: ReturnType<typeof product>[][],
  collections: string[] = [],
): { client: Catalog; cursors: (string | null)[] } {
  const cursors: (string | null)[] = [];
  const client: Catalog = {
    listProducts(cursor) {
      cursors.push(cursor);
      const index = cursor === null ? 0 : Number(cursor);
      const last = index >= pages.length - 1;
      return Promise.resolve({
        data: pages[index] ?? [],
        page: { limit: 24, hasMore: !last, nextCursor: last ? null : String(index + 1) },
      } satisfies Products);
    },
    listCollections: () =>
      Promise.resolve({
        data: collections.map((slug) => ({ slug }) as unknown as Collections["data"][number]),
        page: { limit: 24, hasMore: false, nextCursor: null },
      }),
  };
  return { client, cursors };
}

const down: Catalog = {
  listProducts: () => Promise.reject(new CatalogError("unavailable")),
  listCollections: () => Promise.reject(new CatalogError("unavailable")),
};

const projectPaths = listProjects().map((project) => `/projects/${project.slug}`);

describe("the sitemap", () => {
  it("lists the studio's pages and published projects, and every one is a real route", async () => {
    const { paths } = await buildSitemap(catalog([[]]).client);
    expect(paths).toEqual([...STUDIO_PATHS, ...projectPaths]);
    expect(projectPaths.length).toBeGreaterThan(0);

    const declared = new Set<string>(["/"]);
    for (const entry of routes) if (entry.path !== undefined) declared.add(`/${entry.path}`);
    for (const path of [...STUDIO_PATHS, ...LEGAL_PATHS]) {
      expect(declared.has(path), `${path} is a route`).toBe(true);
    }
  });

  it("leaves out private, filtered and draft pages", async () => {
    const { paths } = await buildSitemap(catalog([[product("real-rug")]], ["real-edit"]).client);
    for (const path of paths) {
      expect(path).not.toMatch(/^\/(account|cart|search-suggestions|healthz)/);
      expect(path).not.toContain("?");
    }
    for (const path of LEGAL_PATHS) expect(paths).not.toContain(path);
  });

  it("adds the legal pages only once they are approved", async () => {
    const { paths } = await buildSitemap(catalog([[]]).client, { legalApproved: true });
    for (const path of LEGAL_PATHS) expect(paths).toContain(path);
  });

  it("lists real products that can be shown, from every page, and never test fixtures", async () => {
    const { client, cursors } = catalog(
      [
        [product("real-rug"), product("synthetic-plain-weave"), product("demo-marl-sofa")],
        [product("sold-out-rug", "out_of_stock"), product("withdrawn-rug", "unavailable")],
      ],
      ["real-edit", "synthetic-monsoon-edit", "demo-after-dark"],
    );
    const { paths, complete } = await buildSitemap(client);
    expect(complete).toBe(true);
    expect(cursors).toEqual([null, "1"]);
    expect(paths.slice(STUDIO_PATHS.length + projectPaths.length)).toEqual([
      "/shop",
      "/collections",
      "/collections/real-edit",
      "/products/real-rug",
      "/products/sold-out-rug",
    ]);
  });

  it("leaves the shop out while it holds nothing but test fixtures and demonstration pieces", async () => {
    const { paths } = await buildSitemap(
      catalog(
        [[product("synthetic-plain-weave"), product("demo-marl-sofa")]],
        ["synthetic-monsoon-edit", "demo-after-dark"],
      ).client,
    );
    expect(paths).toEqual([...STUDIO_PATHS, ...projectPaths]);
  });

  it("still lists the studio when the catalogue is down, and says it is incomplete", async () => {
    expect(await buildSitemap(down)).toEqual({
      paths: [...STUDIO_PATHS, ...projectPaths],
      complete: false,
    });
  });

  it("is well-formed XML with absolute, escaped URLs", () => {
    const xml = sitemapXml("https://studio.example.com", ["/", "/a&b"]);
    expect(xml).toContain("<loc>https://studio.example.com/</loc>");
    expect(xml).toContain("<loc>https://studio.example.com/a&amp;b</loc>");
    expect(xml).not.toContain("lastmod");
  });
});

describe("robots.txt", () => {
  it("blocks no public page, and none whose noindex a crawler must be able to read", () => {
    const text = robotsTxt("https://studio.example.com");
    const blocked = [...text.matchAll(/^Disallow: (.*)$/gm)].map((match) => match[1] ?? "");
    expect(blocked).toEqual(["/search-suggestions"]);
    for (const path of [
      ...STUDIO_PATHS,
      ...LEGAL_PATHS,
      ...projectPaths,
      "/shop",
      "/account",
      "/cart",
      "/images/studio/spiral-stair.w1024.avif",
      "/assets/app.css",
    ]) {
      expect(
        blocked.some((prefix) => path.startsWith(prefix)),
        path,
      ).toBe(false);
    }
    expect(text).toContain("Sitemap: https://studio.example.com/sitemap.xml");
  });
});

describe("their routes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The loaders read only the request.
  const args = (path: string) => ({ request: new Request(`http://localhost${path}`) }) as never;

  it("answer with the right types, and never keep an incomplete sitemap", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("the API is down"))),
    );
    const sitemap = await sitemapLoader(args("/sitemap.xml"));
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(sitemap.headers.get("cache-control")).toBe("no-store");
    expect(sitemap.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await sitemap.text()).toContain("<loc>http://localhost/projects</loc>");

    const robots = robotsLoader(args("/robots.txt"));
    expect(robots.headers.get("content-type")).toBe("text/plain; charset=utf-8");

    const health = healthLoader();
    expect(health.status).toBe(200);
    expect(health.headers.get("cache-control")).toBe("no-store");
    expect(await health.text()).toBe("ok\n");
  });
});
