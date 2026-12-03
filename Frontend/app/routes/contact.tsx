import { useEffect, useRef, useState, type ReactNode } from "react";
import { data, Form, Link, useActionData, useLoaderData, useNavigation } from "react-router";

import { ArrowIcon } from "~/components/icons/Icons";
import { Credit, SectionLabel, TextAction } from "~/components/studio/Editorial";
import { Picture } from "~/components/studio/Picture";
import { assertSameOrigin, PRIVATE_HEADERS } from "~/lib/account/api.server";
import { businessProfile, confirmed } from "~/lib/business/profile";
import { submitEnquiry } from "~/lib/enquiry/api.server";
import {
  checkEnquiry,
  dateInIndia,
  INTERESTS,
  interestsFrom,
  MAX_DAYS_AHEAD,
  PROPERTY_SIZES,
  readEnquiryForm,
  type EnquiryFields,
} from "~/lib/enquiry/form";
import { originFrom, pageMeta } from "~/lib/seo";
import { photo } from "~/lib/studio/photos.server";

import type { Route } from "./+types/contact";

export function loader({ request }: Route.LoaderArgs) {
  return {
    image: photo("studio/double-doors-white-room.jpg"),
    /** One per form served: the same form sent twice (a double click, a resubmit) is stored once. */
    submissionId: crypto.randomUUID(),
    /** Chosen on arrival, for links that ask for something in particular (?interest=visit). */
    interests: interestsFrom(new URL(request.url).searchParams.getAll("interest")),
    /** The dates the calendar offers, in India. None of them is known to be free. */
    dates: { first: dateInIndia(1), last: dateInIndia(MAX_DAYS_AHEAD) },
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
    title: "Contact",
    description:
      "Tell the studio about your space and request a consultation, a studio appointment or a property visit.",
    origin: originFrom(matches),
    path: "/contact",
  });

type Errors = Record<string, string>;

type ActionResult =
  | { status: "received"; reference: string | null; askedToMeet: boolean }
  | {
      status: "invalid" | "limited" | "unavailable";
      errors: Errors;
      /** What was typed, so a page without JavaScript can show it again (never the hidden field). */
      values: Omit<EnquiryFields, "website">;
    };

/**
 * The form posts here, with or without JavaScript. This server checks the
 * request came from this site, sends the enquiry to the API and reports
 * exactly what happened: "received" only when the API has stored it.
 */
export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const { website, ...values } = readEnquiryForm(await request.formData());
  const fields = { ...values, website };
  const refuse = (status: "invalid" | "limited" | "unavailable", errors: Errors, code: number) =>
    // The submission ID travels back too: a retry after a failure sends the same form, so it
    // can never be stored twice even if the first attempt was stored before the failure.
    data<ActionResult>({ status, errors, values }, { status: code, headers: PRIVATE_HEADERS });

  const problems = checkEnquiry(fields);
  if (Object.keys(problems).length > 0) return refuse("invalid", problems, 400);

  const outcome = await submitEnquiry(request, fields);
  switch (outcome.kind) {
    case "received":
      return data<ActionResult>(
        {
          status: "received",
          reference: outcome.reference,
          askedToMeet:
            fields.interests.includes("studio") ||
            fields.interests.includes("visit") ||
            fields.preferredDate !== "",
        },
        { headers: PRIVATE_HEADERS },
      );
    case "invalid":
      return refuse("invalid", outcome.errors, 400);
    case "limited":
      return refuse(
        "limited",
        {
          form: "We have received several enquiries from this address recently. Please try again in an hour.",
        },
        429,
      );
    case "unavailable":
      return refuse(
        "unavailable",
        {
          form: "Your request could not be sent just now, and nothing was stored. Please try again in a few minutes.",
        },
        503,
      );
  }
}

/** The fields in the order the page asks, and where focus goes for each. */
const LABELS: Record<string, string> = {
  name: "Full name",
  email: "Email address",
  phone: "Phone number",
  interests: "I’m interested in",
  location: "Project location",
  message: "Tell us about your project",
  budget: "Approximate budget",
  propertySize: "Property size",
  preferredDate: "Preferred consultation date",
  consent: "Agreement",
};
const inputId = (field: string): string =>
  field === "interests" ? `enquiry-interest-${INTERESTS[0].value}` : `enquiry-${field}`;

function Field({
  name,
  optional = false,
  error,
  hint,
  className = "",
  children,
}: {
  name: string;
  optional?: boolean;
  error: string | undefined;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={`enquiry-${name}`} className="block text-small text-mist">
        {LABELS[name]}
        {optional ? <span> (optional)</span> : null}
      </label>
      {children}
      {hint === undefined ? null : (
        <p id={`enquiry-${name}-hint`} className="mt-2 text-label text-mist">
          {hint}
        </p>
      )}
      <FieldError name={name} error={error} />
    </div>
  );
}

function FieldError({ name, error }: { name: string; error: string | undefined }) {
  if (error === undefined) return null;
  return (
    <p id={`enquiry-${name}-error`} className="appear mt-2 text-label text-alert">
      {error}
    </p>
  );
}

export default function Contact() {
  const { image, submissionId, interests, dates, responseTime } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const sending = navigation.state === "submitting" && navigation.formMethod === "POST";
  const received = result?.status === "received" ? result : null;
  const failed = result !== undefined && result.status !== "received" ? result : null;
  const values = failed?.values;

  const [errors, setErrors] = useState<Errors>(failed?.errors ?? {});
  const summaryRef = useRef<HTMLDivElement>(null);
  const receivedRef = useRef<HTMLHeadingElement>(null);

  // A new answer from the server replaces what was shown, and takes the focus.
  const [seen, setSeen] = useState(result);
  if (result !== seen) {
    setSeen(result);
    setErrors(failed?.errors ?? {});
  }
  useEffect(() => {
    if (result?.status === "received") receivedRef.current?.focus();
    else if (result !== undefined) summaryRef.current?.focus();
  }, [result]);

  const describedBy = (field: string, hint = false): string | undefined =>
    [
      hint ? `enquiry-${field}-hint` : "",
      errors[field] === undefined ? "" : `enquiry-${field}-error`,
    ]
      .filter((id) => id !== "")
      .join(" ") || undefined;
  /** The attributes every field shares. */
  const control = (field: string, hint = false) => ({
    id: `enquiry-${field}`,
    name: field,
    "aria-invalid": errors[field] === undefined ? undefined : true,
    "aria-describedby": describedBy(field, hint),
  });

  /** Checks one field after somebody leaves it, and clears its message as soon as it is right. */
  const recheck = (form: HTMLFormElement, field: string, onlyClear: boolean): void => {
    const message = checkEnquiry(readEnquiryForm(new FormData(form)))[field as keyof EnquiryFields];
    if (onlyClear && message !== undefined) return;
    setErrors((current) => {
      const others = Object.fromEntries(Object.entries(current).filter(([name]) => name !== field));
      return message === undefined ? others : { ...others, [field]: message };
    });
  };

  return (
    <div className="shell-wide grid gap-x-8 pt-12 pb-chapter md:grid-cols-12 md:pt-20 lg:grid-rows-[auto_1fr]">
      <header className="md:col-span-6 md:self-end lg:col-span-5 lg:self-start">
        <SectionLabel>Contact</SectionLabel>
        <h1 className="mt-6 max-w-[12ch] font-serif text-h2 font-light text-balance text-graphite md:mt-8">
          Let’s create something extraordinary.
        </h1>
        <p className="mt-6 max-w-[34ch] text-lead text-mist md:mt-8">
          Tell us about the space, and what you hope it will become.
        </p>
      </header>

      {/* A shallow band across the screen on phones; a tall opening in the wall beside the form. */}
      <figure className="-mx-gutter mt-12 md:col-span-5 md:col-start-8 md:mt-0 md:-mr-gutter md:ml-0 lg:col-span-5 lg:col-start-1 lg:mt-20 lg:mr-0 lg:-ml-gutter">
        <Picture
          photo={image}
          sizes="(min-width: 64rem) 66vw, (min-width: 48rem) 72vw, 100vw"
          load="eager"
          aspect="aspect-[3/2] md:aspect-[4/5] lg:aspect-square"
          focus="50% 60%"
        />
        <figcaption className="mt-3 px-gutter md:pl-0 lg:pl-gutter">
          <Credit photo={image} />
        </figcaption>
      </figure>

      <div className="mt-16 md:col-span-10 md:col-start-2 md:mt-24 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:pt-12">
        {received !== null ? (
          <section aria-labelledby="received-heading" className="appear">
            <h2
              id="received-heading"
              ref={receivedRef}
              tabIndex={-1}
              className="max-w-[14ch] font-serif text-h2 font-light text-balance text-graphite outline-none"
            >
              Thank you for sharing your vision.
            </h2>
            <p className="mt-8 max-w-[44ch] text-lead text-graphite">
              Your request has been received.{" "}
              {received.askedToMeet
                ? "No appointment has been made yet: the studio will reply to agree one with you."
                : "The studio will reply to you."}
              {responseTime === null ? null : ` ${responseTime}`}
            </p>
            {received.reference === null ? null : (
              <dl className="mt-10 border-t border-line pt-5" data-testid="enquiry-reference">
                <dt className="meta text-mist">Reference</dt>
                <dd className="mt-2 text-lead text-graphite tabular-nums">{received.reference}</dd>
              </dl>
            )}
            <div className="mt-10">
              <TextAction to="/projects">Explore projects</TextAction>
            </div>
          </section>
        ) : (
          <Form
            method="post"
            // The browser's own validation until this page is running; then the same checks, in place.
            ref={(form: HTMLFormElement | null) => {
              if (form !== null) form.noValidate = true;
            }}
            className="contact-form space-y-10 lg:space-y-11"
            onSubmit={(event) => {
              if (sending) {
                event.preventDefault();
                return;
              }
              const form = event.currentTarget;
              const problems = checkEnquiry(readEnquiryForm(new FormData(form))) as Errors;
              setErrors(problems);
              const [first] = Object.keys(LABELS).filter((field) => field in problems);
              if (first === undefined) return;
              event.preventDefault();
              form
                .querySelector<HTMLDetailsElement>(`details:has([name="${first}"])`)
                ?.setAttribute("open", "");
              document.getElementById(inputId(first))?.focus();
            }}
            onBlur={(event) => {
              const { name, form, value } = event.target as unknown as HTMLInputElement;
              // Nothing is said about a field that was only passed through.
              if (form !== null && name in LABELS && value !== "" && name !== "interests")
                recheck(form, name, false);
            }}
            onChange={(event) => {
              const { name, form } = event.target as unknown as HTMLInputElement;
              if (form !== null && errors[name] !== undefined) recheck(form, name, true);
            }}
          >
            {failed === null ? null : (
              <div
                ref={summaryRef}
                tabIndex={-1}
                role="alert"
                className="border-l border-alert pl-4 text-small text-alert outline-none"
                data-testid="enquiry-problems"
              >
                {failed.status === "invalid" ? (
                  <>
                    <p>Your request has not been sent yet. Please check:</p>
                    <ul className="mt-2 space-y-1">
                      {Object.entries(failed.errors).map(([field, message]) => (
                        <li key={field}>
                          {field in LABELS ? (
                            <a href={`#${inputId(field)}`} className="underline underline-offset-2">
                              {LABELS[field]}: {message}
                            </a>
                          ) : (
                            message
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>{failed.errors.form}</p>
                )}
              </div>
            )}

            <Field name="name" error={errors.name}>
              <input
                {...control("name")}
                type="text"
                autoComplete="name"
                required
                maxLength={120}
                defaultValue={values?.name}
                className="field-line"
              />
            </Field>

            <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2">
              <Field name="email" error={errors.email}>
                <input
                  {...control("email")}
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  defaultValue={values?.email}
                  className="field-line"
                />
              </Field>
              <Field name="phone" optional error={errors.phone}>
                <input
                  {...control("phone")}
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={24}
                  defaultValue={values?.phone}
                  className="field-line"
                />
              </Field>
            </div>

            <fieldset aria-describedby={describedBy("interests")}>
              <legend className="text-small text-mist">{LABELS.interests}</legend>
              <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
                {INTERESTS.map((interest) => (
                  <label
                    key={interest.value}
                    className="group flex min-h-11 cursor-pointer items-center gap-3.5 text-body text-graphite"
                  >
                    <input
                      id={`enquiry-interest-${interest.value}`}
                      type="checkbox"
                      name="interests"
                      value={interest.value}
                      defaultChecked={(values?.interests ?? interests).includes(interest.value)}
                      className="tick"
                    />
                    <span className="transition-opacity duration-300 group-hover:opacity-65">
                      {interest.label}
                    </span>
                  </label>
                ))}
              </div>
              <FieldError name="interests" error={errors.interests} />
              <div className="meeting-note">
                <p className="overflow-hidden text-label text-mist">
                  <span className="block pt-3">
                    This is a request, not a booking: the studio will reply to agree a date with
                    you.
                  </span>
                </p>
              </div>
            </fieldset>

            <Field name="location" error={errors.location}>
              <input
                {...control("location")}
                type="text"
                autoComplete="address-level2"
                required
                maxLength={120}
                defaultValue={values?.location}
                className="field-line"
              />
            </Field>

            <Field name="message" optional error={errors.message}>
              <textarea
                {...control("message")}
                maxLength={4000}
                rows={4}
                defaultValue={values?.message}
                className="field-line field-sizing-content min-h-28 resize-none leading-relaxed"
              />
            </Field>

            <details
              className="more"
              open={
                values !== undefined &&
                (values.budget !== "" || values.propertySize !== "" || values.preferredDate !== "")
              }
            >
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-3 text-small text-graphite [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="more-sign" />
                <span className="link-draw">Add a budget, size or preferred date</span>
              </summary>
              <div className="grid gap-x-8 gap-y-10 pt-8 pb-1 sm:grid-cols-2">
                <Field name="budget" error={errors.budget}>
                  <input
                    {...control("budget")}
                    type="text"
                    maxLength={80}
                    defaultValue={values?.budget}
                    className="field-line"
                  />
                </Field>
                <Field name="propertySize" error={errors.propertySize}>
                  <select
                    {...control("propertySize")}
                    defaultValue={values?.propertySize ?? ""}
                    className="field-line"
                  >
                    <option value="">Not sure yet</option>
                    {PROPERTY_SIZES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  name="preferredDate"
                  error={errors.preferredDate}
                  hint="A preference only. The studio will confirm what is possible."
                  className="sm:col-span-2"
                >
                  <input
                    {...control("preferredDate", true)}
                    type="date"
                    min={dates.first}
                    max={dates.last}
                    defaultValue={values?.preferredDate}
                    className="field-line sm:max-w-[calc(50%-1rem)]"
                  />
                </Field>
              </div>
            </details>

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

            <div>
              <div className="flex items-start gap-3.5">
                <input
                  {...control("consent")}
                  type="checkbox"
                  value="yes"
                  required
                  defaultChecked={values?.consent ?? false}
                  className="tick mt-1"
                />
                <p className="max-w-[48ch] text-small text-mist">
                  <label htmlFor="enquiry-consent">
                    I agree that the studio may keep these details to reply to me, and for nothing
                    else.
                  </label>{" "}
                  <Link
                    to="/privacy#enquiries"
                    className="underline decoration-line underline-offset-[3px] transition-colors hover:text-graphite"
                  >
                    Privacy
                  </Link>
                </p>
              </div>
              <FieldError name="consent" error={errors.consent} />
            </div>

            <button
              type="submit"
              aria-busy={sending || undefined}
              className="group/send inline-flex h-14 items-center justify-between gap-6 bg-graphite px-8 text-small font-medium text-ivory transition-colors duration-500 ease-quiet hover:bg-olive max-sm:w-full"
            >
              {sending ? "Sending" : "Request a Consultation"}
              <ArrowIcon className="size-4 transition-transform duration-500 ease-cinema group-hover/send:translate-x-1.5" />
            </button>
          </Form>
        )}
      </div>
    </div>
  );
}
