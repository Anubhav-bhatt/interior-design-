import manifest from "../../../media/manifest.json";

/*
 * Read-only view of media/manifest.json for the server: who made each image,
 * under what licence, and whether it is a demonstration image. The full
 * manifest (checksums, derivative lists) never reaches the browser.
 */

export interface ManifestEntry {
  key: string;
  /**
   * `editorial`: licensed reference photography of other spaces.
   * `project`: the studio's own photography of a completed commission, with written rights.
   * `demo`: licensed example images for synthetic shop products. `product`: merchandise.
   */
  category: "editorial" | "project" | "demo" | "product";
  title: string;
  alt: string;
  creator: string;
  sourcePage: string;
  sourceTitle: string;
  via: string | null;
  license: {
    name: string;
    url: string;
    attributionRequired: boolean;
    shareAlike: boolean;
    publicDomain: boolean;
  };
  evidence: string[];
  retrieved: string;
  /** Dimensions of the largest rendition served. */
  width: number;
  height: number;
  /** Largest rendition of each alternate crop, by name (`portrait`, `tall`). */
  variants: Readonly<Record<string, { width: number; height: number }>>;
  /** Where the image is used, as recorded in the manifest. */
  placement: string | null;
  /** Stable anchor on the image credits page. */
  anchor: string;
}

interface RawAsset {
  key: string;
  category: string;
  title: string;
  alt: string;
  creator: string;
  source: { page: string; commonsTitle: string; via?: { platform: string } };
  license: ManifestEntry["license"];
  evidence: string[];
  retrieved: string;
  use?: { placement?: string };
  generated?: {
    width: number;
    height: number;
    variants?: Record<string, { width: number; height: number }>;
  };
}

const CATEGORIES = new Set(["editorial", "project", "demo", "product"]);

const entries: ManifestEntry[] = (manifest.assets as RawAsset[]).map((asset) => {
  if (!CATEGORIES.has(asset.category)) throw new Error(`Unknown media category for ${asset.key}`);
  return {
    key: asset.key,
    category: asset.category as ManifestEntry["category"],
    title: asset.title,
    alt: asset.alt,
    creator: asset.creator,
    sourcePage: asset.source.page,
    sourceTitle: asset.source.commonsTitle.replace(/^File:/, ""),
    via: asset.source.via?.platform ?? null,
    license: asset.license,
    evidence: asset.evidence,
    retrieved: asset.retrieved,
    width: asset.generated?.width ?? 0,
    height: asset.generated?.height ?? 0,
    variants: asset.generated?.variants ?? {},
    placement: asset.use?.placement ?? null,
    anchor: `image-${asset.key.replace(/\.[a-z0-9]+$/, "").replaceAll(/[^a-z0-9]+/g, "-")}`,
  };
});

const byKey = new Map(entries.map((entry) => [entry.key, entry]));

export function manifestEntry(key: string): ManifestEntry | undefined {
  return byKey.get(key);
}

export function manifestEntries(): readonly ManifestEntry[] {
  return entries;
}
