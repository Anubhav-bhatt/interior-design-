import { useId } from "react";

/**
 * Shown wherever a product has no photograph yet (or its image cannot be
 * resolved). Deliberately abstract and labelled, so it can never be mistaken
 * for a picture of the product. Same proportions as a real photograph, so
 * nothing moves when photography arrives.
 */
export function MediaPlaceholder({ label, compact = false }: { label: string; compact?: boolean }) {
  const patternId = useId();

  return (
    <div
      role="img"
      aria-label={`Image to follow: ${label}`}
      className="relative aspect-product w-full overflow-hidden bg-sand"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 500"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <pattern id={patternId} width="400" height="12" patternUnits="userSpaceOnUse">
            <line x1="0" y1="6" x2="400" y2="6" className="stroke-espresso" opacity="0.06" />
          </pattern>
        </defs>
        <rect x="76" y="96" width="248" height="308" className="fill-paper" opacity="0.6" />
        <rect x="76" y="96" width="248" height="308" fill={`url(#${patternId})`} />
        <rect x="76" y="96" width="248" height="308" fill="none" className="stroke-line" />
        <rect
          x="90"
          y="110"
          width="220"
          height="280"
          fill="none"
          className="stroke-brass"
          opacity="0.7"
        />
      </svg>
      {compact ? null : (
        <span
          aria-hidden="true"
          className="absolute bottom-3 left-3 text-label text-muted uppercase"
        >
          Image to follow
        </span>
      )}
    </div>
  );
}
