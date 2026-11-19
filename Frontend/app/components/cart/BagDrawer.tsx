import { useEffect, useRef, type MouseEvent } from "react";
import { Link, useFetcher, useLocation, useRouteLoaderData } from "react-router";

import { CloseIcon } from "~/components/icons/Icons";
import type { loader as rootLoader } from "~/root";
import type { loader as cartLoader } from "~/routes/cart";

import { BagEmpty, BagLines, BagSummary } from "./BagLines";

const OPEN_EVENT = "bag:open";
const FETCHER_KEY = "bag";

/**
 * For links to /cart: opens the drawer instead of leaving the page. Before
 * JavaScript loads, or with a modifier key, the link simply goes to /cart.
 */
export function openBagOnClick(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: event.currentTarget }));
}

/**
 * How many pieces are in the bag. The count comes from a small cookie read by
 * the root loader, so no page asks the cart API just to draw the header; once
 * the bag itself has been loaded (the drawer, or the /cart page), that fresher
 * figure is used.
 */
export function useBagCount(): number {
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const page = useRouteLoaderData<typeof cartLoader>("routes/cart");
  const drawer = useFetcher<typeof cartLoader>({ key: FETCHER_KEY });
  return page?.bag?.count ?? drawer.data?.bag?.count ?? root?.bagCount ?? 0;
}

/**
 * The bag, in a panel that slides over the right edge of the page: about 420px
 * wide on larger screens, the full width of a phone.
 *
 * A modal <dialog>: the browser keeps focus inside it and closes it on Escape;
 * focus then returns to whatever opened it. It loads the bag each time it opens, so
 * prices and availability are current.
 */
export function BagDrawer() {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const fetcher = useFetcher<typeof cartLoader>({ key: FETCHER_KEY });
  const { load } = fetcher;
  const { pathname, search } = useLocation();
  const count = useBagCount();

  useEffect(() => {
    const open = (event: Event): void => {
      const dialog = ref.current;
      if (dialog === null || dialog.open) return;
      const from = event instanceof CustomEvent ? (event.detail as unknown) : null;
      opener.current = from instanceof HTMLElement ? from : null;
      void load("/cart");
      dialog.showModal();
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => {
      window.removeEventListener(OPEN_EVENT, open);
    };
  }, [load]);

  // Following a link out of the drawer closes it.
  useEffect(() => {
    if (ref.current?.open) ref.current.close();
  }, [pathname, search]);

  const close = (): void => {
    ref.current?.close();
  };
  const data = fetcher.data;
  const bag = data?.bag ?? null;

  return (
    <dialog
      ref={ref}
      id="site-bag"
      aria-labelledby="site-bag-title"
      // Focus goes back to the control that opened the bag. Browsers do this for a control that
      // had focus, but Safari does not focus a link when it is clicked, so it is done here.
      onClose={() => {
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
        opener.current = null;
      }}
      // A click on the dimmed page behind the panel lands on the dialog itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(26.25rem,100vw)] max-w-none flex-col bg-porcelain p-0 text-espresso shadow-[0_0_40px_rgb(37_33_31/0.12)] transition-[translate,opacity,display,overlay] transition-discrete duration-300 backdrop:bg-espresso/25 open:flex starting:open:translate-x-4 starting:open:opacity-0"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2.5 pl-5 md:h-16">
        <h2 id="site-bag-title" className="text-body font-medium">
          Your bag
          {count > 0 ? <span className="font-regular text-muted"> ({count})</span> : null}
        </h2>
        <button
          type="button"
          onClick={close}
          aria-label="Close bag"
          className="inline-flex size-11 items-center justify-center rounded-xs transition-colors hover:bg-sand/60"
        >
          <CloseIcon />
        </button>
      </div>

      {data === undefined ? (
        count === 0 ? (
          <div className="px-5">
            <BagEmpty onNavigate={close} />
          </div>
        ) : (
          <p role="status" className="px-5 py-8 text-small text-muted">
            Loading your bag…
          </p>
        )
      ) : bag === null ? (
        <p role="alert" className="px-5 py-8 text-small text-espresso">
          Your bag is temporarily unavailable. Please try again in a moment.
        </p>
      ) : bag.lines.length === 0 ? (
        <div className="px-5">
          <BagEmpty onNavigate={close} />
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
            <BagLines bag={bag} density="drawer" onNavigate={close} />
          </div>
          <div className="shrink-0 border-t border-line px-5 pt-4 pb-5">
            <BagSummary bag={bag} />
            <Link
              to="/cart"
              onClick={close}
              className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-xs bg-espresso px-6 text-small font-medium text-porcelain transition-colors hover:bg-oxblood"
            >
              View bag
            </Link>
          </div>
        </>
      )}
    </dialog>
  );
}
