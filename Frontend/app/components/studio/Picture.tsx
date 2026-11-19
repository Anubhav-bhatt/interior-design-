import type { CSSProperties } from "react";
import { preload } from "react-dom";

import type { Photo } from "~/lib/studio/types";

/**
 * When the art-directed crop is used, as two mutually exclusive media queries
 * (so each browser preloads and fetches exactly one file):
 * - `narrow`: below 768px;
 * - `narrow-or-portrait`: below 768px, or any screen taller than it is wide
 *   (a tablet held upright), for a frame as tall as the screen.
 */
const ART_DIRECTION = {
  narrow: { narrow: "(max-width: 47.99rem)", wide: "(min-width: 48rem)" },
  "narrow-or-portrait": {
    narrow: "(max-width: 47.99rem), (orientation: portrait)",
    wide: "(min-width: 48rem) and (orientation: landscape)",
  },
} as const;

interface PictureProps {
  photo: Photo | null;
  /** A different crop for phones, used below 768px when given. */
  narrow?: Photo | null;
  /** Where the narrow crop applies (default: below 768px). */
  narrowWhen?: keyof typeof ART_DIRECTION;
  /** Display width, so the browser fetches the smallest adequate file. */
  sizes: string;
  /** Display width of the narrow crop on phones. */
  narrowSizes?: string;
  /**
   * - `priority`: the page's largest image: preloaded from <head>, high priority, decoded with the page;
   * - `eager`: visible on arrival, normal priority;
   * - `lazy` (default): fetched as it approaches the viewport.
   */
  load?: "priority" | "eager" | "lazy";
  /**
   * A Tailwind aspect class for the frame (`aspect-[3/2]`). The image fills it
   * (object-fit: cover). Without one the image keeps its own proportions; its
   * width and height attributes reserve the space either way.
   */
  aspect?: string;
  className?: string;
  imageClassName?: string;
  /** Where the crop is anchored when the frame differs from the photograph, e.g. "60% 50%". */
  focus?: string;
  /** Empty for a purely decorative repeat of an image described elsewhere. */
  alt?: string;
  /** Names the image for a shared-element page transition. */
  transitionName?: string;
}

function preloadImage(photo: Photo, sizes: string, media: string | undefined): void {
  const [best] = photo.image.sources;
  preload(photo.image.src, {
    as: "image",
    fetchPriority: "high",
    ...(media === undefined ? {} : { media }),
    ...(best === undefined
      ? {}
      : {
          imageSrcSet: best.srcSet,
          imageSizes: sizes,
          ...(best.type === null ? {} : { type: best.type }),
        }),
  });
}

/**
 * Every studio photograph. The frame is reserved before the image arrives, so
 * nothing shifts; formats and widths come from the media resolver; a missing
 * file shows a plain stone panel of the same proportion, never a broken image.
 */
export function Picture({
  photo,
  narrow: narrowCrop = null,
  narrowWhen = "narrow",
  sizes,
  narrowSizes = "100vw",
  load = "lazy",
  aspect,
  className = "",
  imageClassName = "",
  focus,
  alt,
  transitionName,
}: PictureProps) {
  if (photo === null) {
    return (
      <div
        aria-hidden="true"
        className={`bg-stone ${aspect ?? "aspect-[3/2]"} ${className}`}
        data-testid="picture-placeholder"
      />
    );
  }

  // A "narrow" crop that is the same rendition adds nothing.
  const narrow =
    narrowCrop !== null && narrowCrop.image.src !== photo.image.src ? narrowCrop : null;
  const media = ART_DIRECTION[narrowWhen];

  if (load === "priority") {
    // Mutually exclusive media queries, so each browser fetches exactly one file.
    if (narrow === null) preloadImage(photo, sizes, undefined);
    else {
      preloadImage(narrow, narrowSizes, media.narrow);
      preloadImage(photo, sizes, media.wide);
    }
  }

  const fill = aspect !== undefined;
  const style: CSSProperties = {
    ...(focus === undefined ? {} : { objectPosition: focus }),
    ...(transitionName === undefined ? {} : { viewTransitionName: transitionName }),
  };

  return (
    <div className={`overflow-hidden bg-stone ${fill ? `relative ${aspect}` : ""} ${className}`}>
      <picture className={fill ? "absolute inset-0 block" : "block"}>
        {narrow === null
          ? null
          : narrow.image.sources.map((source) => (
              <source
                key={`narrow-${source.srcSet}`}
                media={media.narrow}
                type={source.type ?? undefined}
                srcSet={source.srcSet}
                sizes={narrowSizes}
              />
            ))}
        {photo.image.sources.map((source) => (
          <source
            key={source.srcSet}
            type={source.type ?? undefined}
            srcSet={source.srcSet}
            sizes={sizes}
          />
        ))}
        <img
          src={photo.image.src}
          alt={alt ?? photo.alt}
          width={photo.image.width ?? undefined}
          height={photo.image.height ?? undefined}
          loading={load === "lazy" ? "lazy" : "eager"}
          fetchPriority={load === "priority" ? "high" : undefined}
          decoding={load === "priority" ? "sync" : "async"}
          style={style}
          className={`block w-full ${fill ? "h-full object-cover" : "h-auto"} ${imageClassName}`}
        />
      </picture>
    </div>
  );
}
