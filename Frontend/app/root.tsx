import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/newsreader/wght.css";
import manropeLatin from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url";
import newsreaderLatin from "@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2?url";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  data,
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { BagDrawer } from "~/components/cart/BagDrawer";
import { NavigationProgress } from "~/components/layout/NavigationProgress";
import { SiteFooter } from "~/components/layout/SiteFooter";
import { SiteHeader } from "~/components/layout/SiteHeader";
import { ActionLink } from "~/components/ui/ActionLink";
import { AccountUnavailableError, mayHaveBag, pageHeaders } from "~/lib/account/api.server";
import { freshBagCount } from "~/lib/cart/bag-context.server";
import { bagCountCookie, loadBag } from "~/lib/cart/bag.server";
import { assertBusinessProfile } from "~/lib/business/profile.server";
import { getServerConfig } from "~/lib/config.server";
import { site } from "~/lib/site";

import type { Route } from "./+types/root";
import "./styles/app.css";

// Fonts are self-hosted. The two Latin files used above the fold are preloaded;
// other subsets load only if a page uses their characters (e.g. ₹ in Latin Extended).
export const links: Route.LinksFunction = () => [
  { rel: "preload", href: manropeLatin, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
  {
    rel: "preload",
    href: newsreaderLatin,
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

/**
 * What every page needs: the site's public origin (for canonical URLs; server
 * configuration wins over the request) and how many pieces are in the bag.
 *
 * The count is read from a small cookie the cart API keeps up to date, so
 * drawing the header never costs a request to the API. Only a browser that
 * holds a session or a guest bag but no count (signed in before the bag
 * existed, say) is looked up once; the answer sets the cookie for next time.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  // Every page states facts from the business profile: refuse to render a wrong one.
  assertBusinessProfile();
  const origin = getServerConfig().siteUrl ?? new URL(request.url).origin;
  // A change made by this same request (a form sent without JavaScript) is newer than its cookies.
  const counted = context.get(freshBagCount) ?? bagCountCookie(request);
  if (counted !== null || !mayHaveBag(request)) return { origin, bagCount: counted ?? 0 };

  try {
    const { bag, setCookies } = await loadBag(request);
    const headers = new Headers();
    for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
    return data({ origin, bagCount: bag.count }, { headers });
  } catch (error) {
    if (!(error instanceof AccountUnavailableError)) throw error;
    return { origin, bagCount: 0 };
  }
}

/**
 * For every page that does not say otherwise. Each page now carries its
 * visitor's bag count, so it is theirs alone: a browser may keep it, a shared
 * cache may not.
 */
export const headers: Route.HeadersFunction = pageHeaders;

/**
 * Moving between pages never changes the origin or the bag, so this loader is
 * not run again for navigation. It is run again after a form is submitted:
 * adding to the bag, changing it, signing in or out all change the count.
 */
export function shouldRevalidate({ formMethod }: ShouldRevalidateFunctionArgs): boolean {
  return formMethod !== undefined && formMethod !== "GET";
}

/**
 * After a client-side navigation to another page, move focus to the main
 * content, as a full page load would. Selections and "Load more" keep the same
 * path and are left alone.
 */
function useFocusMainOnNavigation(): void {
  const { pathname } = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);
}

/**
 * The base styles scroll smoothly, so in-page links such as "Read our approach"
 * glide to their section. Moving between pages must not: restoring a position
 * on Back, or starting a new page at the top, would visibly scroll through the
 * whole list. This turns smooth scrolling off for the moment React Router sets
 * the scroll position after the page changes. Rendered before
 * <ScrollRestoration />, so its layout effect runs first.
 */
function InstantScrollBetweenPages() {
  const { pathname, search } = useLocation();

  useLayoutEffect(() => {
    const html = document.documentElement;
    html.style.scrollBehavior = "auto";
    const frame = requestAnimationFrame(() => {
      html.style.removeProperty("scroll-behavior");
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [pathname, search]);

  return null;
}

/**
 * Scroll reveals (see app.css). After hydration, and after each page change,
 * whatever is already on screen is marked revealed without animating, so
 * nothing that was visible disappears; only then does the page take charge of
 * revealing the rest as it approaches the viewport. Under reduced motion
 * nothing is ever hidden.
 */
function useRevealOnScroll(): void {
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pending = [...document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-revealed)")];
    const fold = window.innerHeight * 0.92;
    const later = pending.filter((element) => {
      const onScreen = element.getBoundingClientRect().top < fold;
      if (onScreen) element.classList.add("is-revealed");
      return !onScreen;
    });
    // Hide what is below the fold at once (no fade-out), then let reveals animate.
    const root = document.documentElement;
    root.classList.add("reveal-instant", "reveal-ready");
    root.getBoundingClientRect(); // apply the hidden state before transitions return
    const settle = requestAnimationFrame(() => {
      root.classList.remove("reveal-instant");
    });
    if (later.length === 0) {
      return () => {
        cancelAnimationFrame(settle);
        root.classList.remove("reveal-instant");
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.01 },
    );
    for (const element of later) observer.observe(element);
    return () => {
      cancelAnimationFrame(settle);
      root.classList.remove("reveal-instant");
      observer.disconnect();
    };
  }, [pathname, search]);
}

/**
 * Runs before first paint: marks the document as scripted, which lets the
 * homepage header lie over the photograph (app.css). Without JavaScript the
 * class is never added and every page keeps its plain, solid header.
 */
const SCRIPTED = "document.documentElement.classList.add('js')";

export function Layout({ children }: { children: ReactNode }) {
  useFocusMainOnNavigation();
  useRevealOnScroll();
  const { pathname } = useLocation();

  return (
    // The class added by the script above is not React's; it must not count as a hydration mismatch.
    <html lang={site.locale} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#f3f0ea" />
        <script dangerouslySetInnerHTML={{ __html: SCRIPTED }} />
        <Meta />
        <Links />
      </head>
      <body data-hero={pathname === "/" ? "" : undefined}>
        <a
          href="#main"
          className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-30 focus-visible:bg-graphite focus-visible:px-5 focus-visible:py-3 focus-visible:text-small focus-visible:text-ivory"
        >
          Skip to content
        </a>
        <NavigationProgress />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <SiteFooter />
        <BagDrawer />
        <InstantScrollBetweenPages />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

interface ErrorCopy {
  label: string;
  title: string;
  heading: string;
  detail: string;
}

const NOT_FOUND: ErrorCopy = {
  label: "Error 404",
  title: "Page not found",
  heading: "This page could not be found.",
  detail: "The address may be mistyped, or the page may have moved.",
};

const INVALID_LINK: ErrorCopy = {
  label: "Link expired",
  title: "Link expired",
  heading: "This link is no longer valid.",
  detail:
    "It pointed part-way into a list that has since changed. You can start again from the shop.",
};

const UNAVAILABLE: ErrorCopy = {
  label: "Temporarily unavailable",
  title: "Temporarily unavailable",
  heading: "The catalogue is temporarily unavailable.",
  detail: "Nothing is wrong with your link. Please try again in a moment.",
};

const UNEXPECTED: ErrorCopy = {
  label: "Error",
  title: "Error",
  heading: "Something went wrong.",
  detail: "An unexpected error occurred. Please try again shortly.",
};

const ACCOUNT_UNAVAILABLE: ErrorCopy = {
  label: "Temporarily unavailable",
  title: "Temporarily unavailable",
  heading: "Your account is temporarily unavailable.",
  detail: "You are still signed in. Please try again in a moment.",
};

const FORBIDDEN: ErrorCopy = {
  label: "Error 403",
  title: "Request refused",
  heading: "This request could not be accepted.",
  detail: "It did not come from a page of this site. Reload the page and try again.",
};

function copyFor(error: unknown): ErrorCopy {
  if (!isRouteErrorResponse(error)) return UNEXPECTED;
  const reason = (error.data as { reason?: string } | null)?.reason;
  if (error.status === 404) return NOT_FOUND;
  if (error.status === 400 && reason === "invalid-link") return INVALID_LINK;
  if (error.status === 403) return FORBIDDEN;
  if (error.status === 503 && reason === "account-unavailable") return ACCOUNT_UNAVAILABLE;
  if (error.status === 503) return UNAVAILABLE;
  return UNEXPECTED;
}

/** The large editorial figure beside an error message: the status code where there is one. */
function figureFor(error: unknown): string {
  return isRouteErrorResponse(error) ? String(error.status) : "—";
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const copy = copyFor(error);

  return (
    <section aria-labelledby="error-heading" className="border-b border-line">
      <div className="shell grid gap-x-12 gap-y-6 py-16 md:grid-cols-[auto_minmax(0,1fr)] md:items-start md:py-24">
        <title>{`${copy.title} — ${site.name}`}</title>
        <p
          aria-hidden="true"
          className="font-serif text-[clamp(3.5rem,2.5rem+4vw,6rem)] leading-none text-oxblood tabular-nums"
        >
          {figureFor(error)}
        </p>
        <div className="max-w-xl space-y-4">
          <p className="text-small text-muted">{copy.label}</p>
          <h1 id="error-heading" className="font-serif text-title text-balance text-espresso">
            {copy.heading}
          </h1>
          <p className="text-body text-muted">{copy.detail}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
            {copy === UNAVAILABLE ? (
              <ActionLink to="." reloadDocument>
                Try again
              </ActionLink>
            ) : copy === INVALID_LINK ? (
              <ActionLink to="/shop">Go to the shop</ActionLink>
            ) : (
              <ActionLink to="/">Return home</ActionLink>
            )}
          </div>
        </div>
        {import.meta.env.DEV && error instanceof Error ? (
          <pre className="overflow-x-auto border border-line bg-paper p-4 text-small text-muted lg:col-span-12">
            {error.stack}
          </pre>
        ) : null}
      </div>
    </section>
  );
}
