import { preload } from "react-dom";

import type { ResolvedImage } from "~/lib/catalog/types";

import { MediaPlaceholder } from "./MediaPlaceholder";

interface CatalogImageProps {
  /** Null when the product has no usable image; a labelled placeholder is shown. */
  image: ResolvedImage | null;
  alt: string;
  /** How wide the image is displayed, so the browser can pick the smallest adequate file. */
  sizes: string;
  /**
   * How urgently to fetch the image:
   * - `priority`: the one image likely to be the largest thing on screen (eager, high priority);
   * - `eager`: visible on arrival, but should not compete with the priority image;
   * - `lazy` (default): fetched as it approaches the viewport;
   * - `low`: small and secondary, such as thumbnails; never competes with the main image.
   */
  load?: "priority" | "eager" | "lazy" | "low";
  /** For small renderings such as thumbnails: hides captions and labels too small to read. */
  compact?: boolean;
  /**
   * False when the caller draws the demonstration label itself, for example
   * outside a button so the button's accessible name matches its visible text.
   */
  demonstrationLabel?: boolean;
  /** Extra classes for the <img>, for example a different crop on small screens. */
  imageClassName?: string;
  /** The frame's proportion. Product photographs keep the shared 4:5 unless a layout needs otherwise. */
  aspect?: string;
}

/**
 * Every catalogue photograph. The 4:5 box is reserved before the image loads,
 * so nothing shifts; off-screen images load lazily; the browser chooses format
 * and width from what the media resolver found.
 */
export function CatalogImage({
  image,
  alt,
  sizes,
  load = "lazy",
  compact = false,
  demonstrationLabel = true,
  imageClassName = "",
  aspect = "aspect-product",
}: CatalogImageProps) {
  if (image === null) return <MediaPlaceholder label={alt} compact={compact} />;

  if (load === "priority") {
    // Ask for the page's main image from the document head, ahead of scripts and
    // fonts, instead of waiting for the parser to reach it in the body. Only the
    // best format is hinted; browsers that cannot use it ignore the hint and fall
    // back to the <picture> element as normal.
    const [best] = image.sources;
    preload(image.src, {
      as: "image",
      fetchPriority: "high",
      ...(best === undefined
        ? {}
        : {
            imageSrcSet: best.srcSet,
            imageSizes: sizes,
            ...(best.type === null ? {} : { type: best.type }),
          }),
    });
  }

  const picture = (
    <picture className="block">
      {image.sources.map((source) => (
        <source
          key={source.srcSet}
          type={source.type ?? undefined}
          srcSet={source.srcSet}
          sizes={sizes}
        />
      ))}
      <img
        src={image.src}
        alt={alt}
        width={image.width ?? undefined}
        height={image.height ?? undefined}
        loading={load === "priority" || load === "eager" ? "eager" : "lazy"}
        fetchPriority={load === "priority" ? "high" : load === "low" ? "low" : undefined}
        // The main image is decoded with the page so it can paint before scripts run;
        // every other image is decoded off the main thread.
        decoding={load === "priority" ? "sync" : "async"}
        className={`block ${aspect} w-full bg-sand object-cover ${imageClassName}`}
      />
    </picture>
  );

  if (!image.demonstration || compact || !demonstrationLabel) return picture;

  // Licensed example imagery on a synthetic test product: never let it pass as a product photograph.
  return (
    <div className="relative">
      {picture}
      <DemonstrationLabel />
    </div>
  );
}

/** Required on every demonstration photograph large enough to read it (see Frontend/media/README.md). */
export function DemonstrationLabel() {
  return (
    <span className="pointer-events-none absolute bottom-2 left-2 rounded-xs bg-porcelain/90 px-1.5 py-0.5 text-[0.6875rem] leading-4 font-medium text-espresso">
      Demonstration image
    </span>
  );
}
