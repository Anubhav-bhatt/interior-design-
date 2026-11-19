import { useEffect, useRef } from "react";
import { Link, useFetcher } from "react-router";

import { openBagOnClick } from "~/components/cart/BagDrawer";
import { CheckIcon } from "~/components/icons/Icons";
import type { AddToBagResult } from "~/lib/cart/types";
import type { Availability } from "~/lib/catalog/types";

/** Why a piece cannot be added, on the button itself. */
const DISABLED_LABEL: Record<Exclude<Availability, "in_stock">, string> = {
  out_of_stock: "Sold out",
  unavailable: "Currently unavailable",
};

/** 128 random bits, without needing a secure context (unlike crypto.randomUUID). */
function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Add to bag, for the selected variant.
 *
 * A form posting the SKU to this page, so it works before JavaScript loads.
 * No price is sent: the server looks it up. Each intended add carries one
 * request key, so a double click or a retried request is counted once, and
 * further presses are ignored while the request is in flight.
 *
 * The confirmation is text beside the button, with a way to see the bag; the
 * customer stays on the product with their selection as it was.
 */
export function AddToBag({
  sku,
  availability,
  documentResult,
}: {
  sku: string;
  availability: Availability;
  /** The result when the form was sent without JavaScript and the page re-rendered. */
  documentResult: AddToBagResult | undefined;
}) {
  const fetcher = useFetcher<AddToBagResult>();
  const keyInput = useRef<HTMLInputElement>(null);
  const requestKey = useRef<string | null>(null);
  const busy = fetcher.state !== "idle";

  // An answer ends the attempt: the next press is a new intention with a new key.
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data !== undefined) requestKey.current = null;
  }, [fetcher.state, fetcher.data]);

  // A result belongs to the variant it was for; choosing another size clears it.
  const latest = fetcher.data ?? documentResult;
  const result = !busy && latest?.sku === sku ? latest : undefined;

  // On a small screen the line under the button may be just out of sight: bring it into view.
  // Nothing moves when it is already visible, and focus stays where the customer left it.
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data !== undefined) {
      outcome.current?.scrollIntoView({ block: "nearest" });
    }
  }, [fetcher.state, fetcher.data]);

  return (
    // Full width on phones; on wider screens a comfortable, not oversized, button.
    <div className="md:max-w-[22rem]">
      <fetcher.Form
        method="post"
        onSubmit={(event) => {
          // Already on its way: a second press does nothing.
          if (busy) {
            event.preventDefault();
            return;
          }
          requestKey.current ??= newRequestKey();
          if (keyInput.current !== null) keyInput.current.value = requestKey.current;
        }}
      >
        <input type="hidden" name="sku" value={sku} />
        <input ref={keyInput} type="hidden" name="requestKey" defaultValue="" />
        <button
          type="submit"
          // While the request is in flight the button stays focusable (a disabled button would
          // drop keyboard focus onto the page), so it is marked busy rather than disabled.
          disabled={availability !== "in_stock"}
          aria-disabled={busy ? true : undefined}
          aria-busy={busy}
          data-testid="add-to-bag"
          className="inline-flex h-12 w-full items-center justify-center rounded-xs bg-espresso px-6 text-small font-medium text-porcelain transition-colors hover:bg-oxblood disabled:bg-sand disabled:text-muted aria-busy:bg-espresso aria-busy:text-porcelain aria-busy:opacity-80"
        >
          {availability !== "in_stock"
            ? DISABLED_LABEL[availability]
            : busy
              ? "Adding…"
              : "Add to bag"}
        </button>
      </fetcher.Form>

      {/* One line is always reserved, so the confirmation never moves the page. */}
      <div
        ref={outcome}
        className="mt-2.5 min-h-6 scroll-mb-4 text-small"
        data-testid="add-to-bag-result"
      >
        <p role="status" className="flex items-center gap-2 text-espresso">
          {result?.ok === true ? (
            <>
              <CheckIcon className="size-4 text-sage" />
              <span>{result.message}</span>
              <Link
                to="/cart"
                onClick={openBagOnClick}
                className="font-medium underline underline-offset-4 hover:text-oxblood"
              >
                View bag
              </Link>
            </>
          ) : null}
        </p>
        {result?.ok === false ? (
          <p role="alert" className="text-alert">
            {result.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
