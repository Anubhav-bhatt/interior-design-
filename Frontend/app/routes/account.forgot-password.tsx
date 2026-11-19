import { data, Form, Link, useActionData } from "react-router";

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
  type FormResult,
} from "~/lib/account/api.server";
import { accountMeta } from "~/lib/account/meta";

import type { Route } from "./+types/account.forgot-password";

export const meta: Route.MetaFunction = () => accountMeta("Reset your password");
export const headers: Route.HeadersFunction = privateRouteHeaders;

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const email = formText(await request.formData(), "email", 320);
  try {
    const reply = await accountApi(request, "/auth/password-reset", {
      method: "POST",
      body: { email },
    });
    if (reply.status === 202) {
      // The same answer whether or not the address has an account.
      const result: FormResult = {
        ok: true,
        message:
          "If an account uses this address, we have sent it a link to choose a new password. The link expires in 30 minutes.",
        fieldErrors: {},
        values: { email },
      };
      return data(result, { headers: accountHeaders() });
    }
    return data(
      { ...formFailure(reply, "Enter a valid email address."), values: { email } },
      { status: 400, headers: accountHeaders() },
    );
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

export default function ForgotPassword() {
  const result = useActionData<typeof action>();
  return (
    <AccountLayout
      title="Reset your password"
      intro="Enter your email and we will send you a link to choose a new password."
    >
      {result?.message ? (
        <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice>
      ) : null}
      <Form method="post" className="space-y-4" noValidate>
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          defaultValue={result?.values?.email}
          error={result?.fieldErrors.email}
          autoFocus
        />
        <SubmitButton busy="Sending…">Send link</SubmitButton>
      </Form>
      <p className="mt-6 border-t border-line pt-5 text-small text-muted">
        Remembered it?{" "}
        <Link to="/account/sign-in" className={linkClass}>
          Sign in
        </Link>
      </p>
    </AccountLayout>
  );
}
