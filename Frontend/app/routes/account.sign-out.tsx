import { redirect } from "react-router";

import {
  AccountUnavailableError,
  accountApi,
  accountHeaders,
  assertSameOrigin,
} from "~/lib/account/api.server";

import type { Route } from "./+types/account.sign-out";

/** Signing out changes state, so it is a POST only; a visit to this address goes to the account. */
export function loader() {
  return redirect("/account");
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  let setCookies: string[];
  try {
    setCookies = (await accountApi(request, "/auth/logout", { method: "POST", body: {} }))
      .setCookies;
  } catch (error) {
    if (!(error instanceof AccountUnavailableError)) throw error;
    // The session could not be ended on the server; at least forget it here.
    // The bag count shown in the header belongs to the account, so it goes too.
    setCookies = ["cc_session", "__Host-cc_session", "cc_bag", "__Host-cc_bag"].map(
      (name) =>
        `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${name.startsWith("__Host-") ? "; Secure" : ""}`,
    );
  }
  return redirect("/account/sign-in?signedOut=1", { headers: accountHeaders(setCookies) });
}
