import path from "node:path";

import type { ImageCredit, ResolvedImage } from "../catalog/types";
import { getServerConfig } from "../config.server";
import { isValidAssetKey } from "./keys";
import { listLocalMedia } from "./local-files.server";
import { manifestEntry } from "./manifest.server";

/*
 * Turns a storage key from the catalogue into URLs a browser can load.
 *
 * This is the single boundary between "which image" (a stable key held in
 * PostgreSQL) and "where it is served from". Swapping the delivery provider
 * changes this module's configuration and nothing else.
 *
 * Resolution happens on the server, in loaders. Components receive finished
 * URLs, and provider settings never reach the browser.
 *
 * `null` means "no usable image": the key is invalid, or nothing exists for
 * it. Callers render the placeholder in that case.
 */

export interface ImageRef {
  assetKey: string;
  widthPx: number | null;
  heightPx: number | null;
}

/** Formats in the order a browser should prefer them. */
const FORMATS = [
  { extension: "avif", type: "image/avif" },
  { extension: "webp", type: "image/webp" },
  { extension: "jpg", type: "image/jpeg" },
] as const;

const DERIVATIVE = /^(.+)\.w(\d{2,5})\.(avif|webp|jpg)$/;

/** Provider results carry no provenance; resolveImage adds it from the media manifest. */
const UNATTRIBUTED = { demonstration: false, credit: null } as const;
const stemOf = (key: string): string => key.replace(/\.[a-z0-9]+$/, "");

// ---------------------------------------------------------------------------
// Local provider: first-party files under the site's own `images/` directory.
//
//   images/<key>                      the image as supplied (optional)
//   images/<stem>.w<width>.<format>   responsive derivatives (optional)
//
// For the key `products/plain-weave/front.jpg`, derivatives are
// `products/plain-weave/front.w800.webp`, `…front.w1600.avif`, and so on.
// ---------------------------------------------------------------------------

const LOCAL_URL_PREFIX = "/images/";

interface LocalIndex {
  originals: Set<string>;
  /** stem → format extension → ascending widths */
  derivatives: Map<string, Map<string, number[]>>;
}

/** Lists what exists in a media directory. Never follows a key into the file system. */
export function indexLocalMedia(directory: string): LocalIndex {
  return indexFiles(listLocalMedia(directory));
}

/** The same index, from file paths relative to the media directory. */
export function indexFiles(files: readonly string[]): LocalIndex {
  const index: LocalIndex = { originals: new Set(), derivatives: new Map() };

  for (const relative of files) {
    const match = DERIVATIVE.exec(relative);
    if (match === null) {
      index.originals.add(relative);
      continue;
    }
    const [, stem, width, extension] = match as unknown as [string, string, string, string];
    const formats = index.derivatives.get(stem) ?? new Map<string, number[]>();
    formats.set(
      extension,
      [...(formats.get(extension) ?? []), Number(width)].sort((a, b) => a - b),
    );
    index.derivatives.set(stem, formats);
  }
  return index;
}

export function resolveLocalImage(image: ImageRef, index: LocalIndex): ResolvedImage | null {
  const stem = stemOf(image.assetKey);
  const formats = index.derivatives.get(stem);
  const url = (file: string): string => `${LOCAL_URL_PREFIX}${file}`;
  const size = { width: image.widthPx, height: image.heightPx };

  if (formats === undefined) {
    if (!index.originals.has(image.assetKey)) return null;
    const src = url(image.assetKey);
    return { src, sources: [], zoomSrc: src, ...size, ...UNATTRIBUTED };
  }

  const sources = FORMATS.flatMap(({ extension, type }) => {
    const widths = formats.get(extension);
    return widths === undefined
      ? []
      : [
          {
            type,
            srcSet: widths
              .map((width) => `${url(`${stem}.w${width}.${extension}`)} ${width}w`)
              .join(", "),
          },
        ];
  });

  // The plain `src` is what a browser without `srcset` support loads, so prefer
  // the most widely supported format at a moderate width.
  const fallback = ["jpg", "webp", "avif"].find((extension) => formats.has(extension)) ?? "jpg";
  const fallbackWidths = formats.get(fallback) ?? [];
  const moderate = fallbackWidths.find((width) => width >= 800) ?? fallbackWidths.at(-1) ?? 0;

  // Zoom loads one large file on demand; WebP is supported everywhere that matters.
  const zoomFormat =
    ["webp", "jpg", "avif"].find((extension) => formats.has(extension)) ?? fallback;
  const largest = formats.get(zoomFormat)?.at(-1) ?? moderate;

  return {
    src: url(`${stem}.w${moderate}.${fallback}`),
    sources,
    zoomSrc: url(`${stem}.w${largest}.${zoomFormat}`),
    ...size,
    ...UNATTRIBUTED,
  };
}

/** The files under `public/images` when a production build was made (vite.config.ts). */
declare const __LOCAL_MEDIA_FILES__: readonly string[];

/**
 * A production build carries its own list of files and never looks for them on
 * disk: some hosts (Vercel, for one) serve static files from elsewhere, and the
 * server that renders the pages has none. The development server reads the
 * directory instead. Its path is relative to the Frontend directory, which every
 * npm script runs from.
 */
const BUILT_FILES: readonly string[] | null = import.meta.env.PROD ? __LOCAL_MEDIA_FILES__ : null;

let cachedIndex: { index: LocalIndex; expires: number } | undefined;

function localIndex(): LocalIndex {
  const now = Date.now();
  if (cachedIndex === undefined || cachedIndex.expires < now) {
    cachedIndex =
      BUILT_FILES === null
        ? // A short lifetime lets newly added images appear without a restart.
          { index: indexLocalMedia(path.resolve("public/images")), expires: now + 2_000 }
        : { index: indexFiles(BUILT_FILES), expires: Number.POSITIVE_INFINITY };
  }
  return cachedIndex.index;
}

// ---------------------------------------------------------------------------
// Cloudinary provider: delivery URLs built from the same keys. No account,
// SDK or credential is involved; a cloud name is public by design.
//
// NOT YET VERIFIED against a live account. The mapping from storage key to
// Cloudinary public ID must be confirmed when media is first uploaded there.
// ---------------------------------------------------------------------------

const CLOUDINARY_WIDTHS = [480, 800, 1200, 1600, 2400];

export function resolveCloudinaryImage(
  image: ImageRef,
  cloudName: string,
  /** An alternate crop: delivered at this proportion, cropped around the subject. */
  crop?: { width: number; height: number },
): ResolvedImage {
  const publicId = image.assetKey.split("/").map(encodeURIComponent).join("/");
  // f_auto and q_auto let Cloudinary choose format and quality per browser;
  // c_limit never enlarges an image beyond its original size.
  const shape = crop === undefined ? "c_limit" : `c_fill,g_auto,ar_${crop.width}:${crop.height}`;
  const url = (width: number): string =>
    `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,${shape},w_${width}/${publicId}`;

  const smallest = Math.min(...CLOUDINARY_WIDTHS);
  const intrinsic = crop?.width ?? image.widthPx ?? Number.POSITIVE_INFINITY;
  const fitting = CLOUDINARY_WIDTHS.filter((width) => width <= intrinsic);
  const widths = fitting.length > 0 ? fitting : [smallest];
  const largest = Math.max(...widths);

  return {
    src: url(widths.find((width) => width >= 800) ?? largest),
    sources: [{ type: null, srcSet: widths.map((width) => `${url(width)} ${width}w`).join(", ") }],
    zoomSrc: url(largest),
    width: crop?.width ?? image.widthPx,
    height: crop?.height ?? image.heightPx,
    ...UNATTRIBUTED,
  };
}

/** A named alternate crop of an image (see media/README.md), for example `portrait`. */
const VARIANT_NAME = /^[a-z]+$/;

/**
 * Resolves a catalogue or editorial image with the configured provider.
 *
 * `variant` selects an alternate crop made by the media pipeline
 * (`<stem>.<variant>.w<width>.<format>`). Its provenance is that of the
 * photograph it was cut from, so the credit is looked up under the image's own
 * key. The Cloudinary provider would make the same crop on delivery
 * (`c_fill,ar_…`); like the rest of that provider, this is not yet verified.
 */
export function resolveImage(image: ImageRef, variant?: string): ResolvedImage | null {
  // Keys come from our own database, but are checked again here: this function
  // must be safe whatever it is handed.
  if (!isValidAssetKey(image.assetKey)) return null;
  if (variant !== undefined && !VARIANT_NAME.test(variant)) return null;

  const { media } = getServerConfig();
  const variantSize =
    variant === undefined ? undefined : manifestEntry(image.assetKey)?.variants[variant];
  if (variant !== undefined && variantSize === undefined) return null;
  const target: ImageRef =
    variant === undefined || variantSize === undefined
      ? image
      : {
          assetKey: `${stemOf(image.assetKey)}.${variant}.jpg`,
          widthPx: variantSize.width,
          heightPx: variantSize.height,
        };
  const resolved =
    media.provider === "cloudinary"
      ? variantSize === undefined
        ? resolveCloudinaryImage(target, media.cloudName)
        : resolveCloudinaryImage(image, media.cloudName, variantSize)
      : resolveLocalImage(target, localIndex());
  if (resolved === null) return null;

  // Third-party images carry their credit and, for demonstration images, a flag
  // the storefront must display. Images not in the manifest are owned photography.
  const entry = manifestEntry(image.assetKey);
  if (entry === undefined) return resolved;
  const credit: ImageCredit | null =
    entry.license.publicDomain && !entry.license.attributionRequired && entry.category === "product"
      ? null
      : {
          creator: entry.creator,
          license: entry.license.name,
          licenseUrl: entry.license.url,
          anchor: entry.anchor,
        };
  return { ...resolved, demonstration: entry.category === "demo", credit };
}
