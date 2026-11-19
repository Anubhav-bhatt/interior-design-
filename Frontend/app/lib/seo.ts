import type { MetaDescriptor } from "react-router";

import { site } from "./site";

/*
 * Document metadata shared by every public page: title, description, one
 * canonical URL, and Open Graph basics.
 */

interface RootMatch {
  id: string;
  loaderData?: unknown;
}

/** The site's public origin, as determined once by the root loader. */
export function originFrom(matches: readonly (RootMatch | undefined)[]): string {
  const root = matches.find((match) => match?.id === "root");
  const origin = (root?.loaderData as { origin?: unknown } | undefined)?.origin;
  return typeof origin === "string" ? origin : "";
}

export interface PageMeta {
  title: string;
  description: string;
  origin: string;
  /** Canonical path, without query string: selections and cursors are not separate pages. */
  path: string;
  /** Set for pages that should not be indexed, such as mid-list continuation pages. */
  noIndex?: boolean;
  type?: "website" | "product" | "article";
  /** A real photograph for link previews: absolute, or root-relative to the origin. */
  image?: string;
}

export function pageMeta({
  title,
  description,
  origin,
  path,
  noIndex = false,
  type = "website",
  image,
}: PageMeta): MetaDescriptor[] {
  const fullTitle = `${title} — ${site.name}`;
  const canonical = `${origin}${path}`;
  return [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonical },
    ...(noIndex ? [{ name: "robots", content: "noindex, follow" }] : []),
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: description },
    { property: "og:type", content: type },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: "en_IN" },
    { property: "og:site_name", content: site.name },
    ...(image === undefined
      ? []
      : [{ property: "og:image", content: image.startsWith("/") ? `${origin}${image}` : image }]),
  ];
}

export interface Crumb {
  name: string;
  path: string;
}

/** schema.org BreadcrumbList. Mirrors the visible breadcrumb exactly. */
export function breadcrumbStructuredData(origin: string, crumbs: readonly Crumb[]): MetaDescriptor {
  return {
    "script:ld+json": {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: `${origin}${crumb.path}`,
      })),
    },
  };
}

/** Paise as a decimal rupee amount, exactly: 4800050 → "48000.50". */
const rupees = (paise: number): string =>
  `${Math.trunc(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;

export interface ProductStructuredData {
  origin: string;
  slug: string;
  name: string;
  description: string;
  price: { fromPaise: number; toPaise: number };
  variantCount: number;
  availability: "in_stock" | "out_of_stock" | "unavailable";
  /** Absolute or root-relative URLs of real photographs only; never placeholders. */
  images: readonly string[];
}

/**
 * schema.org Product, limited to facts the catalogue API states: name,
 * description, price range in INR and stock state. No brand, rating, review,
 * shipping or origin is emitted, because none is verified.
 */
export function productStructuredData(product: ProductStructuredData): MetaDescriptor {
  const availability =
    product.availability === "in_stock"
      ? { availability: "https://schema.org/InStock" }
      : product.availability === "out_of_stock"
        ? { availability: "https://schema.org/OutOfStock" }
        : {};

  return {
    "script:ld+json": {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      ...(product.description === "" ? {} : { description: product.description }),
      url: `${product.origin}/products/${product.slug}`,
      ...(product.images.length === 0
        ? {}
        : {
            image: product.images.map((image) =>
              image.startsWith("/") ? `${product.origin}${image}` : image,
            ),
          }),
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "INR",
        lowPrice: rupees(product.price.fromPaise),
        highPrice: rupees(product.price.toPaise),
        offerCount: product.variantCount,
        ...availability,
      },
    },
  };
}
