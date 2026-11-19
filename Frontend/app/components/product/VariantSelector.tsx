import type { ReactNode } from "react";
import { Link } from "react-router";

import { AVAILABILITY_LABEL, formatSize } from "~/lib/catalog/format";
import type { Availability } from "~/lib/catalog/types";
import type { VariantSelection } from "~/lib/catalog/variants";

/* 40px tall chips; the wrapping list's gap keeps neighbouring targets apart. */
const optionClass =
  "inline-flex h-10 items-center gap-2 rounded-xs border px-3.5 text-small transition-[background-color,border-color,color] duration-200";
/* Available: an outlined chip; the border darkens on hover. */
const idleClass = "border-line bg-paper text-espresso hover:border-espresso";
/* Selected: solid espresso, unmistakable at a glance and to colour-blind customers. */
const selectedClass = "border-espresso bg-espresso font-medium text-porcelain";

interface OptionProps {
  /** SKU this option selects; null when the combination is not made. */
  sku: string | null;
  selected: boolean;
  availability: Availability | null;
  unavailableReason: string;
  children: ReactNode;
}

/**
 * One choice. It is a link to `?variant=<SKU>`, so a selection is an ordinary,
 * shareable URL and works without JavaScript. The link replaces the current
 * history entry and keeps the scroll position, so choosing options does not
 * fill the back button with every colour the customer looked at.
 */
function Option({ sku, selected, availability, unavailableReason, children }: OptionProps) {
  if (sku === null) {
    return (
      <span
        aria-disabled="true"
        className={`${optionClass} border-dashed border-taupe text-muted line-through decoration-taupe`}
      >
        {children}
        <span className="sr-only">({unavailableReason})</span>
      </span>
    );
  }

  return (
    <Link
      to={{ search: `?variant=${sku}` }}
      replace
      preventScrollReset
      aria-current={selected ? "true" : undefined}
      className={`${optionClass} ${selected ? selectedClass : idleClass}`}
    >
      {children}
      {availability === null || availability === "in_stock" ? null : (
        <span className={selected ? "font-regular text-sand" : "text-muted"}>
          {" "}
          · {AVAILABILITY_LABEL[availability]}
        </span>
      )}
    </Link>
  );
}

/**
 * Colour and size choices. Colour comes first because the sizes offered depend
 * on it. A product made in one colour has no colour group at all (the product
 * page states the colour beside the materials), so size follows the price
 * directly. A single size is simply stated.
 */
export function VariantSelector({ selection }: { selection: VariantSelection }) {
  const { selected, colors, sizes } = selection;
  const size = formatSize(selected);

  return (
    <div className="space-y-4">
      {colors.length > 1 ? (
        <div
          role="group"
          aria-labelledby="colour-label"
          className="space-y-2"
          data-testid="colour-options"
        >
          <p id="colour-label" className="text-small text-muted">
            Colour: <span className="font-medium text-espresso">{selected.color.name}</span>
          </p>
          <ul className="flex flex-wrap gap-2">
            {colors.map((color) => (
              <li key={color.name}>
                <Option
                  sku={color.sku}
                  selected={color.selected}
                  availability={color.availability}
                  unavailableReason=""
                >
                  {color.hex === null ? null : (
                    <span
                      aria-hidden="true"
                      className="size-3.5 rounded-full ring-1 ring-taupe/60"
                      style={{ backgroundColor: color.hex }}
                    />
                  )}
                  {color.name}
                </Option>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div
        role="group"
        aria-labelledby="size-label"
        className="space-y-2"
        data-testid="size-options"
      >
        <p id="size-label" className="text-small text-muted">
          Size: <span className="font-medium text-espresso">{size.metric}</span>{" "}
          <span>({size.imperial})</span>
        </p>
        {sizes.length > 1 ? (
          <ul className="flex flex-wrap gap-2">
            {sizes.map((option) => (
              <li key={option.key}>
                <Option
                  sku={option.sku}
                  selected={option.selected}
                  availability={option.availability}
                  unavailableReason={`not made in ${selected.color.name}`}
                >
                  {formatSize(option).metric}
                </Option>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
