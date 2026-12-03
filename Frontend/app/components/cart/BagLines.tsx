import { Link, useFetcher } from "react-router";

import { CatalogImage } from "~/components/catalog/CatalogImage";
import { MinusIcon, PlusIcon } from "~/components/icons/Icons";
import { ActionLink } from "~/components/ui/ActionLink";
import { itemCount, type Bag, type BagActionResult, type BagLine } from "~/lib/cart/types";

/*
 * The bag's contents, shared by the drawer and the /cart page so both always
 * agree. Every control is a form posting to /cart: it works before JavaScript
 * loads, and with it the page stays where it is while the change is saved.
 */

type Density = "drawer" | "page";

const stepClass =
  "inline-flex size-10 items-center justify-center text-espresso transition-colors hover:bg-sand/60 disabled:text-taupe disabled:hover:bg-transparent";

function Line({
  line,
  density,
  result,
  onNavigate,
}: {
  line: BagLine;
  density: Density;
  result: BagActionResult | undefined;
  onNavigate: (() => void) | undefined;
}) {
  const fetcher = useFetcher<BagActionResult>();
  const pending = fetcher.state === "idle" ? undefined : fetcher.formData;
  const removing = pending?.get("intent") === "remove";
  // Show the quantity asked for straight away; the saved bag replaces it a moment later.
  const quantity =
    pending?.get("intent") === "update" ? Number(pending.get("quantity")) : line.quantity;
  const outcome =
    pending === undefined
      ? (fetcher.data ?? (result?.itemId === line.id ? result : undefined))
      : undefined;
  const problem = outcome !== undefined && !outcome.ok ? outcome.message : null;

  // Under the page's h1, or under the drawer's own h2.
  const Name = density === "page" ? "h2" : "h3";
  return (
    <li
      aria-busy={pending !== undefined}
      className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-4 transition-opacity ${removing ? "opacity-40" : ""}`}
    >
      {/* The name beside it is the link customers and assistive technology use. */}
      <Link
        to={line.href}
        onClick={onNavigate}
        tabIndex={-1}
        aria-hidden="true"
        className={density === "page" ? "block w-18 md:w-24" : "block w-18"}
      >
        <CatalogImage image={line.image} alt="" sizes="96px" compact />
      </Link>

      <div className="flex min-w-0 flex-col">
        <div className="flex items-start justify-between gap-x-4">
          <Name className="text-small font-medium text-espresso">
            <Link
              to={line.href}
              onClick={onNavigate}
              className="underline-offset-4 hover:underline"
            >
              {line.name}
            </Link>
          </Name>
          <p
            className={`shrink-0 text-small font-medium tabular-nums ${pending === undefined ? "text-espresso" : "text-muted"}`}
          >
            {line.lineTotalText ?? <span className="sr-only">Not available</span>}
          </p>
        </div>
        <p className="mt-0.5 text-label text-muted">
          {line.detail}
          {line.quantity > 1 && line.canBuy ? ` · ${line.unitPriceText} each` : null}
        </p>
        {line.note === null ? null : (
          <p className="mt-1 text-label font-medium text-oxblood">{line.note}</p>
        )}

        <div className="mt-auto flex items-center justify-between gap-x-3 pt-2">
          {line.oneOfAKind ? (
            <p className="text-label text-muted">One of a kind</p>
          ) : line.canBuy ? (
            <fetcher.Form
              method="post"
              action="/cart"
              className="inline-flex h-10 items-center rounded-xs border border-line"
            >
              <input type="hidden" name="intent" value="update" />
              <input type="hidden" name="itemId" value={line.id} />
              <button
                type="submit"
                name="quantity"
                value={quantity - 1}
                disabled={quantity <= 1}
                aria-label={`Decrease quantity of ${line.name}`}
                className={stepClass}
              >
                <MinusIcon />
              </button>
              <span className="min-w-7 text-center text-small tabular-nums">
                <span className="sr-only">Quantity </span>
                {quantity}
              </span>
              <button
                type="submit"
                name="quantity"
                value={quantity + 1}
                disabled={quantity >= line.maxQuantity}
                aria-label={`Increase quantity of ${line.name}`}
                className={stepClass}
              >
                <PlusIcon />
              </button>
            </fetcher.Form>
          ) : (
            <span />
          )}
          <fetcher.Form method="post" action="/cart">
            <input type="hidden" name="intent" value="remove" />
            <input type="hidden" name="itemId" value={line.id} />
            <button
              type="submit"
              aria-label={`Remove ${line.name} from your bag`}
              className="-mr-2 inline-flex h-10 items-center px-2 text-label text-muted underline underline-offset-4 transition-colors hover:text-oxblood"
            >
              Remove
            </button>
          </fetcher.Form>
        </div>
        {problem === null ? null : (
          <p role="alert" className="mt-1 text-label text-alert">
            {problem}
          </p>
        )}
      </div>
    </li>
  );
}

export function BagLines({
  bag,
  density,
  result,
  onNavigate,
}: {
  bag: Bag;
  density: Density;
  /** The outcome of a form sent without JavaScript, shown beside its line. */
  result?: BagActionResult | undefined;
  /** Called when a link in the list is followed, so the drawer can close. */
  onNavigate?: () => void;
}) {
  return (
    <ul aria-label="Items in your bag" className="divide-y divide-line">
      {bag.lines.map((line) => (
        <Line key={line.id} line={line} density={density} result={result} onNavigate={onNavigate} />
      ))}
    </ul>
  );
}

/**
 * The subtotal and what it does and does not include. There is no checkout
 * yet, so there is no button that pretends otherwise.
 */
export function BagSummary({ bag }: { bag: Bag }) {
  return (
    <div>
      <p className="flex items-baseline justify-between gap-x-4">
        <span className="text-small text-espresso">Subtotal</span>
        <span
          className="text-heading font-medium text-espresso tabular-nums"
          data-testid="subtotal"
        >
          {bag.subtotalText}
        </span>
      </p>
      {/* Read out when the bag changes, so a change of quantity is heard as well as seen. */}
      <p role="status" className="sr-only">
        {itemCount(bag.count)} in your bag. Subtotal {bag.subtotalText}.
      </p>
      <p className="mt-1.5 text-label text-muted">
        Delivery and taxes are not included.{" "}
        {bag.hasIssues ? "Unavailable pieces are left out. " : null}
        Pieces are not reserved until you buy.
      </p>
      {bag.demonstration ? (
        <p className="mt-1 text-label text-muted">
          Demonstration pieces and images: nothing here is for sale.{" "}
          <Link to="/image-credits" className="underline underline-offset-4 hover:text-espresso">
            Image credits
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export function BagEmpty({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="py-14 text-center">
      <p className="font-serif text-heading text-espresso">Your bag is empty.</p>
      <ActionLink to="/shop" onClick={onNavigate} className="mt-5">
        Explore the shop
      </ActionLink>
    </div>
  );
}
