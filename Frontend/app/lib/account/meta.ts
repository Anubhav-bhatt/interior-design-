import { useSyncExternalStore } from "react";

import { site } from "../site";

/** Account pages are private: never indexed, never followed. */
export function accountMeta(title: string) {
  return [{ title: `${title} — ${site.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

export const PASSWORD_HINT = "At least 12 characters. A short phrase of a few words works well.";

let fragmentToken: string | null = null;

/** Takes a token from the address bar if one is there, and remembers it for this page. */
function readFragmentToken(): string | null {
  fragmentToken = takeFragmentToken() ?? fragmentToken;
  return fragmentToken;
}

const noSubscription = () => () => undefined;

/**
 * The token from the link that opened this page. `undefined` while rendering
 * on the server and hydrating (the server never sees fragments), then the
 * token, or null when the link carried none.
 */
export function useFragmentToken(): string | null | undefined {
  return useSyncExternalStore(noSubscription, readFragmentToken, () => undefined);
}

/**
 * Tokens from emailed links arrive in the URL fragment, which browsers never
 * send to a server. Reads it once and removes it from the address bar.
 */
function takeFragmentToken(): string | null {
  const match = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/.exec(window.location.hash);
  if (match === null) return null;
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
  return match[1] ?? null;
}
