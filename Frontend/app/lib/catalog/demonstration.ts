/**
 * Demonstration pieces (Phase 11A) are named this way, in their own isolated
 * database or beside the test fixtures of a development one. Nothing so named
 * is stock: the shop says so wherever it appears, and no search engine is asked
 * to index it.
 */
const DEMONSTRATION = "demo-";

export function isDemonstration(slug: string): boolean {
  return slug.startsWith(DEMONSTRATION);
}

/** True when any of these is a demonstration piece. */
export function anyDemonstration(items: readonly { slug: string }[]): boolean {
  return items.some((item) => isDemonstration(item.slug));
}
