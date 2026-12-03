import { readFileSync } from "node:fs";
import path from "node:path";

import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { FooterContact, SiteFooter } from "~/components/layout/SiteFooter";
import {
  businessProfile,
  confirmed,
  outstandingItems,
  type BusinessProfile,
} from "~/lib/business/profile";
import { assertBusinessProfile } from "~/lib/business/profile.server";
import { COOKIES, ENQUIRY_FIELDS, LEGAL_DOCUMENTS } from "~/lib/legal/documents";
import { site } from "~/lib/site";
import Legal, { loader as legalLoader, meta as legalMeta } from "~/routes/legal";

/*
 * Phase 09: every fact the site states about the business comes from one
 * profile, nothing missing is invented or shown, and the legal pages describe
 * what the system actually does.
 */

const BACKEND = path.resolve(import.meta.dirname, "../../Backend/src");
const textOf = (html: string): string =>
  html
    .replaceAll("<!-- -->", "")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll(/\s+/g, " ")
    .trim();

function renderAt(pathname: string, Component: () => React.ReactNode, loaderData?: unknown) {
  const Stub = createRoutesStub([{ id: "page", path: pathname, Component }]);
  return renderToString(
    <Stub
      initialEntries={[pathname]}
      hydrationData={loaderData === undefined ? {} : { loaderData: { page: loaderData } }}
    />,
  );
}

describe("the business profile", () => {
  it("is valid, and the site's identity comes from it", () => {
    expect(() => {
      assertBusinessProfile();
    }).not.toThrow();
    expect(site.name).toBe(businessProfile.identity.name.value);
    expect(site.discipline).toBe(businessProfile.identity.discipline.value);
    expect(site.placeholderName).toBe(true);
  });

  it("refuses a confirmed fact that is malformed or has no source", () => {
    const broken = structuredClone<BusinessProfile>(businessProfile);
    broken.contact.email = { status: "confirmed", value: "not an address", source: "Owner" };
    expect(() => {
      assertBusinessProfile(broken);
    }).toThrow(/contact\.email/);
    const unsourced = structuredClone(businessProfile) as unknown as {
      contact: { social: unknown };
    };
    unsourced.contact.social = {
      status: "confirmed",
      value: [{ platform: "Instagram", url: "http://insecure.example" }],
      source: "Owner",
    };
    expect(() => {
      assertBusinessProfile(unsourced as unknown as BusinessProfile);
    }).toThrow(/contact\.social/);
  });

  it("lists everything the studio still has to supply or approve", () => {
    const fields = outstandingItems().map((item) => `${item.status}:${item.field}`);
    for (const expected of [
      "draft:identity.name",
      "missing:contact.email",
      "missing:legal.entityName",
      "missing:legal.enquiryRetention",
      "missing:people.founders",
      "draft:editorial.services",
    ]) {
      expect(fields).toContain(expected);
    }
    // A missing fact never has a value to show.
    for (const item of outstandingItems().filter((entry) => entry.status === "missing")) {
      const [group, name] = item.field.split(".") as [keyof BusinessProfile, string];
      expect(
        (businessProfile[group] as Record<string, { value: unknown }>)[name]?.value,
      ).toBeNull();
    }
  });

  it("shows no contact details until the studio confirms them, then exactly those", () => {
    const html = renderAt("/", SiteFooter);
    expect(html).not.toContain('data-testid="footer-contact"');
    expect(html).not.toMatch(/mailto:|tel:/);
    expect(textOf(html)).toContain("Placeholder name; the studio’s identity is to be confirmed.");
    for (const link of ["/privacy", "/terms", "/cookies", "/image-credits"]) {
      expect(html).toContain(`href="${link}"`);
    }

    const contact = structuredClone(businessProfile.contact);
    contact.email = { status: "confirmed", value: "studio@example.in", source: "Test" };
    contact.phone = { status: "draft", value: "+91 98765 43210", note: "Not approved" };
    const confirmedOnly = renderAt("/", () => <FooterContact contact={contact} />);
    expect(confirmedOnly).toContain('href="mailto:studio@example.in"');
    // A draft is not a confirmed fact: it is not shown.
    expect(confirmedOnly).not.toContain("tel:");
    expect(confirmed(contact.phone)).toBeNull();
  });
});

describe("privacy, terms and cookies", () => {
  const page = (slug: "privacy" | "terms" | "cookies") => {
    const data = legalLoader({
      request: new Request(`http://localhost/${slug}`),
    } as Parameters<typeof legalLoader>[0]);
    return { data, html: renderAt(`/${slug}`, Legal, data) };
  };

  it("are drafts for review, say so, and are not indexed until approved", () => {
    for (const slug of ["privacy", "terms", "cookies"] as const) {
      const { data, html } = page(slug);
      expect(data.approved).toBe(false);
      expect(html).toContain('data-testid="legal-draft"');
      const meta = legalMeta({
        loaderData: data,
        matches: [{ id: "root", data: { origin: "http://localhost" } }],
      } as unknown as Parameters<typeof legalMeta>[0]);
      expect(meta).toContainEqual({ name: "robots", content: "noindex, follow" });
    }
  });

  it("answer 404 for anything else", () => {
    expect(() =>
      legalLoader({ request: new Request("http://localhost/elsewhere") } as Parameters<
        typeof legalLoader
      >[0]),
    ).toThrow();
  });

  it("never invent the facts the studio has not supplied: they are marked as pending", () => {
    const text = textOf(page("privacy").html);
    expect(text).toContain("[the registered name of the business: to be confirmed by the studio]");
    expect(text).toContain("[how long enquiries are kept: to be confirmed by the studio]");
    expect(text).toContain("[the email service: to be confirmed by the studio]");
    expect(textOf(page("terms").html)).toContain(
      "[the governing law and courts: to be confirmed by the studio]",
    );
  });

  it("name exactly the cookies the backend sets", () => {
    const sources = [
      readFileSync(path.join(BACKEND, "modules/identity/cookies.ts"), "utf8"),
      readFileSync(path.join(BACKEND, "modules/cart/cart.router.ts"), "utf8"),
    ].join("\n");
    const set = new Set([...sources.matchAll(/"(cc_[a-z]+)"/g)].map((match) => match[1]));
    expect(new Set(COOKIES.map((cookie) => cookie.name))).toEqual(set);
    const text = textOf(page("cookies").html);
    for (const cookie of COOKIES) expect(text).toContain(cookie.name);
    expect(text).toContain("No analytics, advertising");
  });

  it("describe every personal detail an enquiry stores, and claim nothing it does not do", () => {
    const schema = readFileSync(path.join(BACKEND, "db/schema/enquiry.ts"), "utf8");
    const columns = [
      ...schema
        .slice(
          schema.indexOf('pgTable(\n  "enquiries"'),
          schema.indexOf("export const notificationKind"),
        )
        .matchAll(/\b(?:text|uuid|integer|timestamptz|date|time|enquiry[A-Za-z]+)\("([a-z_]+)"/g),
    ].map((match) => match[1]);
    const described: Record<string, string> = {
      name: "your name",
      email: "email address",
      project_type: "kind of space",
      location: "where it is",
      timeline: "when you would like to begin",
      budget: "approximate budget",
      preferred_contact: "how you would prefer to be contacted",
      phone: "phone number",
      request_type: "what you asked for",
      services: "the services it concerns",
      property_size: "the size of the property",
      preferred_date: "a date you would prefer",
      // Part of the preferred date; this site does not ask for it.
      preferred_time: "a date you would prefer",
      message: "your message",
      consented_at: "the time you agreed",
      submission_id: "a random reference",
    };
    const privacy = textOf(page("privacy").html);
    for (const column of columns) {
      if (["id", "reference", "status", "created_at", "updated_at"].includes(column ?? ""))
        continue;
      expect(described[column ?? ""], `column ${column} must be described`).toBeDefined();
      expect(privacy).toContain(described[column ?? ""]);
    }
    expect(ENQUIRY_FIELDS.length).toBeGreaterThan(0);
    // No network address or device is stored with an enquiry, and the notice says so.
    expect(columns).not.toContain("ip_address");
    expect(privacy).toContain("No record is kept of your network address or your device");
    expect(Object.keys(LEGAL_DOCUMENTS).sort()).toEqual(["cookies", "privacy", "terms"]);
  });
});
