/**
 * Said once on every page that shows demonstration pieces, instead of a badge
 * on every picture. Nothing so shown is stock, and nothing can be bought.
 */
export function DemonstrationNotice({ className = "" }: { className?: string }) {
  return (
    <p
      className={`max-w-[68ch] text-label text-muted ${className}`}
      data-testid="demonstration-notice"
    >
      <span className="meta mr-2 text-olive">Demonstration</span>
      These pieces are illustrations, shown in computer-generated images. Names, prices and
      availability are examples; nothing here is stocked or for sale.
    </p>
  );
}
