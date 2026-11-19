import { data, Form, Link, useActionData } from "react-router";

import { AccountLayout, linkClass, Notice, SubmitButton } from "~/components/account/AccountForm";
import {
  AccountUnavailableError,
  accountApi,
  accountHeaders,
  assertSameOrigin,
  formText,
  privateRouteHeaders,
  UNAVAILABLE_RESULT,
} from "~/lib/account/api.server";
import { accountMeta, useFragmentToken } from "~/lib/account/meta";

import type { Route } from "./+types/account.verify-email";

export const meta: Route.MetaFunction = () => accountMeta("Confirm your email");
export const headers: Route.HeadersFunction = privateRouteHeaders;

/**
 * Confirming is a button press (POST), not the page visit itself: link
 * scanners that open every URL in an email cannot use up the link.
 */
export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const token = formText(await request.formData(), "token", 64);
  try {
    const reply = await accountApi(request, "/auth/email-verification/confirm", {
      method: "POST",
      body: { token },
    });
    return data(
      reply.status === 200
        ? { ok: true, message: "Your email address is confirmed." }
        : {
            ok: false,
            message:
              "This link is invalid or has expired. You can request a new one from your account.",
          },
      { status: reply.status === 200 ? 200 : 400, headers: accountHeaders() },
    );
  } catch (error) {
    if (error instanceof AccountUnavailableError) {
      return data(
        { ok: false, message: UNAVAILABLE_RESULT.message },
        { status: 503, headers: accountHeaders() },
      );
    }
    throw error;
  }
}

export default function VerifyEmail() {
  const result = useActionData<typeof action>();
  const token = useFragmentToken();

  return (
    <AccountLayout title="Confirm your email">
      {result ? (
        <>
          <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice>
          <p className="text-small">
            <Link to="/account" className={linkClass}>
              Go to your account
            </Link>
          </p>
        </>
      ) : token === null ? (
        <Notice tone="error">This link is incomplete. Open it again from the email we sent.</Notice>
      ) : (
        <Form method="post" className="space-y-4">
          <input type="hidden" name="token" value={token ?? ""} />
          <p className="text-small text-muted">Confirm that this email address belongs to you.</p>
          <noscript>
            <Notice tone="error">This page needs JavaScript to read the link you opened.</Notice>
          </noscript>
          <SubmitButton busy="Confirming…">Confirm email address</SubmitButton>
        </Form>
      )}
    </AccountLayout>
  );
}
