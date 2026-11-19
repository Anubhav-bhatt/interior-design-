import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router";

import { CatalogImage, DemonstrationLabel } from "~/components/catalog/CatalogImage";
import type { ResolvedImage } from "~/lib/catalog/types";

export interface GalleryItem {
  id: string;
  /** Null when no photograph exists; a labelled placeholder is shown. */
  image: ResolvedImage | null;
  alt: string;
}

interface ProductGalleryProps {
  items: GalleryItem[];
  productName: string;
}

/** About 55% of the page beside the product details from tablet width, full width on phones. */
const MAIN_SIZES = "(min-width: 48rem) 55vw, 100vw";

const controlClass =
  "inline-flex h-10 min-w-11 items-center justify-center rounded-xs border border-line-dark px-4 text-small font-medium text-porcelain transition-colors hover:border-porcelain hover:bg-charcoal aria-pressed:border-brass aria-pressed:text-brass";

/**
 * The product's photographs.
 *
 * Built on platform behaviour rather than a carousel library: the images sit in
 * a native scroll-snap strip (so touch swiping needs no script), thumbnails are
 * anchor links to each image (so they work without JavaScript), and the
 * enlarged view is a native modal <dialog> (which traps focus, closes on
 * Escape and returns focus to the image that opened it).
 *
 * The high-resolution file is requested only when the enlarged view opens.
 */
export function ProductGallery({ items, productName }: ProductGalleryProps) {
  const [index, setIndex] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const [magnified, setMagnified] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const count = items.length;
  const current = items[index] ?? items[0];
  if (current === undefined) return null;

  function show(next: number): void {
    const target = (next + count) % count;
    setIndex(target);
    setMagnified(false);
    const element = strip.current;
    if (element !== null) element.scrollTo({ left: target * element.clientWidth });
  }

  /** Keeps the selected thumbnail in step when the customer swipes the strip. */
  function syncFromScroll(): void {
    const element = strip.current;
    if (element === null || element.clientWidth === 0) return;
    const visible = Math.round(element.scrollLeft / element.clientWidth);
    if (visible !== index && visible >= 0 && visible < count) setIndex(visible);
  }

  function onArrowKeys(event: KeyboardEvent): void {
    if (count < 2) return;
    if (event.key === "ArrowRight") show(index + 1);
    else if (event.key === "ArrowLeft") show(index - 1);
    else if (event.key === "Home") show(0);
    else if (event.key === "End") show(count - 1);
    else return;
    event.preventDefault();
  }

  function enlarge(): void {
    setEnlarged(true);
    dialog.current?.showModal();
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`${productName}: images`}
      onKeyDown={onArrowKeys}
      className={
        count > 1 ? "md:grid md:grid-cols-[4rem_minmax(0,1fr)] md:items-start md:gap-4" : undefined
      }
    >
      <div
        className={`relative overflow-hidden bg-sand md:rounded-xs ${count > 1 ? "md:col-start-2" : ""}`}
      >
        <div
          ref={strip}
          onScroll={syncFromScroll}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        >
          {items.map((item, position) => (
            <div
              key={item.id}
              id={`image-${position + 1}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`${position + 1} of ${count}`}
              aria-hidden={position !== index}
              className="w-full shrink-0 snap-start"
            >
              {item.image === null ? (
                <CatalogImage image={null} alt={item.alt} sizes={MAIN_SIZES} />
              ) : (
                // The button holds only the image, so its name ("Enlarge image 1 of 2") is all it shows;
                // the demonstration label sits on top of it and ignores the pointer.
                <div className="relative">
                  <button
                    type="button"
                    onClick={enlarge}
                    tabIndex={position === index ? 0 : -1}
                    aria-label={`Enlarge image ${position + 1} of ${count}`}
                    className="block w-full cursor-zoom-in focus-visible:-outline-offset-4"
                  >
                    <CatalogImage
                      image={item.image}
                      alt={item.alt}
                      sizes={MAIN_SIZES}
                      load={position === 0 ? "priority" : "lazy"}
                      demonstrationLabel={false}
                      // On phones: square at most, and never taller than 44% of the screen, so the
                      // name, price and choices follow soon even on short screens. 4:5 from tablet up.
                      imageClassName="max-md:aspect-square max-md:max-h-[44svh]"
                    />
                  </button>
                  {item.image.demonstration ? <DemonstrationLabel /> : null}
                </div>
              )}
            </div>
          ))}
        </div>

        {count > 1 ? (
          // Position dots for phones, where the thumbnails are not shown; swiping changes the image.
          <p
            aria-hidden="true"
            className="absolute right-0 bottom-2.5 left-0 flex justify-center gap-1.5 md:hidden"
          >
            {items.map((item, position) => (
              <span
                key={item.id}
                className={`size-1.5 rounded-full ${position === index ? "bg-espresso" : "bg-espresso/25"}`}
              />
            ))}
          </p>
        ) : null}
      </div>

      {current.image?.credit ? (
        <p
          className={`mt-2 px-gutter text-label text-muted md:px-0 ${count > 1 ? "md:col-start-2" : ""}`}
        >
          {current.image.demonstration ? "Demonstration image, not this product. " : null}
          Photograph: {current.image.credit.creator},{" "}
          <a
            href={current.image.credit.licenseUrl}
            rel="license noopener"
            className="underline underline-offset-2 hover:text-espresso"
          >
            {current.image.credit.license}
          </a>
          .{" "}
          <Link
            to={`/image-credits#${current.image.credit.anchor}`}
            className="underline underline-offset-2 hover:text-espresso"
          >
            Image credits
          </Link>
        </p>
      ) : null}

      {count > 1 ? (
        <ul className="hidden md:col-start-1 md:row-start-1 md:flex md:flex-col md:gap-2">
          {items.map((item, position) => (
            <li key={item.id} className="w-full">
              <a
                href={`#image-${position + 1}`}
                onClick={(event) => {
                  event.preventDefault();
                  show(position);
                }}
                aria-label={`Show image ${position + 1} of ${count}`}
                aria-current={position === index ? "true" : undefined}
                className="block overflow-hidden rounded-xs border border-transparent opacity-60 transition-[opacity,border-color] duration-300 hover:opacity-100 aria-[current=true]:border-espresso aria-[current=true]:opacity-100"
              >
                <CatalogImage image={item.image} alt="" sizes="5rem" load="low" compact />
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <dialog
        ref={dialog}
        aria-label={`${productName}: enlarged image ${index + 1} of ${count}`}
        onClose={() => {
          setEnlarged(false);
          setMagnified(false);
        }}
        className="surface-dark m-0 h-dvh max-h-none w-screen max-w-none flex-col p-0 opacity-100 transition-opacity duration-300 backdrop:bg-espresso/60 open:flex starting:open:opacity-0"
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line-dark px-gutter">
          <p className="text-small text-sand tabular-nums" aria-live="polite">
            Image {index + 1} of {count}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={magnified}
              onClick={() => {
                setMagnified((value) => !value);
              }}
              className={controlClass}
            >
              {magnified ? "Fit to screen" : "Zoom in"}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              className={controlClass}
            >
              Close
            </button>
          </div>
        </div>

        <div className={`min-h-0 flex-1 ${magnified ? "overflow-auto" : "overflow-hidden"}`}>
          {enlarged && current.image !== null ? (
            // A pointer shortcut only; the "Zoom in" button above is the accessible control.
            <img
              src={current.image.zoomSrc}
              alt={current.alt}
              onClick={() => {
                setMagnified((value) => !value);
              }}
              className={
                magnified
                  ? "w-[200%] max-w-none cursor-zoom-out"
                  : "h-full w-full cursor-zoom-in object-contain"
              }
            />
          ) : null}
        </div>

        {count > 1 ? (
          <div className="flex shrink-0 justify-between gap-4 border-t border-line-dark px-gutter py-3">
            <button
              type="button"
              onClick={() => {
                show(index - 1);
              }}
              className={controlClass}
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => {
                show(index + 1);
              }}
              className={controlClass}
            >
              Next
            </button>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
