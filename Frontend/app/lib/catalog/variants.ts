import type { Availability, Variant } from "./types";

/*
 * Which variant is selected, and what choosing each colour or size would
 * select. Pure, so the server render and the browser agree exactly.
 *
 * The selection lives in the URL (`?variant=<SKU>`), which makes it shareable
 * and lets every option be a plain link that works without JavaScript.
 * Prices and availability are only ever read from the API's data; nothing
 * here computes them.
 */

export interface ColorOption {
  name: string;
  hex: string | null;
  /** The SKU that choosing this colour selects. */
  sku: string;
  selected: boolean;
  availability: Availability;
}

export interface SizeOption {
  key: string;
  shape: string;
  widthMm: number;
  lengthMm: number;
  /** Null when this size is not made in the selected colour. */
  sku: string | null;
  selected: boolean;
  availability: Availability | null;
}

export interface VariantSelection {
  selected: Variant;
  /**
   * True when the URL asked for a variant that is not offered: a mistyped,
   * outdated or unpublished SKU. The default variant is shown instead, and the
   * page says so rather than silently showing a different price.
   */
  requestedVariantMissing: boolean;
  colors: ColorOption[];
  sizes: SizeOption[];
}

const SKU = /^[A-Z0-9]+(-[A-Z0-9]+)*$/;

const sizeKey = (variant: Variant): string =>
  `${variant.shape}:${variant.widthMm}x${variant.lengthMm}`;

/** The first variant that can be bought now; otherwise simply the first. */
function defaultVariant(variants: readonly Variant[]): Variant {
  const first = variants[0];
  if (first === undefined) throw new Error("A product must have at least one variant");
  return variants.find((variant) => variant.availability === "in_stock") ?? first;
}

export function selectVariant(
  variants: readonly Variant[],
  requestedSku: string | null,
): VariantSelection {
  const requested =
    requestedSku !== null && requestedSku.length <= 64 && SKU.test(requestedSku)
      ? variants.find((variant) => variant.sku === requestedSku)
      : undefined;
  const selected = requested ?? defaultVariant(variants);

  const colorNames = [...new Set(variants.map((variant) => variant.color.name))];
  const colors = colorNames.map((name): ColorOption => {
    const inColor = variants.filter((variant) => variant.color.name === name);
    // Keep the chosen size when this colour has it; otherwise the best alternative.
    const target =
      inColor.find((variant) => sizeKey(variant) === sizeKey(selected)) ?? defaultVariant(inColor);
    return {
      name,
      hex: target.color.hex,
      sku: target.sku,
      selected: name === selected.color.name,
      availability: target.availability,
    };
  });

  const seen = new Set<string>();
  const sizes = variants.flatMap((variant): SizeOption[] => {
    const key = sizeKey(variant);
    if (seen.has(key)) return [];
    seen.add(key);
    const target = variants.find(
      (candidate) => sizeKey(candidate) === key && candidate.color.name === selected.color.name,
    );
    return [
      {
        key,
        shape: variant.shape,
        widthMm: variant.widthMm,
        lengthMm: variant.lengthMm,
        sku: target?.sku ?? null,
        selected: key === sizeKey(selected),
        availability: target?.availability ?? null,
      },
    ];
  });

  return {
    selected,
    requestedVariantMissing: requestedSku !== null && requested === undefined,
    colors,
    sizes,
  };
}
