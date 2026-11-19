import { useEffect, useRef, type ReactNode } from "react";
import { data, Form, Link, useActionData, useLoaderData, useNavigation } from "react-router";

import { Credit, SectionLabel, TextAction } from "~/components/studio/Editorial";
import { Picture } from "~/components/studio/Picture";
import { assertSameOrigin, PRIVATE_HEADERS } from "~/lib/account/api.server";
import { businessProfile, confirmed } from "~/lib/business/profile";
import { readEnquiryForm, submitEnquiry, type EnquiryFields } from "~/lib/enquiry/api.server";
import { originFrom, pageMeta } from "~/lib/seo";
import { photo } from "~/lib/studio/photos.server";

import type { Route } from "./+types/contact";

export function loader() {
  return {
    image: photo("studio/arched-window.jpg"),
    /** One per form served: the same form sent twice (a double click, a resubmit) is stored once. */
    submissionId: crypto.randomUUID(),
    /** A reply-time promise, shown only if the studio has made one. */
    responseTime: confirmed(businessProfile.contact.responseTime),
  };
}

/** The loader's data is per visitor (a submission ID): never cache this page. */
export function headers() {
  return PRIVATE_HEADERS;
}

export const meta: Route.MetaFunction = ({ matches }) =>
  pageMeta({
    title: "Discuss a project",
    description:
      "Tell the studio about your space: what it is, where it is and what you hope it will become.",
    origin: originFrom(matches),
    path: "/contact",
  });

type ActionResult =
  | {
      status: "received";
      firstName: string;
      reference: string | null;
      preferredContact: "email" | "phone";
    }
  | {
      status: "invalid" | "limited" | "unavailable";
      errors: Record<string, string>;
      values: Omit<EnquiryFields, "website" | "consent"> & { consent: boolean };
    };

/**
 * The form posts here, with or without JavaScript. This server checks the
 * request came from this site, sends the enquiry to the API and reports
 * exactly what happened: "received" only when the API has stored it.
 */
export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const fields = readEnquiryForm(await request.formData());
  const outcome = await submitEnquiry(request, fields);
  // Returned so a page without JavaScript can show the form filled in again (never the hidden field).
  // The submission ID travels back too: a retry after a failure sends the same form, so it
  // can never be stored twice even if the first attempt was stored before the failure.
  const values = {
    submissionId: fields.submissionId,
    name: fields.name,
    email: fields.email,
    projectType: fields.projectType,
    location: fields.location,
    timeline: fields.timeline,
    budget: fields.budget,
    preferredContact: fields.preferredContact,
    phone: fields.phone,
    message: fields.message,
    consent: fields.consent,
  };

  if (outcome.kind === "received") {
    const firstName = fields.name.trim().split(/\s+/)[0] ?? "";
    return data<ActionResult>(
      {
        status: "received",
        firstName,
        reference: outcome.reference,
        preferredContact: fields.preferredContact === "phone" ? "phone" : "email",
      },
      { headers: PRIVATE_HEADERS },
    );
  }
  const errors =
    outcome.kind === "invalid"
      ? outcome.errors
      : outcome.kind === "limited"
        ? {
            form: "We have received several enquiries from this address recently. Please try again in an hour.",
          }
        : {
            form: "Your enquiry could not be sent just now, and nothing was stored. Please try again in a few minutes.",
          };
  return data<ActionResult>(
    { status: outcome.kind, errors, values },
    {
      status: outcome.kind === "invalid" ? 400 : outcome.kind === "limited" ? 429 : 503,
      headers: PRIVATE_HEADERS,
    },
  );
}

const PROJECT_TYPES = [
  ["residential", "A home"],
  ["hospitality", "Hospitality: a hotel, restaurant or bar"],
  ["workplace", "A workplace"],
  ["retail", "A shop or showroom"],
  ["other", "Something else"],
] as const;

const TIMELINES = [
  ["", "Not decided"],
  ["within_3_months", "Within three months"],
  ["3_to_6_months", "In three to six months"],
  ["6_to_12_months", "In six to twelve months"],
  ["over_12_months", "In more than a year"],
] as const;

const LABELS: Record<string, string> = {
  name: "Your name",
  email: "Email",
  projectType: "Kind of space",
  location: "Where is it?",
  timeline: "When would you like to begin?",
  budget: "Approximate budget",
  preferredContact: "How should we reply?",
  phone: "Phone",
  message: "About the project",
  consent: "Agreement",
  submissionId: "Form",
  form: "Form",
};

const fieldClass =
  "block w-full rounded-xs border border-line bg-gallery px-3.5 text-body text-graphite transition-colors placeholder:text-mist/70 focus:border-graphite focus:outline-none aria-invalid:border-alert";

function Field({
  id,
  label,
  optional = false,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  error?: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-small font-medium text-graphite">
        {label}
        {optional ? <span className="font-regular text-mist"> (optional)</span> : null}
      </label>
      {children}
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-label text-mist">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-label text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Contact() {
  const { image, submissionId, responseTime } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const sending = navigation.state === "submitting" && navigation.formMethod === "POST";
  const summaryRef = useRef<HTMLDivElement>(null);
  const receivedRef = useRef<HTMLHeadingElement>(null);

  // Move focus to what changed: the confirmation, or the list of problems.
  useEffect(() => {
    if (result?.status === "received") receivedRef.current?.focus();
    else if (result !== undefined) summaryRef.current?.focus();
  }, [result]);

  const failed = result !== undefined && result.status !== "received" ? result : null;
  const errors = failed?.errors ?? {};
  const values = failed?.values;
  /** The hint and error lines that describe a field, by the ids Field gives them. */
  const described = (field: string, hint = false): string | undefined => {
    const ids = [
      hint ? `enquiry-${field}-hint` : null,
      errors[field] === undefined ? null : `enquiry-${field}-error`,
    ].filter((value) => value !== null);
    return ids.length === 0 ? undefined : ids.join(" ");
  };

  return (
    <div className="shell-wide grid gap-x-12 gap-y-14 pt-14 pb-chapter md:grid-cols-12 md:pt-24">
      <div className="space-y-8 md:col-span-4">
        <SectionLabel>Contact</SectionLabel>
        <h1 className="font-serif text-h1 font-light text-balance text-graphite">
          Discuss a project
        </h1>
        <p className="max-w-[34ch] text-lead text-graphite">
          Tell us about the space, the people who will use it and what you hope it will feel like. A
          few sentences are enough to begin.
        </p>
        <figure className="max-w-72 pt-6 max-md:hidden">
          <Picture photo={image} sizes="18rem" aspect="aspect-[4/5]" />
          <figcaption className="mt-3">
            <Credit photo={image} />
          </figcaption>
        </figure>
      </div>

      <div className="md:col-span-7 md:col-start-6">
        {result?.status === "received" ? (
          <section aria-labelledby="received-heading" className="border-t border-graphite pt-8">
            <h2
              id="received-heading"
              ref={receivedRef}
              tabIndex={-1}
              className="font-serif text-h2 font-light text-graphite outline-none"
            >
              {`Thank you${result.firstName === "" ? "" : `, ${result.firstName}`}.`}
            </h2>
            <p className="mt-5 max-w-prose text-lead text-graphite">
              Your enquiry has been received.{" "}
              {result.preferredContact === "phone"
                ? "The studio will reply by phone, as you asked."
                : "The studio will reply to the email address you gave."}
              {responseTime === null ? null : ` ${responseTime}`}
            </p>
            {result.reference === null ? null : (
              <p className="mt-4 text-small text-mist" data-testid="enquiry-reference">
                Reference <span className="font-medium text-graphite">{result.reference}</span>
              </p>
            )}
            <div className="mt-8 flex flex-wrap gap-x-8">
              <TextAction to="/projects">Explore projects</TextAction>
              <Link
                to="/contact"
                className="inline-flex min-h-11 items-center text-small text-mist underline underline-offset-4 hover:text-graphite"
              >
                Send another enquiry
              </Link>
            </div>
          </section>
        ) : (
          <Form method="post" className="space-y-7 border-t border-graphite pt-8">
            {failed === null ? null : (
              <div
                ref={summaryRef}
                tabIndex={-1}
                role="alert"
                className="border-l-2 border-alert bg-gallery px-4 py-3 outline-none"
                data-testid="enquiry-problems"
              >
                <p className="text-small font-medium text-graphite">
                  {failed.status === "invalid"
                    ? "Your enquiry has not been sent yet. Please check:"
                    : (errors.form ?? "Your enquiry could not be sent.")}
                </p>
                {failed.status === "invalid" ? (
                  <ul className="mt-2 space-y-1 text-small text-alert">
                    {Object.entries(errors).map(([field, message]) => (
                      <li key={field}>
                        {field === "form" || field === "submissionId" ? (
                          message
                        ) : (
                          <a href={`#enquiry-${field}`} className="underline underline-offset-2">
                            {LABELS[field] ?? field}: {message}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}

            <div className="grid gap-7 sm:grid-cols-2">
              <Field id="enquiry-name" label={LABELS.name ?? "Name"} error={errors.name}>
                <input
                  id="enquiry-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  defaultValue={values?.name}
                  aria-invalid={errors.name === undefined ? undefined : true}
                  aria-describedby={described("name")}
                  className={`${fieldClass} h-12`}
                />
              </Field>
              <Field id="enquiry-email" label={LABELS.email ?? "Email"} error={errors.email}>
                <input
                  id="enquiry-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  defaultValue={values?.email}
                  aria-invalid={errors.email === undefined ? undefined : true}
                  aria-describedby={described("email")}
                  className={`${fieldClass} h-12`}
                />
              </Field>
            </div>

            <div className="grid gap-7 sm:grid-cols-2">
              <Field
                id="enquiry-projectType"
                label={LABELS.projectType ?? "Kind of space"}
                error={errors.projectType}
              >
                <select
                  id="enquiry-projectType"
                  name="projectType"
                  required
                  defaultValue={values?.projectType ?? ""}
                  aria-invalid={errors.projectType === undefined ? undefined : true}
                  aria-describedby={described("projectType")}
                  className={`${fieldClass} h-12`}
                >
                  <option value="" disabled>
                    Choose one
                  </option>
                  {PROJECT_TYPES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id="enquiry-location"
                label={LABELS.location ?? "Location"}
                error={errors.location}
                hint="A city or neighbourhood is enough."
              >
                <input
                  id="enquiry-location"
                  name="location"
                  type="text"
                  autoComplete="address-level2"
                  required
                  maxLength={120}
                  defaultValue={values?.location}
                  aria-invalid={errors.location === undefined ? undefined : true}
                  aria-describedby={described("location", true)}
                  className={`${fieldClass} h-12`}
                />
              </Field>
            </div>

            <div className="grid gap-7 sm:grid-cols-2">
              <Field
                id="enquiry-timeline"
                label={LABELS.timeline ?? "Timing"}
                optional
                error={errors.timeline}
              >
                <select
                  id="enquiry-timeline"
                  name="timeline"
                  defaultValue={values?.timeline ?? ""}
                  aria-invalid={errors.timeline === undefined ? undefined : true}
                  aria-describedby={described("timeline")}
                  className={`${fieldClass} h-12`}
                >
                  {TIMELINES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id="enquiry-budget"
                label={LABELS.budget ?? "Budget"}
                optional
                error={errors.budget}
                hint="In your own words and currency."
              >
                <input
                  id="enquiry-budget"
                  name="budget"
                  type="text"
                  maxLength={80}
                  defaultValue={values?.budget}
                  aria-invalid={errors.budget === undefined ? undefined : true}
                  aria-describedby={described("budget", true)}
                  className={`${fieldClass} h-12`}
                />
              </Field>
            </div>

            <div className="grid gap-7 sm:grid-cols-2">
              <fieldset className="space-y-2" aria-describedby={described("preferredContact")}>
                <legend className="text-small font-medium text-graphite">
                  {LABELS.preferredContact}
                </legend>
                <div className="flex h-12 items-center gap-6">
                  {(
                    [
                      ["email", "Email"],
                      ["phone", "Phone"],
                    ] as const
                  ).map(([value, label]) => (
                    <label
                      key={value}
                      className="inline-flex min-h-11 items-center gap-2.5 text-body text-graphite"
                    >
                      <input
                        id={value === "email" ? "enquiry-preferredContact" : undefined}
                        type="radio"
                        name="preferredContact"
                        value={value}
                        defaultChecked={(values?.preferredContact ?? "email") === value}
                        className="size-5 accent-graphite"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {errors.preferredContact === undefined ? null : (
                  <p id="enquiry-preferredContact-error" className="text-label text-alert">
                    {errors.preferredContact}
                  </p>
                )}
              </fieldset>
              <Field
                id="enquiry-phone"
                label={LABELS.phone ?? "Phone"}
                optional
                error={errors.phone}
                hint="Needed only if you would like a call."
              >
                <input
                  id="enquiry-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={24}
                  defaultValue={values?.phone}
                  aria-invalid={errors.phone === undefined ? undefined : true}
                  aria-describedby={described("phone", true)}
                  className={`${fieldClass} h-12`}
                />
              </Field>
            </div>

            <Field
              id="enquiry-message"
              label={LABELS.message ?? "Message"}
              error={errors.message}
              hint="What the space is, how it is used today and what should change. At least 20 characters."
            >
              <textarea
                id="enquiry-message"
                name="message"
                required
                minLength={20}
                maxLength={4000}
                rows={7}
                defaultValue={values?.message}
                aria-invalid={errors.message === undefined ? undefined : true}
                aria-describedby={described("message", true)}
                className={`${fieldClass} min-h-44 py-3 leading-relaxed`}
              />
            </Field>

            <input type="hidden" name="submissionId" value={values?.submissionId ?? submissionId} />

            {/* People never see this field; automated form fillers complete it. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label htmlFor="enquiry-website">Leave this field empty</label>
              <input
                id="enquiry-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-start gap-3">
                <input
                  id="enquiry-consent"
                  name="consent"
                  type="checkbox"
                  value="yes"
                  required
                  defaultChecked={values?.consent ?? false}
                  aria-invalid={errors.consent === undefined ? undefined : true}
                  aria-describedby={described("consent")}
                  className="mt-1 size-5 shrink-0 accent-graphite"
                />
                <label htmlFor="enquiry-consent" className="text-small text-graphite">
                  I agree that the studio may store these details in order to reply to this enquiry.
                </label>
              </div>
              {errors.consent === undefined ? null : (
                <p id="enquiry-consent-error" className="pl-8 text-label text-alert">
                  {errors.consent}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-8 gap-y-4 pt-2">
              <button
                type="submit"
                aria-busy={sending || undefined}
                onClick={(event) => {
                  // Ignore further presses while sending; keep focus where it is.
                  if (sending) event.preventDefault();
                }}
                className="inline-flex h-12 items-center gap-3 bg-graphite px-7 text-small font-medium text-ivory transition-colors duration-300 hover:bg-olive"
              >
                {sending ? "Sending…" : "Send enquiry"}
              </button>
              <p className="max-w-[44ch] text-label text-mist" data-testid="enquiry-data-use">
                Your enquiry is stored securely and used only to reply to you. It is not shared, and
                you will not be added to a mailing list.{" "}
                <Link
                  to="/privacy#enquiries"
                  className="underline decoration-line underline-offset-[3px] hover:text-graphite"
                >
                  How enquiries are handled
                </Link>
              </p>
            </div>
          </Form>
        )}
      </div>
    </div>
  );
}
