/*
 * "Load more" for cursor-paginated lists, in the browser.
 *
 * The server only ever returns one page. When the customer asks for the next
 * page, the route's clientLoader appends it to the pages already shown; the URL
 * records the last cursor loaded. The store is in memory for the lifetime of
 * the tab, so returning from a product page with the back button restores the
 * whole list (and its scroll position) without refetching earlier pages.
 *
 * Nothing here runs during server rendering.
 */

interface Entry<T> {
  items: T[];
  /** Cursor of the last page appended; null when only the first page is held. */
  lastCursor: string | null;
  nextCursor: string | null;
  /** Whether `items` begins at the start of the list. */
  fromStart: boolean;
}

export interface AccumulatedPage<T> {
  items: T[];
  fromStart: boolean;
}

const store = new Map<string, Entry<unknown>>();

/**
 * Merges a freshly loaded page into what is already held for `listKey`.
 *
 * - The continuation of the held list is appended (duplicates dropped, in case
 *   the catalogue changed between requests).
 * - The same page again (a re-render, or back/forward) returns the held list.
 * - Anything else, such as a first page or a cursor opened directly, starts over.
 */
export function accumulate<T extends { id: string }>(
  listKey: string,
  page: { items: T[]; cursor: string | null; nextCursor: string | null },
): AccumulatedPage<T> {
  const held = store.get(listKey) as Entry<T> | undefined;

  if (held !== undefined && page.cursor !== null && held.lastCursor === page.cursor) {
    return { items: held.items, fromStart: held.fromStart };
  }

  let entry: Entry<T>;
  if (held !== undefined && page.cursor !== null && held.nextCursor === page.cursor) {
    const known = new Set(held.items.map((item) => item.id));
    entry = {
      items: [...held.items, ...page.items.filter((item) => !known.has(item.id))],
      lastCursor: page.cursor,
      nextCursor: page.nextCursor,
      fromStart: held.fromStart,
    };
  } else {
    entry = {
      items: page.items,
      lastCursor: page.cursor,
      nextCursor: page.nextCursor,
      fromStart: page.cursor === null,
    };
  }

  store.set(listKey, entry);
  return { items: entry.items, fromStart: entry.fromStart };
}

/** For tests. */
export function resetAccumulatedLists(): void {
  store.clear();
}
