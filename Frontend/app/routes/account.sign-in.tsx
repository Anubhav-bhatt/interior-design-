import { data, Form, Link, redirect, useActionData, useLoaderData } from "react-router";

import {
  AccountLayout,
  Field,
  linkClass,
  Notice,
  SubmitButton,
  useClearedPasswords,
} from "~/components/account/AccountForm";
import {
  AccountUnavailableError,
  accountApi,
  accountHeaders,
  assertSameOrigin,
  formText,
  formFailure,
  hasSessionCookie,
  privateRouteHeaders,
  safeRedirect,
  UNAVAILABLE_RESULT,
  type FormResult,
} from "~/lib/account/api.server";
import { accountMeta } from "~/lib/account/meta";

import type { Route } from "./+types/account.sign-in";

export const meta: Route.MetaFunction = () => accountMeta("Sign in");
export const headers: Route.HeadersFunction = privateRouteHeaders;

const NOTICES = {
  expired: "Your session has ended. Please sign in again.",
  signedOut: "You have signed out.",
  reset: "Your password has been changed. Sign in with your new password.",
} as const;

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const redirectTo = safeRedirect(url.searchParams.get("redirectTo"));
  const notice =
    (Object.keys(NOTICES) as (keyof typeof NOTICES)[]).find((key) => url.searchParams.has(key)) ??
    null;
  let setCookies: string[] = [];

  // Already signed in: go straight on. A cookie that no longer works is cleared.
  if (hasSessionCookie(request)) {
    try {
      const session = await accountApi(request, "/auth/session");
      if (session.status === 200) return redirect(redirectTo, { headers: accountHeaders() });
      setCookies = session.setCookies;
    } catch (error) {
      if (!(error instanceof AccountUnavailableError)) throw error;
    }
  }
  return data(
    { redirectTo, notice: notice === null ? null : NOTICES[notice] },
    { headers: accountHeaders(setCookies) },
  );
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const email = formText(form, "email", 320);
  const password = formText(form, "password", 512);
  const redirectTo = safeRedirect(form.get("redirectTo"));

  try {
    const reply = await accountApi(request, "/auth/login", {
      method: "POST",
      body: { email, password },
    });
    if (reply.status === 200)
      return redirect(redirectTo, { headers: accountHeaders(reply.setCookies) });
    const result: FormResult = {
      ...formFailure(reply, "Email or password is incorrect."),
      values: { email },
    };
    return data(result, { status: reply.status === 429 ? 429 : 400, headers: accountHeaders() });
  } catch (error) {
    if (error instanceof AccountUnavailableError) {
      return data(
        { ...UNAVAILABLE_RESULT, values: { email } },
        { status: 503, headers: accountHeaders() },
      );
    }
    throw error;
  }
}

export default function SignIn() {
  const { redirectTo, notice } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const formRef = useClearedPasswords(result);
  const registerHref =
    redirectTo === "/account"
      ? "/account/register"
      : `/account/register?redirectTo=${encodeURIComponent(redirectTo)}`;

  return (
    <AccountLayout title="Sign in">
      {result?.message ? (
        <Notice tone="error">{result.message}</Notice>
      ) : notice === null ? null : (
        <Notice>{notice}</Notice>
      )}
      <Form ref={formRef} method="post" className="space-y-4" noValidate>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={result?.values?.email}
          error={result?.fieldErrors.email}
          maxLength={254}
          autoFocus
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          error={result?.fieldErrors.password}
        />
        <p className="text-small">
          <Link to="/account/forgot-password" className={linkClass}>
            Forgot your password?
          </Link>
        </p>
        <SubmitButton busy="Signing in…">Sign in</SubmitButton>
      </Form>
      <p className="mt-6 border-t border-line pt-5 text-small text-muted">
        New here?{" "}
        <Link to={registerHref} className={linkClass}>
          Create an account
        </Link>
      </p>
    </AccountLayout>
  );
}
