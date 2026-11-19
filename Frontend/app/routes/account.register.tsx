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
import { accountMeta, PASSWORD_HINT } from "~/lib/account/meta";

import type { Route } from "./+types/account.register";

export const meta: Route.MetaFunction = () => accountMeta("Create an account");
export const headers: Route.HeadersFunction = privateRouteHeaders;

export async function loader({ request }: Route.LoaderArgs) {
  const redirectTo = safeRedirect(new URL(request.url).searchParams.get("redirectTo"));
  if (hasSessionCookie(request)) {
    try {
      const session = await accountApi(request, "/auth/session");
      if (session.status === 200) return redirect(redirectTo, { headers: accountHeaders() });
    } catch (error) {
      if (!(error instanceof AccountUnavailableError)) throw error;
    }
  }
  return data({ redirectTo }, { headers: accountHeaders() });
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const values = {
    name: formText(form, "name", 200),
    email: formText(form, "email", 320),
  };
  const password = formText(form, "password", 512);
  const redirectTo = safeRedirect(form.get("redirectTo"));

  try {
    const reply = await accountApi(request, "/auth/register", {
      method: "POST",
      body: {
        email: values.email,
        password,
        ...(values.name.trim() === "" ? {} : { name: values.name }),
      },
    });
    if (reply.status === 201) {
      const next = redirectTo === "/account" ? "/account?welcome=1" : redirectTo;
      return redirect(next, { headers: accountHeaders(reply.setCookies) });
    }
    const failure = formFailure(reply, "Your account could not be created.");
    if (reply.problem?.code === "EMAIL_TAKEN") {
      failure.fieldErrors.email =
        "An account already exists for this email. Sign in, or reset your password.";
      failure.message = null;
    }
    const result: FormResult = { ...failure, values };
    return data(result, { status: reply.status === 429 ? 429 : 400, headers: accountHeaders() });
  } catch (error) {
    if (error instanceof AccountUnavailableError) {
      return data({ ...UNAVAILABLE_RESULT, values }, { status: 503, headers: accountHeaders() });
    }
    throw error;
  }
}

export default function Register() {
  const { redirectTo } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const formRef = useClearedPasswords(result);

  return (
    <AccountLayout title="Create an account">
      {result?.message ? <Notice tone="error">{result.message}</Notice> : null}
      <Form ref={formRef} method="post" className="space-y-4" noValidate>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Field
          label="Name"
          name="name"
          autoComplete="name"
          required={false}
          maxLength={80}
          defaultValue={result?.values?.name}
          error={result?.fieldErrors.name}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          defaultValue={result?.values?.email}
          error={result?.fieldErrors.email}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={result?.fieldErrors.password}
        />
        <SubmitButton busy="Creating your account…">Create account</SubmitButton>
      </Form>
      <p className="mt-6 border-t border-line pt-5 text-small text-muted">
        Already have an account?{" "}
        <Link to="/account/sign-in" className={linkClass}>
          Sign in
        </Link>
      </p>
    </AccountLayout>
  );
}
