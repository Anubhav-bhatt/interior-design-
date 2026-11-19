import type { ReactNode } from "react";

import { formatMaterials, formatSize, labelFor } from "~/lib/catalog/format";
import type { ProductDetail, Variant } from "~/lib/catalog/types";
import type { SizeOption } from "~/lib/catalog/variants";

interface ProductSpecificationsProps {
  specifications: ProductDetail["specifications"];
  selected: Variant;
}

/**
 * Facts about the product, exactly as recorded in the catalogue. A row appears
 * only when the catalogue holds a value for it; nothing is inferred.
 */
export function ProductSpecifications({ specifications, selected }: ProductSpecificationsProps) {
  const size = formatSize(selected);
  const rows: [string, string][] = [
    ["Material", formatMaterials(specifications.materials)],
    [
      "Construction",
      specifications.construction === null ? "" : labelFor(specifications.construction),
    ],
    [
      "Pile height",
      specifications.pileHeightMm === null ? "" : `${specifications.pileHeightMm} mm`,
    ],
    ["Thickness", specifications.thicknessMm === null ? "" : `${specifications.thicknessMm} mm`],
    ["Shape", labelFor(selected.shape)],
    ["Dimensions", `${size.metric} (${size.imperial})`],
    ["Colour", selected.color.name],
    ["SKU", selected.sku],
  ];

  return (
    <Disclosure title="Specifications">
      <dl className="text-small">
        {rows
          .filter(([, value]) => value !== "")
          .map(([term, value]) => (
            <div
              key={term}
              className="grid grid-cols-[7.5rem_1fr] gap-4 border-t border-line py-2.5"
            >
              <dt className="text-muted">{term}</dt>
              <dd className="text-espresso">{value}</dd>
            </div>
          ))}
      </dl>
    </Disclosure>
  );
}

/**
 * Secondary information, one tap away: a native <details>, so it needs no
 * script and its contents stay in the page for search engines and find-in-page.
 */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-small font-medium text-espresso [&::-webkit-details-marker]:hidden">
        {title}
        <span
          aria-hidden="true"
          className="text-body leading-none text-muted transition-transform duration-300 group-open:rotate-45"
        >
          +
        </span>
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

/**
 * Every size this product is made in, in both unit systems. Collapsed by
 * default with a native <details>, so it is one tap away on a phone and needs
 * no script.
 */
export function SizeGuide({ sizes }: { sizes: readonly SizeOption[] }) {
  return (
    <Disclosure title="Size guide">
      <table className="w-full text-left text-small">
        <caption className="sr-only">Available sizes in centimetres and in feet and inches</caption>
        <thead>
          <tr className="text-muted">
            <th scope="col" className="py-2 pr-4 font-regular">
              Centimetres
            </th>
            <th scope="col" className="py-2 pr-4 font-regular">
              Feet and inches
            </th>
            <th scope="col" className="py-2 font-regular">
              Shape
            </th>
          </tr>
        </thead>
        <tbody>
          {sizes.map((size) => {
            const formatted = formatSize(size);
            return (
              <tr key={size.key} className="border-t border-line text-espresso">
                <td className="py-2 pr-4">{formatted.metric}</td>
                <td className="py-2 pr-4">{formatted.imperial}</td>
                <td className="py-2">{labelFor(size.shape)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-label text-muted">
        Sizes are width × length. Round pieces are given by diameter. Feet and inches are rounded to
        the nearest inch.
      </p>
    </Disclosure>
  );
}
