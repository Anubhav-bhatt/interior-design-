import type { CatalogClient } from "./catalog/client.server";
import { isDemonstration } from "./catalog/demonstration";
import { legalDocumentsApproved } from "./legal/documents";
import { listProjects } from "./portfolio/portfolio.server";

/*
 * The public pages a search engine should know about (Phase 10), built from
 * the site's own routes and content, never from a hand-kept list of URLs:
 *
 * - the studio's pages and its published projects;
 * - privacy, terms and cookies, only once they are approved (until then they
 *   are drafts that ask not to be indexed);
 * - the shop, only when it has something real in it: published products that
 *   are not marked unavailable, and collections. Synthetic test products never
 *   appear, nor do demonstration pieces.
 *
 * Account, bag, search and filtered pages are never listed.
 */

/** Always present: each must be a route in routes.ts (a test checks this). */
export const STUDIO_PATHS = [
  "/",
  "/projects",
  "/expertise",
  "/studio",
  "/contact",
  "/image-credits",
] as const;

export const LEGAL_PATHS = ["/privacy", "/terms", "/cookies"] as const;

/** Test fixtures and demonstration pieces are named these ways; neither describes real merchandise. */
const isExample = (slug: string): boolean => slug.startsWith("synthetic-") || isDemonstration(slug);

/** At most this many pages of each listing are read, so one request stays bounded. */
const MAX_PAGES = 40;

export interface Sitemap {
  paths: string[];
  /** False when the catalogue could not be read: the shop's pages are then missing. */
  complete: boolean;
}

/** Every item of a paginated listing, up to MAX_PAGES pages. */
async function all<T>(
  read: (cursor: string | null) => Promise<{ data: T[]; page: { nextCursor: string | null } }>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result: { data: T[]; page: { nextCursor: string | null } } = await read(cursor);
    items.push(...result.data);
    cursor = result.page.nextCursor;
    if (cursor === null) break;
  }
  return items;
}

async function shopPaths(
  catalog: Pick<CatalogClient, "listProducts" | "listCollections">,
): Promise<string[]> {
  const [products, collections] = await Promise.all([
    all((cursor) => catalog.listProducts(cursor)),
    all((cursor) => catalog.listCollections(cursor)),
  ]);
  const productPaths = products
    .filter((product) => !isExample(product.slug) && product.availability !== "unavailable")
    .map((product) => `/products/${product.slug}`);
  const collectionPaths = collections
    .filter((collection) => !isExample(collection.slug))
    .map((collection) => `/collections/${collection.slug}`);
  // Without a real product the shop's landing pages would be empty pages.
  if (productPaths.length === 0) return [];
  return [
    "/shop",
    ...(collectionPaths.length === 0 ? [] : ["/collections"]),
    ...collectionPaths,
    ...productPaths,
  ];
}

/** The studio's pages never depend on the API: if the catalogue is down they are still listed. */
export async function buildSitemap(
  catalog: Pick<CatalogClient, "listProducts" | "listCollections">,
  { legalApproved = legalDocumentsApproved }: { legalApproved?: boolean } = {},
): Promise<Sitemap> {
  const paths = [
    ...STUDIO_PATHS,
    ...listProjects().map((project) => `/projects/${project.slug}`),
    ...(legalApproved ? LEGAL_PATHS : []),
  ];
  try {
    return { paths: [...paths, ...(await shopPaths(catalog))], complete: true };
  } catch {
    // The catalogue client has already logged why.
    return { paths, complete: false };
  }
}

const escapeXml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

/** No `lastmod`: the content has no reliable modification dates, and false ones mislead crawlers. */
export function sitemapXml(origin: string, paths: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((path) => `  <url><loc>${escapeXml(new URL(path, origin).href)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * Nothing public is blocked. The private pages (account, bag) and the draft
 * legal pages carry their own `noindex`, which a crawler can only obey if it
 * may read the page, so they are deliberately not disallowed here. Only the
 * JSON behind the search field is.
 */
export function robotsTxt(origin: string): string {
  return [
    "User-agent: *",
    "Disallow: /search-suggestions",
    "",
    `Sitemap: ${new URL("/sitemap.xml", origin).href}`,
    "",
  ].join("\n");
}
