/*
 * Page transitions between projects (View Transitions API, where supported).
 *
 * React Router 8.5 deprecates its own view-transition options in favour of
 * React 19.3's <ViewTransition> component. That component only animates
 * navigations run inside React transitions, which needs the router's
 * `useTransitions` mode: a change to how every navigation and fetcher updates,
 * including the shop's filters, "Load more" and bag. Until that change is made
 * and the shop is regression-tested against it, the router's own API is used,
 * which the changelog keeps working ("Preserve existing behavior"). It is
 * confined to this module so the migration touches one place.
 *
 * Browsers without the API navigate normally; reduced motion disables the
 * animation (app.css).
 */
import { useViewTransitionState } from "react-router";

/** Spread onto a <Link> to start a view transition when it is followed. */
export const VIEW_TRANSITION: { viewTransition: true } = { viewTransition: true };

/** True while a view transition to `to` is running: the moment to name a shared element. */
export function useTransitioningTo(to: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the note above
  return useViewTransitionState(to);
}

/** The one shared element: a project's photograph, from card to cover. */
export const PROJECT_COVER = "project-cover";
