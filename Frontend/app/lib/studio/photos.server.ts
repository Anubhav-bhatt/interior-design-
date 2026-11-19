import { manifestEntry } from "../media/manifest.server";
import { resolveImage } from "../media/resolve.server";
import type { ArtDirectedPhoto, Orientation, Photo } from "./types";

/*
 * Photographs for the studio's pages, resolved from the media manifest on the
 * server. Only `editorial` images (licensed reference photography) and
 * `project` images (the studio's own photography of a completed commission)
 * may appear here: a demonstration image made for the shop's synthetic
 * products can never be placed on a studio page. Which of the two a project
 * may use is enforced by the portfolio's validation.
 *
 * A key with no files behind it resolves to null and the layout shows a plain
 * stone panel of the same proportion instead of a broken image.
 */

function orientationOf(width: number, height: number): Orientation {
  const ratio = width / height;
  if (ratio > 1.1) return "landscape";
  if (ratio < 0.9) return "portrait";
  return "square";
}

export function photo(
  key: string,
  options: { variant?: string; caption?: string } = {},
): Photo | null {
  const entry = manifestEntry(key);
  if (entry?.category !== "editorial" && entry?.category !== "project") return null;
  const image = resolveImage(
    { assetKey: key, widthPx: entry.width, heightPx: entry.height },
    options.variant,
  );
  if (image === null) return null;
  const { width, height } = image;
  if (width === null || height === null) return null;
  return {
    image,
    alt: entry.alt,
    orientation: orientationOf(width, height),
    credit:
      image.credit === null
        ? null
        : {
            creator: image.credit.creator,
            license: image.credit.license,
            anchor: image.credit.anchor,
            kind: entry.category === "project" ? "commissioned" : "reference",
          },
    caption: options.caption ?? null,
  };
}

/** A photograph with its crop for narrow screens, when the pipeline made one. */
export function artDirectedPhoto(
  key: string,
  narrowVariant: string,
  caption?: string,
): ArtDirectedPhoto | null {
  const wide = photo(key, caption === undefined ? {} : { caption });
  if (wide === null) return null;
  return { wide, narrow: photo(key, { variant: narrowVariant }) };
}
