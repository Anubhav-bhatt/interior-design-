import type { ReactNode } from "react";
import { data, Form, useActionData, useLoaderData } from "react-router";

import { Field, Notice, SubmitButton } from "~/components/account/AccountForm";
import {
  AccountUnavailableError,
  accountApi,
  accountHeaders,
  assertSameOrigin,
  formText,
  formFailure,
  privateRouteHeaders,
  toSignIn,
  UNAVAILABLE_RESULT,
  type AccountCustomer,
  type FormResult,
} from "~/lib/account/api.server";
import { accountMeta, PASSWORD_HINT } from "~/lib/account/meta";

import type { Route } from "./+types/account";

export const meta: Route.MetaFunction = () => accountMeta("Your account");
export const headers: Route.HeadersFunction = privateRouteHeaders;

interface Profile {
  customer: AccountCustomer;
  liveSessions: number;
}

/** Rendered from a validated session on every request; nothing about the customer is cached. */
export async function loader({ request }: Route.LoaderArgs) {
  try {
    const reply = await accountApi<Profile>(request, "/account/profile");
    if (reply.status !== 200 || reply.data === null) return toSignIn(request, reply.setCookies);
    return data(
      { ...reply.data, welcome: new URL(request.url).searchParams.has("welcome") },
      { headers: accountHeaders() },
    );
  } catch (error) {
    if (error instanceof AccountUnavailableError) {
      throw data({ reason: "account-unavailable" }, { status: 503, headers: accountHeaders() });
    }
    throw error;
  }
}

type Intent = "profile" | "password" | "sign-out-others" | "resend-verification";

interface ActionResult extends FormResult {
  intent: Intent;
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();
  const intent = formText(form, "intent", 40) as Intent;
  const respond = (result: ActionResult, status = 200, setCookies: string[] = []) =>
    data(result, { status, headers: accountHeaders(setCookies) });

  try {
    let reply;
    let success: string;
    switch (intent) {
      case "profile": {
        const name = formText(form, "name", 200).trim();
        reply = await accountApi(request, "/account/profile", {
          method: "PATCH",
          body: { name: name === "" ? null : name },
        });
        success = "Your details have been saved.";
        break;
      }
      case "password":
        reply = await accountApi(request, "/account/password", {
          method: "POST",
          body: {
            currentPassword: formText(form, "currentPassword", 512),
            newPassword: formText(form, "newPassword", 512),
          },
        });
        success = "Your password has been changed, and your other devices have been signed out.";
        break;
      case "sign-out-others": {
        reply = await accountApi<{ signedOut: number }>(
          request,
          "/account/sessions/sign-out-others",
          {
            method: "POST",
            body: {},
          },
        );
        const ended = reply.data?.signedOut ?? 0;
        success = `Signed out of ${ended} other device${ended === 1 ? "" : "s"}.`;
        break;
      }
      case "resend-verification":
        reply = await accountApi<{ status: string }>(request, "/auth/email-verification", {
          method: "POST",
          body: {},
        });
        success =
          reply.data?.status === "already-verified"
            ? "Your email address is already confirmed."
            : "We have sent a new confirmation link. It expires in 24 hours.";
        break;
      default:
        return respond({ intent, ok: false, message: "Unknown request.", fieldErrors: {} }, 400);
    }

    if (reply.status === 401) return toSignIn(request, reply.setCookies);
    if (reply.status >= 200 && reply.status < 300) {
      return respond(
        { intent, ok: true, message: success, fieldErrors: {} },
        200,
        reply.setCookies,
      );
    }
    return respond(
      { intent, ...formFailure(reply, "That did not work. Please try again.") },
      reply.status === 429 ? 429 : 400,
    );
  } catch (error) {
    if (error instanceof AccountUnavailableError)
      return respond({ intent, ...UNAVAILABLE_RESULT }, 503);
    throw error;
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-6">
      <h2 className="mb-4 text-body font-medium text-espresso">{title}</h2>
      {children}
    </section>
  );
}

export default function Account() {
  const { customer, liveSessions, welcome } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const outcome = (intent: Intent) =>
    result?.intent === intent && result.message !== null ? (
      <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice>
    ) : null;

  return (
    <div className="shell pt-8 pb-section md:pt-14">
      <div className="mx-auto max-w-[36rem]">
        <h1 className="font-serif text-title text-espresso">
          {customer.name === null ? "Your account" : `Hello, ${customer.name}`}
        </h1>
        <p className="mt-2 text-small text-muted">
          Signed in as <span className="text-espresso">{customer.email}</span>
        </p>

        <div className="mt-6">
          {welcome ? <Notice tone="success">Your account is ready.</Notice> : null}
          {customer.emailVerified ? null : (
            <Form
              method="post"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xs bg-paper px-3.5 py-3 text-small"
            >
              <span>Please confirm your email address using the link we sent.</span>
              <SubmitButton
                variant="outline"
                busy="Sending…"
                name="intent"
                value="resend-verification"
              >
                Send a new link
              </SubmitButton>
            </Form>
          )}
          {outcome("resend-verification")}
        </div>

        <Section title="Details">
          {outcome("profile")}
          <Form method="post" className="space-y-4">
            <Field
              label="Name"
              name="name"
              autoComplete="name"
              required={false}
              maxLength={80}
              defaultValue={customer.name ?? ""}
              error={result?.intent === "profile" ? result.fieldErrors.name : undefined}
            />
            <p className="text-small text-muted">
              Email: <span className="text-espresso">{customer.email}</span>
            </p>
            <SubmitButton variant="outline" busy="Saving…" name="intent" value="profile">
              Save details
            </SubmitButton>
          </Form>
        </Section>

        <Section title="Password">
          {outcome("password")}
          <details className="group" open={result?.intent === "password" && !result.ok}>
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-small font-medium text-espresso underline underline-offset-4 [&::-webkit-details-marker]:hidden">
              Change password
            </summary>
            <Form method="post" className="mt-3 space-y-4">
              <Field
                label="Current password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                error={
                  result?.intent === "password" ? result.fieldErrors.currentPassword : undefined
                }
              />
              <Field
                label="New password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                hint={PASSWORD_HINT}
                error={result?.intent === "password" ? result.fieldErrors.newPassword : undefined}
              />
              <SubmitButton variant="outline" busy="Changing…" name="intent" value="password">
                Change password
              </SubmitButton>
            </Form>
          </details>
        </Section>

        <Section title="Devices">
          {outcome("sign-out-others")}
          <p className="text-small text-muted">
            Signed in on {liveSessions} device{liveSessions === 1 ? "" : "s"}, including this one.
          </p>
          {liveSessions > 1 ? (
            <Form method="post" className="mt-3">
              <SubmitButton
                variant="outline"
                busy="Signing out…"
                name="intent"
                value="sign-out-others"
              >
                Sign out of other devices
              </SubmitButton>
            </Form>
          ) : null}
        </Section>

        <section className="border-t border-line pt-6">
          <Form method="post" action="/account/sign-out">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center text-small font-medium text-espresso underline underline-offset-4 hover:text-oxblood"
            >
              Sign out
            </button>
          </Form>
        </section>
      </div>
    </div>
  );
}
