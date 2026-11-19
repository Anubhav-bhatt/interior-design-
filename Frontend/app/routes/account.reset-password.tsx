import { data, Form, Link, redirect, useActionData } from "react-router";

import {
  AccountLayout,
  Field,
  linkClass,
  Notice,
  SubmitButton,
} from "~/components/account/AccountForm";
import {
  AccountUnavailableError,
  accountApi,
  accountHeaders,
  assertSameOrigin,
  formText,
  formFailure,
  privateRouteHeaders,
  UNAVAILABLE_RESULT,
} from "~/lib/account/api.server";
import { accountMeta, PASSWORD_HINT, useFragmentToken } from "~/lib/account/meta";

import type { Route } from "./+types/account.reset-password";

export const meta: Route.MetaFunction = () => accountMeta("Choose a new password");
export const headers: Route.HeadersFunction = privateRouteHeaders;

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const token = formText(form, "token", 64);
  const password = formText(form, "password", 512);
  try {
    const reply = await accountApi(request, "/auth/password-reset/confirm", {
      method: "POST",
      body: { token, password },
    });
    if (reply.status === 200)
      return redirect("/account/sign-in?reset=1", { headers: accountHeaders(reply.setCookies) });
    const invalidLink =
      reply.problem?.code === "INVALID_TOKEN" ||
      reply.problem?.details?.some((d) => d.path === "token");
    return data(
      {
        ...formFailure(reply, "Your password could not be changed."),
        invalidLink: invalidLink === true,
        token,
      },
      { status: 400, headers: accountHeaders() },
    );
  } catch (error) {
    if (error instanceof AccountUnavailableError) {
      return data(
        { ...UNAVAILABLE_RESULT, invalidLink: false, token },
        { status: 503, headers: accountHeaders() },
      );
    }
    throw error;
  }
}

export default function ResetPassword() {
  const result = useActionData<typeof action>();
  // The token is in the link's fragment, read in the browser (it never reaches a server log).
  const fromLink = useFragmentToken();
  const token = result?.token ?? fromLink;
  const invalid = result?.invalidLink === true || token === null;

  return (
    <AccountLayout title="Choose a new password">
      {invalid ? (
        <>
          <Notice tone="error">This link is invalid or has expired.</Notice>
          <p className="text-small">
            <Link to="/account/forgot-password" className={linkClass}>
              Request a new link
            </Link>
          </p>
        </>
      ) : (
        <>
          {result?.message ? <Notice tone="error">{result.message}</Notice> : null}
          <noscript>
            <Notice tone="error">This page needs JavaScript to read the link you opened.</Notice>
          </noscript>
          <Form method="post" className="space-y-4" noValidate>
            <input type="hidden" name="token" value={token ?? ""} />
            <Field
              label="New password"
              name="password"
              type="password"
              autoComplete="new-password"
              hint={PASSWORD_HINT}
              error={result?.fieldErrors.password}
              autoFocus
            />
            <SubmitButton busy="Saving…">Save new password</SubmitButton>
          </Form>
        </>
      )}
    </AccountLayout>
  );
}
