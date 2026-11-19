import type { ResolvedImage } from "../catalog/types";

/*
 * The bag as components receive it: finished text and resolved images, built
 * on the server from the cart API's answer. No price is ever computed in the
 * browser, and nothing here identifies the cart itself.
 */

export interface BagLine {
  /** Names this line in change and remove requests. It is not a credential: the server checks who owns it. */
  id: string;
  /** The product page, with this variant selected. */
  href: string;
  name: string;
  /** Colour and size, for example "Chalk · 120 × 180 cm". */
  detail: string;
  image: ResolvedImage | null;
  quantity: number;
  /** The most the bag may hold now; 0 when the piece cannot be bought. */
  maxQuantity: number;
  oneOfAKind: boolean;
  /** Price of one, shown beside the total when there are several. */
  unitPriceText: string;
  /** Null when the line cannot be bought now. */
  lineTotalText: string | null;
  canBuy: boolean;
  /** What the customer should know about this line, if anything: "Sold out", "Only 1 available". */
  note: string | null;
}

export interface Bag {
  lines: BagLine[];
  /** Pieces in the bag, counting quantities. */
  count: number;
  subtotalText: string;
  /** True when a line cannot be bought as it stands. */
  hasIssues: boolean;
  /** True when a thumbnail is licensed example imagery rather than a photograph of the product. */
  demonstration: boolean;
}

/** The outcome of changing the bag, for the page to show beside the right line. */
export interface BagActionResult {
  ok: boolean;
  /** A short sentence for the customer; null when nothing needs saying. */
  message: string | null;
  /** The line the action concerned, when there was one. */
  itemId: string | null;
}

/** The outcome of Add to bag on a product page. */
export interface AddToBagResult {
  ok: boolean;
  message: string;
  /** The variant the customer asked for, so the message is shown only beside it. */
  sku: string;
}

export const EMPTY_BAG: Bag = {
  lines: [],
  count: 0,
  subtotalText: "₹0",
  hasIssues: false,
  demonstration: false,
};

/** "1 item", "3 items". */
export function itemCount(count: number): string {
  return `${count} item${count === 1 ? "" : "s"}`;
}
