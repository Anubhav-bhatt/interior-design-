import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";

import { openBagOnClick, useBagCount } from "~/components/cart/BagDrawer";
import { AccountIcon, BagIcon, CloseIcon, SearchIcon } from "~/components/icons/Icons";
import { itemCount } from "~/lib/cart/types";
import { isShopPath, primaryNavigation, shopNavigation, site } from "~/lib/site";

import { VIEW_TRANSITION } from "~/components/studio/transitions";

import { SearchPanel } from "./SearchPanel";

const navLinkClass =
  "relative inline-flex h-16 items-center text-small font-medium transition-opacity duration-300 hover:opacity-60 aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-[1.375rem] aria-[current=page]:after:h-px aria-[current=page]:after:bg-current";

const iconButtonClass =
  "inline-flex size-11 items-center justify-center rounded-xs transition-opacity duration-300 hover:opacity-60";

/** True once the homepage's opening photograph has scrolled out from under the header. */
function useScrolledPastHero(active: boolean): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!active) return;
    const sentinel = document.getElementById("hero-sentinel");
    if (sentinel === null) return;
    const header = document.querySelector<HTMLElement>(".site-header");
    const height = header?.offsetHeight ?? 64;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry !== undefined)
          setScrolled(!entry.isIntersecting && entry.boundingClientRect.top < height);
      },
      { rootMargin: `-${height}px 0px 0px 0px` },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [active]);

  return active && scrolled;
}

/**
 * One slim row. The studio's wordmark on the left; its four destinations on
 * the right, then, after a hairline, the shop as a quieter secondary link.
 * Search, account and bag appear on the shop's own pages, and the bag
 * anywhere once something is in it. 56px tall on phones, 64px from 768px.
 *
 * On the homepage the header lies over the opening photograph in ivory and
 * becomes solid once the photograph has scrolled away (see app.css). Without
 * JavaScript it is solid throughout, so it is always legible.
 *
 * Below 768px the destinations move into a drawer. The drawer and the search
 * panel are native popovers: they open, close on Escape or an outside click,
 * and keep their links working even before (or without) JavaScript.
 */
export function SiteHeader() {
  const menuRef = useRef<HTMLElement>(null);
  const closeMenu = (): void => {
    if (menuRef.current?.matches(":popover-open")) menuRef.current.hidePopover();
  };
  const bagCount = useBagCount();
  const { pathname } = useLocation();
  const onShop = isShopPath(pathname);
  const onBagPage = pathname === "/cart";
  const scrolled = useScrolledPastHero(pathname === "/");
  const showBag = onShop || bagCount > 0;

  const bagLink = (
    <Link
      to="/cart"
      // On the bag page itself there is nothing to open: it is simply the current page.
      onClick={onBagPage ? undefined : openBagOnClick}
      aria-current={onBagPage ? "page" : undefined}
      aria-label={bagCount === 0 ? "Bag, empty" : `Bag, ${itemCount(bagCount)}`}
      data-testid="bag-link"
      className={`${iconButtonClass} relative`}
    >
      <BagIcon />
      {bagCount > 0 ? (
        <span
          aria-hidden="true"
          data-testid="bag-count"
          className="absolute top-1.5 left-[calc(50%+0.4rem)] text-[0.6875rem] leading-4 font-medium tabular-nums"
        >
          {bagCount > 99 ? "99+" : bagCount}
        </span>
      ) : null}
    </Link>
  );

  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="site-header sticky top-0 z-20 border-b border-line bg-ivory text-graphite transition-[background-color,color,border-color] duration-500 ease-quiet"
    >
      <div
        className={`${onShop ? "shell" : "shell-wide"} flex h-14 items-center justify-between gap-3 md:h-16 md:gap-6`}
      >
        <Link
          to="/"
          aria-label={`${site.name} — home`}
          className="inline-flex h-11 shrink-0 items-center text-small font-medium tracking-[0.16em] whitespace-nowrap uppercase min-[380px]:tracking-wordmark"
        >
          {site.wordmark}
        </Link>

        <div className="flex items-center">
          <nav aria-label="Primary" className="hidden md:block">
            <ul className="flex items-center gap-8 lg:gap-10">
              {primaryNavigation.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} {...VIEW_TRANSITION} className={navLinkClass}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
              <li aria-hidden="true" className="h-4 w-px bg-current opacity-25" />
              <li>
                <NavLink
                  to={shopNavigation[0]?.to ?? "/shop"}
                  className={`${navLinkClass} font-regular opacity-70 hover:opacity-100`}
                >
                  {shopNavigation[0]?.label ?? "Shop"}
                </NavLink>
              </li>
            </ul>
          </nav>

          {onShop ? (
            <div className="flex items-center md:ml-6">
              <button
                type="button"
                popoverTarget="site-search"
                aria-label="Search"
                className={iconButtonClass}
              >
                <SearchIcon />
              </button>
              {/* A plain link: no page waits on a session lookup to draw the header. */}
              <Link
                to="/account"
                aria-label="Account"
                className={`${iconButtonClass} max-md:hidden`}
              >
                <AccountIcon />
              </Link>
              {bagLink}
            </div>
          ) : showBag ? (
            <div className="flex items-center md:ml-6">{bagLink}</div>
          ) : null}

          <button
            type="button"
            popoverTarget="site-menu"
            className="-mr-2 inline-flex h-11 items-center px-2 text-small font-medium md:hidden"
          >
            Menu
          </button>
        </div>
      </div>

      <nav
        ref={menuRef}
        id="site-menu"
        popover="auto"
        aria-label="Primary"
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(24rem,100vw)] flex-col bg-ivory p-0 text-graphite transition-[translate,opacity,display,overlay] transition-discrete duration-400 ease-cinema backdrop:bg-graphite/30 not-open:translate-x-6 not-open:opacity-0 open:flex starting:open:translate-x-6 starting:open:opacity-0"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2.5 pl-gutter">
          <span className="text-small font-medium tracking-wordmark uppercase">
            {site.wordmark}
          </span>
          <button
            type="button"
            popoverTarget="site-menu"
            popoverTargetAction="hide"
            aria-label="Close menu"
            autoFocus
            className={iconButtonClass}
          >
            <CloseIcon />
          </button>
        </div>

        <ul className="px-gutter pt-4">
          {primaryNavigation.map((item) => (
            <li key={item.to} className="border-b border-line">
              <NavLink
                to={item.to}
                onClick={closeMenu}
                className="flex min-h-15 items-center font-serif text-h3 font-light transition-colors hover:text-olive aria-[current=page]:text-olive"
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <ul className="px-gutter pt-6">
          {shopNavigation.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                onClick={closeMenu}
                className="flex min-h-11 items-center text-body transition-colors hover:text-olive aria-[current=page]:text-olive"
              >
                {item.label}
              </NavLink>
            </li>
          ))}
          {onShop ? (
            <li>
              <button
                type="button"
                popoverTarget="site-search"
                className="flex min-h-11 w-full items-center gap-3 text-left text-body transition-colors hover:text-olive"
              >
                <SearchIcon className="size-4" />
                Search
              </button>
            </li>
          ) : null}
          <li>
            <NavLink
              to="/account"
              onClick={closeMenu}
              className="flex min-h-11 items-center gap-3 text-body transition-colors hover:text-olive aria-[current=page]:text-olive"
            >
              Account
            </NavLink>
          </li>
        </ul>

        <div className="mt-auto space-y-3 px-gutter pb-8">
          <Link
            to="/contact"
            onClick={closeMenu}
            className="flex min-h-12 items-center justify-center bg-graphite px-5 text-small font-medium text-ivory transition-colors hover:bg-olive"
          >
            Discuss a project
          </Link>
          <p className="text-small text-mist">
            <Link
              to="/image-credits"
              onClick={closeMenu}
              className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
            >
              Image credits
            </Link>
          </p>
        </div>
      </nav>

      {onShop ? <SearchPanel /> : null}
    </header>
  );
}
