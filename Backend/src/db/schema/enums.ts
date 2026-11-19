import { pgEnum } from "drizzle-orm/pg-core";

/** Editorial lifecycle shared by products, variants and collections. Only `published` is public. */
export const publicationStatus = pgEnum("publication_status", ["draft", "published", "archived"]);

/** `one_of_a_kind` products are single handmade pieces: one variant, at most one unit in stock. */
export const productType = pgEnum("product_type", ["standard", "one_of_a_kind"]);

/** Whether a visible variant may currently be sold, independent of stock. */
export const salesStatus = pgEnum("sales_status", ["active", "paused", "discontinued"]);

export const construction = pgEnum("construction", [
  "hand_knotted",
  "hand_tufted",
  "hand_woven",
  "hand_loomed",
  "flat_weave",
  "machine_made",
]);

export const variantShape = pgEnum("variant_shape", [
  "rectangle",
  "square",
  "round",
  "oval",
  "runner",
  "irregular",
]);

/** Coarse colour grouping for future filtering; the marketing name lives in `color_name`. */
export const colorFamily = pgEnum("color_family", [
  "ivory",
  "beige",
  "grey",
  "brown",
  "black",
  "blue",
  "green",
  "red",
  "pink",
  "orange",
  "yellow",
  "purple",
  "multicolour",
]);

export const mediaType = pgEnum("media_type", ["image", "video"]);
