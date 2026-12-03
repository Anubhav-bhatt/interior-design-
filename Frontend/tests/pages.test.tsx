import { readFileSync } from "node:fs";
import path from "node:path";

import type { ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { emptyState } from "~/lib/catalog/discovery";
import { toCardModel } from "~/lib/catalog/loaders.server";
import {
  collectionDetailResponseSchema,
  collectionListResponseSchema,
  productDetailResponseSchema,
  productListResponseSchema,
} from "~/lib/catalog/schemas.server";
import type { ResolvedImage } from "~/lib/catalog/types";
import Collection from "~/routes/collection";
import Collections from "~/routes/collections";
import Product, { meta as productMeta, type loader as productLoader } from "~/routes/product";
import Shop from "~/routes/shop";

const fixture = (file: string): unknown =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, "fixtures/api", file), "utf8"));

/** Server-renders one route component with the given loader data, as a document request would. */
function render(Component: ComponentType, url: string, loaderData: unknown): string {
  const Stub = createRoutesStub([{ id: "page", path: url.split("?")[0], Component }]);
  return renderToString(
    <Stub initialEntries={[url]} hydrationData={{ loaderData: { page: loaderData } }} />,
  );
}

const text = (html: string): string =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

const products = productListResponseSchema.parse(fixture("products.json")).data.map(toCardModel);
const shopPage = (overrides: object = {}) => ({
  products,
  cursor: null,
  nextCursor: null,
  fromStart: true,
  // Phase 05: the shop's loader also returns the search state, totals and filter counts.
  discovery: { state: emptyState(), issues: [], total: products.length, facets: null },
  ...overrides,
});

const photograph: ResolvedImage = {
  src: "/images/products/x/front.w800.jpg",
  sources: [
    {
      type: "image/avif",
      srcSet: "/images/products/x/front.w480.avif 480w, /images/products/x/front.w1600.avif 1600w",
    },
    { type: "image/webp", srcSet: "/images/products/x/front.w480.webp 480w" },
  ],
  zoomSrc: "/images/products/x/front.w2400.webp",
  width: 2400,
  height: 3000,
  demonstration: false,
  credit: null,
};

describe("/shop", () => {
  const html = render(Shop, "/shop", shopPage());

  it("server-renders every product with its name, price and link", () => {
    expect(html.match(/<article/g)).toHaveLength(5);
    expect(html).toContain('href="/products/synthetic-plain-weave"');
    expect(text(html)).toContain("Synthetic Plain Weave (test fixture)");
    expect(text(html)).toContain("From ₹48,000");
    expect(text(html)).toContain("₹4,25,000");
  });

  it("states availability only when a product cannot be bought now", () => {
    expect(text(html)).toContain("₹36,000 · Not currently available");
    expect(text(html)).toContain("From ₹64,000 · Sold out");
    expect(text(html)).not.toContain("In stock");
  });

  it("has one h1 and names each card with an h2 link", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/<h2[\s>]/g)).toHaveLength(5);
  });

  it("shows a labelled placeholder, not a broken image, for products without a photograph", () => {
    expect(html).not.toContain("<img");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Image to follow: Synthetic Sold Out (test fixture)"');
  });

  it("offers no purchase, wishlist or cart control", () => {
    // Phase 05 adds Filter and Sort controls; none of them buys anything.
    expect(html).not.toMatch(/<button[^>]*>[^<]*(add|buy|bag|cart|wishlist)/i);
    expect(text(html)).not.toMatch(/add to (bag|cart)|wishlist|buy now/i);
  });

  it("links to the next page only when there is one", () => {
    expect(html).not.toContain("Load more");
    const more = render(Shop, "/shop", shopPage({ nextCursor: "eyJrIjoicCJ9" }));

    expect(more).toContain('href="/shop?cursor=eyJrIjoicCJ9"');
    expect(text(more)).toContain("Load more");
  });

  it("says so when a later page was opened directly", () => {
    const later = render(Shop, "/shop?cursor=abc", shopPage({ cursor: "abc", fromStart: false }));

    expect(text(later)).toContain("You are part-way through this list.");
    expect(later).toContain('href="/shop"');
  });

  it("explains an empty catalogue instead of showing an empty grid", () => {
    const empty = render(Shop, "/shop", shopPage({ products: [] }));

    expect(text(empty)).toContain("The collection is being prepared.");
    expect(empty).not.toContain("<article");
    expect(empty).not.toContain("Load more");
  });

  it("gives high priority to the first card that has a photograph, not to a placeholder", () => {
    const [first, second, ...rest] = products;
    if (first === undefined || second === undefined) throw new Error("no fixture products");
    const html = render(
      Shop,
      "/shop",
      shopPage({
        products: [{ ...first, image: null }, { ...second, image: photograph }, ...rest],
      }),
    );
    const images = html.match(/<img[^>]*>/g) ?? [];

    expect(images).toHaveLength(1);
    expect(images[0]).toMatch(/fetchpriority="high"/i);
    expect(html.match(/<link rel="preload"[^>]*as="image"/g)).toHaveLength(1);
  });

  it("renders a real photograph with responsive sources, reserved dimensions and correct loading", () => {
    const [first, ...rest] = products;
    if (first === undefined) throw new Error("no fixture products");
    const withPhotos = render(
      Shop,
      "/shop",
      shopPage({
        products: [
          { ...first, image: photograph },
          ...rest.map((p) => ({ ...p, image: photograph })),
        ],
      }),
    );
    const images = withPhotos.match(/<img[^>]*>/g) ?? [];

    expect(images).toHaveLength(5);
    expect(withPhotos).toContain('type="image/avif"');
    expect(images[0]).toContain('width="2400"');
    expect(images[0]).toContain('height="3000"');
    expect(images[0]).toContain('loading="eager"');
    expect(images[0]).toMatch(/fetchpriority="high"/i);
    // The rest of the first row loads at once, without competing with the first image.
    expect(images[1]).toContain('loading="eager"');
    expect(images[1]).not.toMatch(/fetchpriority/i);
    expect(images.filter((img) => /fetchpriority="high"/i.test(img))).toHaveLength(1);
    // That image is also hinted from the document head, in its best format.
    expect(withPhotos.match(/<link rel="preload"[^>]*as="image"[^>]*>/g)).toEqual([
      expect.stringContaining('type="image/avif"'),
    ]);
    // Beyond a phone's first row, cards load lazily.
    expect(images[2]).toContain('loading="lazy"');
    expect(images[4]).toContain('loading="lazy"');
    expect(withPhotos).not.toContain("front.w2400.webp");
  });
});

describe("/collections and /collections/:slug", () => {
  const list = collectionListResponseSchema.parse(fixture("collections.json"));
  const detail = collectionDetailResponseSchema.parse(fixture("collection-monsoon.json"));
  const collectionPage = (overrides: object = {}) => ({
    collection: {
      slug: detail.data.slug,
      name: detail.data.name,
      description: detail.data.description,
    },
    products: detail.data.products.map(toCardModel),
    cursor: null,
    nextCursor: null,
    fromStart: true,
    ...overrides,
  });

  it("lists each published collection as a link", () => {
    const html = render(Collections, "/collections", {
      collections: list.data.map((item) => ({ ...item, image: null, imageAlt: "" })),
      cursor: null,
      nextCursor: null,
    });

    expect(html.match(/<article/g)).toHaveLength(2);
    expect(html).toContain('href="/collections/synthetic-monsoon-edit"');
    expect(html).toContain('href="/collections/synthetic-studio-neutrals"');
  });

  it("explains when no collection is published", () => {
    const html = render(Collections, "/collections", {
      collections: [],
      cursor: null,
      nextCursor: null,
    });

    expect(text(html)).toContain("No collections have been published yet.");
  });

  it("renders a collection with its products and a breadcrumb", () => {
    const html = render(Collection, "/collections/synthetic-monsoon-edit", collectionPage());

    expect(html).toContain("<h1");
    expect(text(html)).toContain("Synthetic Monsoon Edit (test fixture)");
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('aria-current="page"');
  });

  it("explains an empty collection", () => {
    const html = render(
      Collection,
      "/collections/synthetic-monsoon-edit",
      collectionPage({ products: [] }),
    );

    expect(text(html)).toContain("There are no pieces in this collection yet.");
  });

  it("paginates within the collection's own path", () => {
    const html = render(
      Collection,
      "/collections/synthetic-monsoon-edit",
      collectionPage({ nextCursor: "eyJrIjoiY3AifQ" }),
    );

    expect(html).toContain('href="/collections/synthetic-monsoon-edit?cursor=eyJrIjoiY3AifQ"');
  });
});

type ProductData = Awaited<ReturnType<typeof productLoader>>;

describe("/products/:slug", () => {
  const load = (file: string, withPhotos = false) => {
    const { media, ...product } = productDetailResponseSchema.parse(fixture(file)).data;
    return {
      product,
      images: media
        .filter((item) => item.type === "image")
        .map((item) => ({
          id: item.id,
          variantId: item.variantId,
          alt: item.alt,
          image: withPhotos ? photograph : null,
        })),
      related: null as ProductData["related"],
    };
  };
  const study = load("product-colour-study.json");
  const weave = load("product-plain-weave.json");
  const price = (html: string) => /data-testid="price">([^<]+)</.exec(html)?.[1];
  /** The availability line as assistive technology reads it: tags removed, nothing added. */
  const availability = (html: string) =>
    (/data-testid="availability">(.*?)<\/p>/.exec(html)?.[1] ?? "")
      .replace(/<!-- -->/g, "")
      .replace(/<[^>]+>/g, "")
      .trim();

  it("shows the default variant's price, availability and specifications", () => {
    const html = render(Product, "/products/synthetic-colour-study", study);

    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(price(html)).toBe("₹96,000");
    expect(availability(html)).toBe("In stock · Moss, 160 × 230 cm");
    expect(text(html)).toContain("80% Wool, 20% Silk");
    expect(text(html)).toContain("Hand-tufted");
    expect(text(html)).toContain("12 mm");
    expect(text(html)).toContain("160 × 230 cm (5′3″ × 7′7″)");
    expect(text(html)).toContain("SYN-STUDY-MOSS-160X230");
  });

  it("offers each colour as a link carrying its SKU, with the selection marked", () => {
    const html = render(
      Product,
      "/products/synthetic-colour-study?variant=SYN-STUDY-CLAY-160X230",
      study,
    );

    expect(html).toContain(
      'href="/products/synthetic-colour-study?variant=SYN-STUDY-MOSS-160X230"',
    );
    expect(html).toContain(
      'href="/products/synthetic-colour-study?variant=SYN-STUDY-SLATE-160X230"',
    );
    expect(html).toMatch(/aria-current="true"[^>]*href="[^"]*CLAY/);
    expect(text(html)).toContain("SYN-STUDY-CLAY-160X230");
    expect(text(html)).not.toContain("Indigo");
  });

  it("changes price, size and availability with the selected size", () => {
    const small = render(
      Product,
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-120X180",
      weave,
    );
    const medium = render(
      Product,
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-160X230",
      weave,
    );
    const large = render(
      Product,
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-200X300",
      weave,
    );

    expect([price(small), price(medium), price(large)]).toEqual([
      "₹48,000",
      "₹78,000",
      "₹1,25,000",
    ]);
    expect(availability(small)).toBe("In stock · Chalk, 120 × 180 cm");
    expect(availability(medium)).toBe("Sold out · Chalk, 160 × 230 cm");
    expect(text(medium)).toContain("160 × 230 cm · Sold out");
  });

  it("falls back to the default variant, and says so, for a SKU that is not offered", () => {
    const html = render(
      Product,
      "/products/synthetic-colour-study?variant=SYN-STUDY-INDIGO-160X230",
      study,
    );

    expect(price(html)).toBe("₹96,000");
    expect(text(html)).toContain(
      "The option in this link is no longer offered. Showing Moss, 160 × 230 cm instead.",
    );
    expect(html).toContain('role="status"');
  });

  it("shows the selected variant's own photograph first, and never another variant's", () => {
    const withPhotos = load("product-colour-study.json", true);
    const alts = (html: string) =>
      [...html.matchAll(/<img[^>]*alt="(Synthetic placeholder[^"]*)"/g)].map((match) => match[1]);

    const moss = alts(render(Product, "/products/synthetic-colour-study", withPhotos));
    const clay = alts(
      render(
        Product,
        "/products/synthetic-colour-study?variant=SYN-STUDY-CLAY-160X230",
        withPhotos,
      ),
    );

    expect(moss[0]).toBe("Synthetic placeholder: colour study in Moss");
    expect(moss).toHaveLength(3);
    expect(clay).toEqual([
      "Synthetic placeholder: colour study, front view",
      "Synthetic placeholder: colour study, pile detail",
    ]);
  });

  it("keeps thumbnails from competing with the main image", () => {
    const html = render(
      Product,
      "/products/synthetic-colour-study",
      load("product-colour-study.json", true),
    );
    const thumbnails = [...html.matchAll(/<a[^>]*aria-label="Show image[^>]*>.*?<\/a>/g)].map(
      (m) => m[0],
    );

    expect(thumbnails).toHaveLength(3);
    for (const thumbnail of thumbnails) expect(thumbnail).toMatch(/fetchpriority="low"/i);
    const images = html.match(/<img[^>]*>/g) ?? [];
    expect(images.filter((img) => /fetchpriority="high"/i.test(img))).toHaveLength(1);
    expect(html.match(/<link rel="preload"[^>]*as="image"/g)).toHaveLength(1);
  });

  it("loads only the first gallery image eagerly and never the zoom file up front", () => {
    const html = render(
      Product,
      "/products/synthetic-colour-study",
      load("product-colour-study.json", true),
    );
    const eager = (html.match(/loading="eager"/g) ?? []).length;

    expect(eager).toBe(1);
    expect(html).not.toContain("front.w2400.webp");
    expect(html).toContain("<dialog");
  });

  it("gives every gallery control an accessible name", () => {
    const html = render(
      Product,
      "/products/synthetic-colour-study",
      load("product-colour-study.json", true),
    );

    expect(html).toContain('aria-roledescription="carousel"');
    expect(html).toContain('aria-label="Enlarge image 1 of 3"');
    expect(html).toContain('aria-label="Show image 2 of 3"');
    expect(html).toContain('href="#image-2"');
  });

  it("labels demonstration images and credits the current one, linking to the credits page", () => {
    const demo: ResolvedImage = {
      ...photograph,
      demonstration: true,
      credit: {
        creator: "Parsa 2au",
        license: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        anchor: "image-demo-x",
      },
    };
    const data = load("product-one-of-a-kind.json");
    const html = render(Product, "/products/synthetic-one-of-a-kind", {
      ...data,
      images: data.images.map((item) => ({ ...item, image: demo })),
    });

    expect(html.match(/Demonstration image<\/span>/g)).toHaveLength(2);
    expect(text(html)).toContain(
      "Demonstration image, not this product. Photograph: Parsa 2au, CC BY-SA 4.0 . Image credits",
    );
    expect(html).toContain('href="/image-credits#image-demo-x"');
    expect(html).toContain('rel="license noopener"');
  });

  it("leaves out image records whose files do not exist when real photographs are present", () => {
    const data = load("product-colour-study.json");
    const [first, ...rest] = data.images;
    if (first === undefined) throw new Error("no fixture images");
    const html = render(Product, "/products/synthetic-colour-study", {
      ...data,
      images: [
        { ...first, variantId: null, image: photograph },
        ...rest.map((item) => ({ ...item, image: null })),
      ],
    });

    expect(html).not.toContain("Image to follow");
    expect(html.match(/<img[^>]*class="block aspect-product/g)).toHaveLength(1);
    expect(html).not.toContain('aria-label="Show image');
  });

  it("shows one labelled placeholder when a product has no images at all", () => {
    const html = render(Product, "/products/synthetic-sold-out", load("product-sold-out.json"));

    expect(html).toContain('aria-label="Image to follow: Synthetic Sold Out (test fixture)"');
    expect(html).not.toContain('aria-label="Show image');
  });

  it("presents a one-of-a-kind piece without selectors", () => {
    const html = render(
      Product,
      "/products/synthetic-one-of-a-kind",
      load("product-one-of-a-kind.json"),
    );

    expect(text(html)).toContain("One of a kind");
    expect(price(html)).toBe("₹4,25,000");
    expect(html).not.toContain("?variant=");
    expect(text(html)).toContain("247 × 339 cm (8′1″ × 11′1″)");
  });

  it("includes a size guide listing every size in both unit systems", () => {
    const html = render(Product, "/products/synthetic-plain-weave", weave);

    expect(html).toContain("<details");
    expect(text(html)).toContain("120 × 180 cm 3′11″ × 5′11″ Rectangle");
    expect(text(html)).toContain("200 × 300 cm 6′7″ × 9′10″ Rectangle");
  });

  it("says when only a few are left, never how many, and says nothing otherwise", () => {
    const few = structuredClone(weave);
    for (const variant of few.product.variants) variant.lowStock = true;
    expect(availability(render(Product, "/products/synthetic-plain-weave", few))).toContain(
      "only a few left",
    );
    expect(availability(render(Product, "/products/synthetic-plain-weave", weave))).not.toContain(
      "few left",
    );
  });

  it("shows up to four pieces from the same collection, when it could be read", () => {
    const [card] = products;
    if (card === undefined) throw new Error("no fixture products");
    const html = render(Product, "/products/synthetic-plain-weave", {
      ...weave,
      related: { slug: "synthetic-monsoon-edit", name: "Monsoon Edit", products: [card] },
    });
    expect(text(html)).toContain("From Monsoon Edit");
    expect(html).toContain(`href="${card.href}"`);
    expect(render(Product, "/products/synthetic-plain-weave", weave)).not.toContain(
      "related-heading",
    );
  });

  it("marks a demonstration piece once, in words, and offers it to nobody", () => {
    const demo = { ...weave, product: { ...weave.product, slug: "demo-tide-rug" } };
    const html = render(Product, "/products/demo-tide-rug", demo);
    expect(html.match(/data-testid="demonstration-notice"/g)).toHaveLength(1);
    expect(text(html)).toContain("nothing here is stocked or for sale");
    const meta = productMeta({
      matches: [{ id: "root", loaderData: { origin: "https://studio.test" } }],
      loaderData: demo,
    } as unknown as Parameters<typeof productMeta>[0]);
    expect(meta).toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(JSON.stringify(meta)).not.toContain('"@type":"Product"');
    expect(render(Product, "/products/synthetic-plain-weave", weave)).not.toContain(
      "demonstration-notice",
    );
  });

  it("links to the collections the product belongs to", () => {
    const html = render(Product, "/products/synthetic-colour-study", study);

    expect(html).toContain('href="/collections/synthetic-monsoon-edit"');
    expect(html).toContain('href="/collections/synthetic-studio-neutrals"');
  });

  // Phase 07 replaces the earlier "has no working or fake purchase control" check:
  // the product page now has a real Add to bag, and still nothing that buys or pays.
  it("adds the selected variant to the bag with a plain form that sends only its SKU", () => {
    const html = render(
      Product,
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-200X300",
      weave,
    );
    const form = /<form[^>]*>.*?<\/form>/.exec(html)?.[0] ?? "";

    expect(html.match(/<form/g)).toHaveLength(1);
    expect(form).toMatch(/method="post"/);
    // Posting back to the same address keeps the chosen size selected without JavaScript.
    expect(form).toContain(
      'action="/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-200X300"',
    );
    expect(form).toContain('name="sku" value="SYN-PLAIN-CHALK-200X300"');
    expect(form).toMatch(/<button[^>]*type="submit"[^>]*data-testid="add-to-bag"[^>]*>Add to bag</);
    expect(form).not.toMatch(/disabled=""/);
    expect(form).not.toMatch(/name="(price|pricePaise|amount|quantity|cartId)"/i);
    expect(html).not.toMatch(/<(button|a)[^>]*>[^<]*(checkout|buy now|pay)/i);
  });

  it("cannot add a size that is sold out or withdrawn, and says why on the button", () => {
    const soldOut = render(
      Product,
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-160X230",
      weave,
    );
    expect(soldOut).toMatch(/<button[^>]*disabled=""[^>]*data-testid="add-to-bag"[^>]*>Sold out</);

    const withdrawn = render(
      Product,
      "/products/synthetic-sold-out",
      load("product-sold-out.json"),
    );
    expect(withdrawn).toMatch(
      /<button[^>]*disabled=""[^>]*data-testid="add-to-bag"[^>]*>(Sold out|Currently unavailable)</,
    );
  });

  it("confirms an add in words, with a way to see the bag, only beside the variant it was for", () => {
    const withResult = (url: string, actionData: unknown): string => {
      const Stub = createRoutesStub([{ id: "page", path: url.split("?")[0], Component: Product }]);
      return renderToString(
        <Stub
          initialEntries={[url]}
          hydrationData={{ loaderData: { page: weave }, actionData: { page: actionData } }}
        />,
      );
    };
    const added = { ok: true, sku: "SYN-PLAIN-CHALK-120X180", message: "Added to your bag." };

    const html = withResult("/products/synthetic-plain-weave", added);
    const status = /<p role="status"[^>]*>(.*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(text(status)).toContain("Added to your bag.");
    expect(status).toMatch(/<a[^>]*href="\/cart"[^>]*>View bag</);
    expect(html).not.toMatch(/role="alert"/);

    // The same result while another size is selected says nothing.
    const other = withResult(
      "/products/synthetic-plain-weave?variant=SYN-PLAIN-CHALK-200X300",
      added,
    );
    expect(text(other)).not.toContain("Added to your bag.");

    const failed = withResult("/products/synthetic-plain-weave", {
      ok: false,
      sku: "SYN-PLAIN-CHALK-120X180",
      message: "This size is sold out.",
    });
    expect(failed).toMatch(/<p role="alert"[^>]*>This size is sold out\.<\/p>/);
    expect(text(failed)).not.toContain("Added to your bag.");
  });

  it("states a single colour beside the materials instead of offering a choice of one", () => {
    const html = render(Product, "/products/synthetic-plain-weave", weave);

    expect(html).not.toContain('data-testid="colour-options"');
    expect(html).not.toContain('id="colour-label"');
    expect(text(html)).toMatch(/Chalk · [^<]*Flat weave|Chalk · /);
    // Several colours are still offered as choices.
    const several = render(Product, "/products/synthetic-colour-study", study);
    expect(several).toContain('data-testid="colour-options"');
  });
});

describe("/image-credits", () => {
  it("credits every manifest image with creator, source and licence links", async () => {
    const { default: ImageCredits, loader } = await import("~/routes/image-credits");
    const html = render(ImageCredits, "/image-credits", loader());

    // Phase 08 added the studio's reference photographs: every manifest entry is listed, once.
    const { manifestEntries } = await import("~/lib/media/manifest.server");
    expect(manifestEntries().length).toBeGreaterThanOrEqual(30);
    expect(html.match(/<li[^>]*id="image-/g)).toHaveLength(manifestEntries().length);
    expect(html).toContain('id="image-editorial-woven-textile-detail"');
    expect(html).toContain('id="image-studio-dark-window-dining"');
    expect(text(html)).toContain("it is not work by the studio.");
    expect(html).toContain(
      'href="https://commons.wikimedia.org/wiki/File:Turkish_knot_in_carpet_weaving_by_Iranian_carpet_weavers.jpg"',
    );
    expect(html).toContain('href="https://creativecommons.org/licenses/by-sa/4.0"');
    expect(text(html)).toContain("Not a photograph of any product we sell.");
    expect(text(html)).toContain("Our adapted versions are shared under the same licence.");
  });
});
