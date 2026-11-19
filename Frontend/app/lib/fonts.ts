import manropeLatinExt from "@fontsource-variable/manrope/files/manrope-latin-ext-wght-normal.woff2?url";

/**
 * The rupee sign (₹) lives in Manrope's Latin Extended file, which browsers
 * fetch only once they meet the character. Pages that show prices preload it,
 * so the price does not appear first in a fallback font.
 */
export const priceFontPreload = {
  rel: "preload",
  href: manropeLatinExt,
  as: "font",
  type: "font/woff2",
  crossOrigin: "anonymous",
} as const;
