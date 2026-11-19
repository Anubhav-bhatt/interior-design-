import { data, Link, useActionData, useLoaderData } from "react-router";

import { BagEmpty, BagLines, BagSummary } from "~/components/cart/BagLines";
import {
  AccountUnavailableError,
  accountHeaders,
  assertSameOrigin,
  formText,
  privateRouteHeaders,
} from "~/lib/account/api.server";
import { accountMeta } from "~/lib/account/meta";
import { freshBagCount } from "~/lib/cart/bag-context.server";
import { changeBag, loadBag } from "~/lib/cart/bag.server";
import { itemCount, type Bag, type BagActionResult } from "~/lib/cart/types";

import type { Route } from "./+types/cart";

// The bag is private: never cached, never indexed.
export const meta: Route.MetaFunction = () => accountMeta("Your bag");
export const headers: Route.HeadersFunction = privateRouteHeaders;

/**
 * The bag, with today's prices and availability. Also what the header's
 * drawer loads. An outage is reported as data, not thrown, so the drawer can
 * say so without replacing the page behind it.
 */
export async function loader({ request }: Route.LoaderArgs) {
  try {
    const { bag, setCookies } = await loadBag(request);
    return data<{ bag: Bag | null }>({ bag }, { headers: accountHeaders(setCookies) });
  } catch (error) {
    if (!(error instanceof AccountUnavailableError)) throw error;
    return data<{ bag: Bag | null }>({ bag: null }, { status: 503, headers: accountHeaders() });
  }
}

/** Changes a quantity or removes a line. Only the line and the quantity are read from the form. */
export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const intent = formText(form, "intent", 16);
  const itemId = formText(form, "itemId", 36);

  if (intent !== "update" && intent !== "remove") {
    return data<BagActionResult>(
      { ok: false, message: "Your bag could not be updated. Please try again.", itemId: null },
      { status: 400, headers: accountHeaders() },
    );
  }
  const { result, status, setCookies, count } = await changeBag(
    request,
    intent === "update"
      ? { intent, itemId, quantity: Number(formText(form, "quantity", 4)) }
      : { intent, itemId },
  );
  // For a form sent without JavaScript: the header drawn by this same request shows the new count.
  if (count !== null) context.set(freshBagCount, count);
  return data<BagActionResult>(result, { status, headers: accountHeaders(setCookies) });
}

export default function Cart() {
  const { bag } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();

  return (
    <div className="shell pt-6 pb-section md:pt-10">
      <div className="flex items-baseline justify-between gap-x-6">
        <h1 className="font-serif text-title text-espresso">Your bag</h1>
        {bag !== null && bag.count > 0 ? (
          <p className="text-small text-muted">{itemCount(bag.count)}</p>
        ) : null}
      </div>

      {bag === null ? (
        <p
          role="alert"
          className="mt-6 rounded-xs border-l-2 border-oxblood bg-paper px-3.5 py-2.5 text-small text-espresso"
        >
          Your bag is temporarily unavailable. Nothing has been lost; please try again in a moment.
        </p>
      ) : bag.lines.length === 0 ? (
        <div className="mt-6 border-y border-line">
          <BagEmpty />
        </div>
      ) : (
        <div className="mt-4 grid items-start gap-x-16 gap-y-6 md:mt-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="border-y border-line">
            <BagLines bag={bag} density="page" result={result} />
          </div>
          <section
            aria-label="Summary"
            className="rounded-xs bg-paper p-5 lg:sticky lg:top-[calc(var(--spacing-header)+1.5rem)]"
          >
            <BagSummary bag={bag} />
            <p className="mt-4 border-t border-line pt-4 text-small text-espresso">
              Online checkout is not open yet.
            </p>
            <p className="mt-3 text-small">
              <Link
                to="/shop"
                className="font-medium text-espresso underline underline-offset-4 hover:text-oxblood"
              >
                Continue shopping
              </Link>
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
