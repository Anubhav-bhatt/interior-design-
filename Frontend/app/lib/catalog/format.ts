import type { Availability, MaterialShare } from "./types";

/*
 * Presentation of catalogue values. Pure functions with no locale lookups, so
 * the server and the browser always produce identical text (no hydration
 * mismatches) and the output can be unit-tested exactly.
 */

/**
 * Indian digit grouping: the last three digits, then pairs.
 * 42500000 paise → "₹4,25,000". Paise are shown only when present.
 */
export function formatInr(amountPaise: number): string {
  const rupees = Math.trunc(amountPaise / 100);
  const paise = amountPaise % 100;

  const digits = String(rupees);
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped = leading === "" ? lastThree : `${leading},${lastThree}`;

  return paise === 0 ? `₹${grouped}` : `₹${grouped}.${String(paise).padStart(2, "0")}`;
}

/** "₹48,000" for a single price, "From ₹48,000" when variants differ. */
export function formatPriceRange(price: { fromPaise: number; toPaise: number }): string {
  const from = formatInr(price.fromPaise);
  return price.fromPaise === price.toPaise ? from : `From ${from}`;
}

/** Millimetres as centimetres, without a trailing ".0": 1600 → "160", 1255 → "125.5". */
function centimetres(mm: number): string {
  return String(Math.round(mm) / 10);
}

/** Millimetres as feet and inches, rounded to the nearest inch: 2300 → "7′7″". */
function feetAndInches(mm: number): string {
  const totalInches = Math.round(mm / 25.4);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  if (feet === 0) return `${inches}″`;
  return inches === 0 ? `${feet}′` : `${feet}′${inches}″`;
}

export interface FormattedSize {
  /** "160 × 230 cm", or "Ø 200 cm" for a round piece. */
  metric: string;
  /** "5′3″ × 7′7″", or "Ø 6′7″". */
  imperial: string;
}

/** Sizes are width × length. Round pieces are given by diameter. */
export function formatSize(size: {
  shape: string;
  widthMm: number;
  lengthMm: number;
}): FormattedSize {
  if (size.shape === "round") {
    return {
      metric: `Ø ${centimetres(size.widthMm)} cm`,
      imperial: `Ø ${feetAndInches(size.widthMm)}`,
    };
  }
  return {
    metric: `${centimetres(size.widthMm)} × ${centimetres(size.lengthMm)} cm`,
    imperial: `${feetAndInches(size.widthMm)} × ${feetAndInches(size.lengthMm)}`,
  };
}

const LABELS: Record<string, string> = {
  hand_knotted: "Hand-knotted",
  hand_tufted: "Hand-tufted",
  hand_woven: "Handwoven",
  hand_loomed: "Hand-loomed",
  flat_weave: "Flat weave",
  machine_made: "Machine-made",
  multicolour: "Multicolour",
};

/**
 * A display label for an API vocabulary value. Values this release has not
 * seen are still shown sensibly: "new_value" → "New value".
 */
export function labelFor(value: string): string {
  const known = LABELS[value];
  if (known !== undefined) return known;
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "80% Wool, 20% Silk", or "Wool" when no percentage is recorded. */
export function formatMaterials(materials: readonly MaterialShare[]): string {
  return materials
    .map((material) =>
      material.percentage === null ? material.name : `${material.percentage}% ${material.name}`,
    )
    .join(", ");
}

/** The short line under a product name: "Wool, Silk · Hand-tufted". */
export function describeProduct(
  materials: readonly MaterialShare[],
  construction: string | null,
): string | null {
  const parts = [
    materials.map((material) => material.name).join(", "),
    construction === null ? "" : labelFor(construction),
  ].filter((part) => part !== "");
  return parts.length === 0 ? null : parts.join(" · ");
}

/** What the customer is told. The wording never implies more than the API states. */
export const AVAILABILITY_LABEL: Record<Availability, string> = {
  in_stock: "In stock",
  out_of_stock: "Sold out",
  unavailable: "Not currently available",
};

/** Plain text of at most `limit` characters, cut at a word, for meta descriptions. */
export function summarise(text: string, limit = 155): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), limit - 30)).trimEnd()}…`;
}
