import { Link } from "react-router";

import { AVAILABILITY_LABEL } from "~/lib/catalog/format";
import type { ProductCardModel } from "~/lib/catalog/types";

import { CatalogImage } from "./CatalogImage";

/** Two columns on phones, three on tablets, four from laptop width. */
const CARD_SIZES = "(min-width: 80rem) 22vw, (min-width: 48rem) 30vw, 48vw";

interface ProductCardProps {
  product: ProductCardModel;
  /** How urgently the card's image is fetched; see CatalogImage. */
  load: "priority" | "eager" | "lazy";
  /** The card title's level: h2 on listing pages, h3 inside a homepage section. */
  heading?: "h2" | "h3";
}

/**
 * Image first, then the name, the price and one quiet line of material. The
 * whole card is a single link named after the product: one tab stop, read
 * cleanly by assistive technology. Availability is stated only when the piece
 * cannot be bought now.
 */
export function ProductCard({ product, load, heading: Heading = "h2" }: ProductCardProps) {
  return (
    <article className="group relative rounded-xs has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-oxblood">
      <div className="overflow-hidden rounded-xs bg-sand">
        <div className="transition-transform duration-700 ease-gallery motion-safe:group-hover:scale-[1.025]">
          <CatalogImage
            image={product.image}
            alt={product.imageAlt}
            sizes={CARD_SIZES}
            load={load}
          />
        </div>
      </div>
      <div className="mt-3 space-y-0.5">
        <Heading className="font-serif text-card text-espresso">
          <Link
            to={product.href}
            className="after:absolute after:inset-0 focus-visible:outline-none group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4"
          >
            {product.name}
          </Link>
        </Heading>
        <p className="text-small text-espresso tabular-nums">
          {product.priceText}
          {product.availability === "in_stock" ? null : (
            <span className="text-muted"> · {AVAILABILITY_LABEL[product.availability]}</span>
          )}
        </p>
        {product.descriptor === null && !product.oneOfAKind ? null : (
          <p className="text-label text-muted">
            {[product.oneOfAKind ? "One of a kind" : null, product.descriptor]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
    </article>
  );
}
