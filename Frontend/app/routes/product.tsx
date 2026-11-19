import {
  data,
  Link,
  useActionData,
  useLoaderData,
  useSearchParams,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { AddToBag } from "~/components/product/AddToBag";
import { ProductSpecifications, SizeGuide } from "~/components/product/ProductSpecifications";
import { ProductGallery, type GalleryItem } from "~/components/product/ProductGallery";
import { VariantSelector } from "~/components/product/VariantSelector";
import { Breadcrumbs } from "~/components/ui/Breadcrumbs";
import { accountHeaders, assertSameOrigin, formText, pageHeaders } from "~/lib/account/api.server";
import { freshBagCount } from "~/lib/cart/bag-context.server";
import { addToBag } from "~/lib/cart/bag.server";
import type { AddToBagResult } from "~/lib/cart/types";
import { catalogFor } from "~/lib/catalog/client.server";
import {
  AVAILABILITY_LABEL,
  describeProduct,
  formatInr,
  formatSize,
  summarise,
} from "~/lib/catalog/format";
import { failAsResponse } from "~/lib/catalog/loaders.server";
import { selectVariant } from "~/lib/catalog/variants";
import { priceFontPreload } from "~/lib/fonts";
import { resolveImage } from "~/lib/media/resolve.server";
import {
  breadcrumbStructuredData,
  originFrom,
  pageMeta,
  productStructuredData,
  type Crumb,
} from "~/lib/seo";

import type { Route } from "./+types/product";

export const links: Route.LinksFunction = () => [priceFontPreload];

interface GalleryImage extends GalleryItem {
  /** Set when the photograph shows one specific variant. */
  variantId: string | null;
}

/** The product, its public variants and its resolved images, in a single API request. */
export async function loader({ params, request }: Route.LoaderArgs) {
  try {
    const { media, ...product } = await catalogFor(request).getProduct(params.slug);
    const images: GalleryImage[] = media
      // Video is stored by the catalogue but not presented yet.
      .filter((item) => item.type === "image")
      .map((item) => ({
        id: item.id,
        variantId: item.variantId,
        alt: item.alt,
        image: resolveImage(item),
      }));
    return { product, images };
  } catch (error) {
    failAsResponse(error);
  }
}

/**
 * Add to bag. Only the SKU (and a key that makes a repeated request count
 * once) is read from the form: the price, the stock and whether the piece may
 * be sold at all are decided by the API. The answer is private and carries the
 * bag's cookies.
 */
export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const { result, status, setCookies, count } = await addToBag(
    request,
    formText(form, "sku", 64),
    formText(form, "requestKey", 64),
  );
  // For a form sent without JavaScript: the page rendered by this same request shows the new count.
  if (count !== null) context.set(freshBagCount, count);
  return data<AddToBagResult>(result, { status, headers: accountHeaders(setCookies) });
}

/** The answer to an add is private and never stored; otherwise this page is like any other. */
export const headers: Route.HeadersFunction = pageHeaders;

/**
 * Choosing a colour or size only changes `?variant=`. Everything needed is
 * already on the page, so the server is not asked again. A piece that could
 * not be added is the exception: stock or availability has changed, so the
 * product is read again.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  if ((actionResult as AddToBagResult | undefined)?.ok === false) return true;
  return currentUrl.pathname === nextUrl.pathname ? false : defaultShouldRevalidate;
}

const crumbsFor = (product: { slug: string; name: string }): Crumb[] => [
  { name: "Shop", path: "/shop" },
  { name: product.name, path: `/products/${product.slug}` },
];

export const meta: Route.MetaFunction = ({ loaderData, matches }) => {
  const { product, images } = loaderData;
  const origin = originFrom(matches);
  const facts = describeProduct(
    product.specifications.materials,
    product.specifications.construction,
  );

  return [
    // One canonical URL per product: a selected variant is a view, not another page.
    ...pageMeta({
      title: product.name,
      description: summarise(
        product.description === ""
          ? [product.name, facts].filter(Boolean).join(". ")
          : product.description,
      ),
      origin,
      path: `/products/${product.slug}`,
      type: "product",
    }),
    breadcrumbStructuredData(origin, crumbsFor(product)),
    productStructuredData({
      origin,
      slug: product.slug,
      name: product.name,
      description: product.description,
      price: product.price,
      variantCount: product.variants.length,
      availability: product.availability,
      images: images.flatMap((item) => (item.image === null ? [] : [item.image.zoomSrc])),
    }),
  ];
};

/** Photographs of the selected variant first, then those of the product as a whole. */
function galleryFor(
  images: readonly GalleryImage[],
  variantId: string,
  name: string,
): GalleryItem[] {
  const own = images.filter((item) => item.variantId === variantId);
  const shared = images.filter((item) => item.variantId === null);
  // Records whose file does not exist are left out, rather than shown as a row of placeholders.
  const items = [...own, ...shared].filter((item) => item.image !== null);
  return items.length > 0 ? items : [{ id: "placeholder", image: null, alt: name }];
}

export default function Product() {
  const { product, images } = useLoaderData<typeof loader>();
  const added = useActionData<typeof action>();
  const [searchParams] = useSearchParams();
  const selection = selectVariant(product.variants, searchParams.get("variant"));
  const { selected } = selection;
  const size = formatSize(selected);
  const facts = describeProduct(
    product.specifications.materials,
    product.specifications.construction,
  );

  const oneOfAKind = product.productType === "one_of_a_kind";
  const gallery = galleryFor(images, selected.id, product.name);
  // A product made in one colour states it here; the selector then shows only what can be chosen.
  const soleColour = selection.colors.length === 1 ? selected.color.name : null;
  const meta = [oneOfAKind ? "One of a kind" : null, soleColour, facts].filter(Boolean).join(" · ");

  return (
    <div className="pb-section md:shell md:pt-5">
      <Breadcrumbs crumbs={crumbsFor(product)} className="mb-4 hidden md:block" />

      <div className="grid gap-y-5 md:grid-cols-[auto_minmax(0,1fr)] md:gap-x-10 lg:gap-x-16">
        {/*
          The photograph is the hero: from tablet width the gallery is sized from the
          viewport's height, so the whole 4:5 image (plus its thumbnail rail) fits on
          the first screen, and the details take the rest of the row.
        */}
        <div
          className={
            gallery.length > 1
              ? "md:w-[min(55vw,calc((100svh-8rem)*0.8+5rem))]"
              : "md:w-[min(55vw,calc((100svh-8rem)*0.8))]"
          }
        >
          {/* Remounts when the variant changes, so the gallery starts at that variant's first image. */}
          <ProductGallery key={selected.id} items={gallery} productName={product.name} />
        </div>

        <div className="px-gutter md:sticky md:top-[calc(var(--spacing-header)+1.25rem)] md:self-start md:px-0">
          <h1 className="font-serif text-product text-balance text-espresso">{product.name}</h1>
          {meta === "" ? null : <p className="mt-1.5 text-small text-muted">{meta}</p>}

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p
              key={`price-${selected.sku}`}
              className="animate-settle text-price font-medium text-espresso tabular-nums"
              data-testid="price"
            >
              {formatInr(selected.price.amountPaise)}
            </p>
            <p
              key={`availability-${selected.sku}`}
              className="flex animate-settle items-center gap-2 text-small text-espresso"
              data-testid="availability"
            >
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${
                  selected.availability === "in_stock" ? "bg-sage" : "border border-muted"
                }`}
              />
              {AVAILABILITY_LABEL[selected.availability]}
              <span className="sr-only">
                {" "}
                · {selected.color.name}, {size.metric}
              </span>
            </p>
          </div>

          {selection.requestedVariantMissing ? (
            <p
              role="status"
              className="mt-4 border-l-2 border-oxblood bg-paper px-3 py-2 text-small text-espresso"
            >
              The option in this link is no longer offered. Showing {selected.color.name},{" "}
              {size.metric} instead.
            </p>
          ) : null}

          <div className="mt-4 border-t border-line pt-4 md:mt-5 md:pt-5">
            <VariantSelector selection={selection} />
          </div>

          <div className="mt-4 md:mt-5">
            <AddToBag
              sku={selected.sku}
              availability={selected.availability}
              documentResult={added}
            />
          </div>

          {product.description === "" ? null : (
            <p className="mt-3 max-w-prose text-small text-pretty text-espresso">
              {product.description}
            </p>
          )}

          <div className="mt-6 border-t border-line">
            <ProductSpecifications specifications={product.specifications} selected={selected} />
            <SizeGuide sizes={selection.sizes} />
          </div>

          {product.collections.length === 0 ? null : (
            <p className="mt-5 text-small text-muted">
              Part of{" "}
              {product.collections.map((collection, index) => (
                <span key={collection.slug}>
                  {index === 0 ? null : ", "}
                  <Link
                    to={`/collections/${collection.slug}`}
                    className="text-espresso underline underline-offset-4 hover:text-oxblood"
                  >
                    {collection.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
