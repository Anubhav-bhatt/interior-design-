import { createContext } from "react-router";

/**
 * The number of pieces in the bag after a change made earlier in this same
 * request.
 *
 * When a form is sent without JavaScript, the action and the page's loaders
 * run in one request. The request's cookies still carry the old count (the new
 * one is on its way to the browser in this very response), so the action
 * leaves the fresh count here for the root loader. Null when nothing changed.
 */
export const freshBagCount = createContext<number | null>(null);
