import { readFileSync } from "node:fs";

import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { createRoutesStub, isRouteErrorResponse } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { manifestEntry } from "~/lib/media/manifest.server";
import { portfolioContent } from "~/lib/portfolio/content.server";
import {
  getProject,
  listProjects,
  onlyConceptStudies,
  portfolioCategories,
} from "~/lib/portfolio/portfolio.server";
import { portfolioSchema } from "~/lib/portfolio/schema.server";
import { disciplines } from "~/lib/studio/content.server";
import {
  dateInIndia,
  INTERESTS,
  PROPERTY_SIZES,
  readEnquiryForm,
  toApiEnquiry,
} from "~/lib/enquiry/form";
import Contact, { action as contactAction, loader as contactLoader } from "~/routes/contact";
import Expertise, { loader as expertiseLoader } from "~/routes/expertise";
import Project, { loader as projectLoader, meta as projectMeta } from "~/routes/project";
import Projects, { loader as projectsLoader, meta as projectsMeta } from "~/routes/projects";
import Studio, { loader as studioLoader } from "~/routes/studio";

type Args<T> = T extends (args: infer A) => unknown ? A : never;

/** Renders a route component on the server with the loader data it would receive. */
function render(
  path: string,
  Component: () => ReactNode,
  loaderData: unknown,
  actionData?: unknown,
): string {
  const Stub = createRoutesStub([{ id: "page", path: path.split("?")[0] ?? path, Component }]);
  return renderToString(
    <Stub
      initialEntries={[path]}
      hydrationData={{
        loaderData: { page: loaderData },
        ...(actionData === undefined ? {} : { actionData: { page: actionData } }),
      }}
    />,
  );
}

const textOf = (html: string): string =>
  html
    // React's markers between adjacent text fragments are not text.
    .replaceAll("<!-- -->", "")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

describe("portfolio content", () => {
  it("is valid against the content model", () => {
    expect(portfolioSchema.safeParse(portfolioContent).success).toBe(true);
  });

  it("publishes only concept studies until a commission is approved, and never dates or places them", () => {
    expect(onlyConceptStudies()).toBe(true);
    for (const project of portfolioContent.projects) {
      expect(project.kind, project.slug).toBe("concept_study");
      expect(project.year, project.slug).toBeNull();
      expect(project.location, project.slug).toBeNull();
    }
  });

  it("refuses a concept study that claims a year or a location", () => {
    const [first] = portfolioContent.projects;
    if (first === undefined) throw new Error("no projects");
    const result = portfolioSchema.safeParse({
      ...portfolioContent,
      projects: [{ ...first, location: "Mumbai" }],
    });
    expect(result.success).toBe(false);
  });

  it("uses only licensed, credited editorial photographs, never shop demonstration images", () => {
    const keys = portfolioContent.projects.flatMap((project) => [
      project.cover.key,
      ...project.spreads.flatMap((spread) =>
        spread.layout === "pair"
          ? spread.images.map((image) => image.key)
          : spread.layout === "text"
            ? []
            : [spread.image.key],
      ),
    ]);
    const all = [...keys, ...disciplines.map((discipline) => discipline.image)];
    for (const key of all) {
      const entry = manifestEntry(key);
      expect(entry, key).toBeDefined();
      expect(entry?.category, key).toBe("editorial");
      expect(entry?.creator.length, key).toBeGreaterThan(0);
      expect(entry?.license.url, key).toMatch(/^https:\/\//);
      expect(entry?.evidence.length, key).toBeGreaterThan(1);
    }
  });

  it("lists only categories that have published projects, with counts", () => {
    const categories = portfolioCategories();
    expect(categories.map((category) => category.slug)).toEqual([
      "residential",
      "hospitality",
      "interior-architecture",
      "material-study",
    ]);
    expect(categories.find((category) => category.slug === "residential")?.count).toBe(2);
    expect(listProjects("residential").map((project) => project.slug)).toEqual([
      "the-morning-apartment",
      "concrete-and-wool",
    ]);
  });

  it("links each project to the next, wrapping round", () => {
    const projects = listProjects();
    const last = projects.at(-1);
    expect(getProject(projects[0]?.slug ?? "")?.next?.slug).toBe(projects[1]?.slug);
    expect(getProject(last?.slug ?? "")?.next?.slug).toBe(projects[0]?.slug);
  });
});

describe("projects index", () => {
  const load = (url: string) =>
    projectsLoader({ request: new Request(url) } as Args<typeof projectsLoader>);

  it("renders every published project with its category, and says they are concept studies", () => {
    const data = load("http://studio.test/projects");
    const html = render("/projects", Projects, data);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    for (const project of listProjects()) {
      expect(html).toContain(`href="/projects/${project.slug}"`);
      expect(html).toContain(project.title);
    }
    expect(html).toContain('data-testid="concept-notice"');
    expect(html).toMatch(/aria-current="page"[^>]*>All/);
  });

  it("filters by a category in the URL, and ignores one that does not exist", () => {
    const filtered = load("http://studio.test/projects?category=hospitality");
    expect(filtered.projects.map((project) => project.slug)).toEqual(["a-room-for-long-dinners"]);
    expect(filtered.active).toBe("hospitality");

    const unknown = load("http://studio.test/projects?category=castles");
    expect(unknown.projects).toHaveLength(listProjects().length);
    expect(unknown.active).toBeNull();
  });

  it("indexes the unfiltered page only", () => {
    const matches = [{ id: "root", loaderData: { origin: "https://studio.test" } }];
    const plain = projectsMeta({
      matches,
      loaderData: load("http://studio.test/projects"),
    } as unknown as Args<typeof projectsMeta>);
    const filtered = projectsMeta({
      matches,
      loaderData: load("http://studio.test/projects?category=residential"),
    } as unknown as Args<typeof projectsMeta>);
    expect(plain).not.toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(filtered).toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(filtered).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://studio.test/projects",
    });
  });
});

describe("project page", () => {
  const load = (slug: string) => projectLoader({ params: { slug } } as Args<typeof projectLoader>);

  it("tells the study's story with credited photographs and says what it is", () => {
    const data = load("the-morning-apartment");
    const html = render("/projects/the-morning-apartment", Project, data);
    const text = textOf(html);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(text).toContain("The Morning Apartment");
    expect(text).toContain("Concept study");
    expect(text).toContain("Concept studies, not completed projects.");
    expect(text).toContain("Sheer linen");
    // Every photograph carries its photographer's credit.
    const images = html.match(/<img[^>]*>/g) ?? [];
    expect(images.length).toBeGreaterThan(4);
    expect(html.match(/data-testid="photo-credit"/g)?.length).toBeGreaterThanOrEqual(5);
    // No invented facts.
    expect(text).not.toMatch(/\bLocation\b|\bYear\b|\bClient\b/);
    // Onward to the next study.
    expect(html).toContain(`href="/projects/${data.project.next?.slug ?? ""}"`);
  });

  it.each(["no-such-project", "Bad_Slug", "../etc"])("answers 404 for %s", (slug) => {
    try {
      load(slug);
      expect.unreachable();
    } catch (error) {
      expect(
        isRouteErrorResponse(error) ||
          (error as { init?: { status?: number } }).init?.status === 404,
      ).toBe(true);
    }
  });

  it("describes itself truthfully to search engines", () => {
    const data = load("thresholds");
    const meta = projectMeta({
      matches: [{ id: "root", loaderData: { origin: "https://studio.test" } }],
      loaderData: data,
    } as unknown as Args<typeof projectMeta>);
    expect(meta).toContainEqual({ title: `Thresholds — Working Title Studio` });
    expect(meta).toContainEqual({ property: "og:type", content: "article" });
    const json = meta
      .map(
        (entry) =>
          (entry as { "script:ld+json"?: { "@type"?: string; genre?: string } })["script:ld+json"],
      )
      .filter((entry) => entry !== undefined);
    expect(json.map((entry) => entry["@type"])).toEqual(["BreadcrumbList", "CreativeWork"]);
    expect(json[1]?.genre).toBe("Concept study");
  });
});

describe("expertise and studio pages", () => {
  it("describes each discipline with a path to an enquiry, and marks the copy as a draft", () => {
    const html = render("/expertise", Expertise, expertiseLoader());
    for (const discipline of disciplines) {
      expect(html).toContain(`id="${discipline.id}"`);
      expect(html).toContain(discipline.name);
    }
    expect(html.match(/href="\/contact"/g)?.length).toBeGreaterThanOrEqual(disciplines.length);
    expect(html).toContain('data-testid="draft-note"');
  });

  it("introduces the studio without inventing people, awards or an address", () => {
    const html = render("/studio", Studio, studioLoader());
    const text = textOf(html);
    expect(text).toContain("Principles");
    expect(text).toContain("Process");
    expect(html).toContain('data-testid="draft-note"');
    for (const claim of [/award/i, /founded/i, /years of experience/i, /our team of/i, /\+91/]) {
      expect(text).not.toMatch(claim);
    }
  });
});

describe("contact page", () => {
  const ORIGIN = "http://studio.test";
  const load = (query = "") =>
    contactLoader({ request: new Request(`${ORIGIN}/contact${query}`) } as Args<
      typeof contactLoader
    >);
  type Fields = Record<string, string | string[]>;
  const form = (fields: Fields) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields))
      for (const one of [value].flat()) body.append(name, one);
    return body;
  };
  const VALID = {
    submissionId: "3f9a21c0-b4d2-4e6f-8a1b-2c3d4e5f6a7b",
    name: "Asha Rao",
    email: "asha@example.in",
    phone: "",
    interests: ["renovation", "residential"],
    location: "Pune",
    message: "",
    consent: "yes",
    website: "",
  };
  const submit = (fields: Fields, origin: string | null = ORIGIN) =>
    contactAction({
      request: new Request(`${ORIGIN}/contact`, {
        method: "POST",
        headers: origin === null ? {} : { origin },
        body: form(fields),
      }),
    } as Args<typeof contactAction>) as Promise<{
      data: { status: string; reference?: string; errors?: Record<string, string> };
      init: { status: number } | null;
    }>;
  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => {
    const spy = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status, headers })),
    );
    vi.stubGlobal("fetch", spy);
    return {
      spy,
      sent: () =>
        JSON.parse(
          (spy.mock.calls[0] as unknown as [URL, RequestInit])[1].body as string,
        ) as Record<string, unknown>,
    };
  };
  const RECEIVED = { data: { received: true, reference: "E-3F9A21C0B4" } };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is one form, with every field labelled and only the necessary ones required", () => {
    const html = render("/contact", Contact, load());
    expect(textOf(html)).toContain("Let’s create something extraordinary.");
    for (const id of [
      "name",
      "email",
      "phone",
      "location",
      "message",
      "budget",
      "propertySize",
      "preferredDate",
      "consent",
    ]) {
      expect(html).toMatch(new RegExp(`<label[^>]*for="enquiry-${id}"`));
    }
    expect(html).toMatch(/<fieldset[^>]*>\s*<legend[^>]*>I’m interested in<\/legend>/);
    expect(html.match(/<input[^>]*name="interests"/g)).toHaveLength(INTERESTS.length);
    expect(INTERESTS.map((interest) => interest.label)).toEqual([
      "Residential interior design",
      "Commercial interior design",
      "Renovation",
      "Studio consultation",
      "Property / site visit",
    ]);
    // Budget, size and date wait behind one quiet line, closed on arrival.
    const details = /<details[^>]*>.*?<\/details>/s.exec(html)?.[0] ?? "";
    expect(details).not.toMatch(/^<details[^>]*\bopen\b/);
    expect([...details.matchAll(/name="([^"]+)"/g)].map((match) => match[1])).toEqual([
      "budget",
      "propertySize",
      "preferredDate",
    ]);
    // One submission ID per form served, one primary action, and no steps.
    expect(html).toMatch(/<input type="hidden" name="submissionId" value="[0-9a-f-]{36}"/);
    expect(html.match(/<button[^>]*>/g)).toHaveLength(1);
    expect(textOf(html)).toContain("Request a Consultation");
    const required = [...html.matchAll(/<(?:input|select|textarea)[^>]*\brequired\b[^>]*>/g)].map(
      (match) => /name="([^"]+)"/.exec(match[0])?.[1],
    );
    expect(required.sort()).toEqual(["consent", "email", "location", "name"]);
    expect(html).toContain('href="/privacy#enquiries"');
    // It offers no times, and says a date is only a preference.
    expect(textOf(html)).not.toMatch(/available|slot|book now/i);
    expect(textOf(html)).toContain("A preference only.");
  });

  it("arrives with the interest a link asked for, and ignores any other value", () => {
    const html = render("/contact", Contact, load("?interest=visit&interest=castle"));
    const checked = (html.match(/<input[^>]*name="interests"[^>]*>/g) ?? []).filter((input) =>
      input.includes("checked"),
    );
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="visit"');
  });

  it("is where each journey ends: home, studio and expertise lead here", () => {
    expect(render("/expertise", Expertise, expertiseLoader())).toContain(
      'href="/contact?interest=visit"',
    );
    const studio = render("/studio", Studio, studioLoader());
    expect(studio).toContain('href="/contact?interest=studio"');
    expect(textOf(studio)).toContain("Request a studio appointment");
  });

  it("refuses a post from another site before anything is sent", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(submit(VALID, "https://elsewhere.example")).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says the request was received only when the API stored it", async () => {
    const api = answer(201, RECEIVED);
    const result = await submit(VALID);
    expect(result.data).toEqual({
      status: "received",
      reference: "E-3F9A21C0B4",
      askedToMeet: false,
    });
    const [url, init] = api.spy.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toMatch(/\/api\/v1\/enquiries$/);
    expect(api.sent()).toEqual({
      submissionId: VALID.submissionId,
      name: "Asha Rao",
      email: "asha@example.in",
      phone: "",
      requestType: "design_consultation",
      services: ["residential_design", "renovation"],
      projectType: "residential",
      location: "Pune",
      message: "",
      budget: "",
      propertySize: "",
      preferredDate: "",
      consent: true,
    });
    expect((init.headers as Record<string, string>).origin).toBe(ORIGIN);

    const html = render("/contact", Contact, load(), result.data);
    expect(textOf(html)).toContain("Thank you for sharing your vision.");
    expect(textOf(html)).toContain("Your request has been received.");
    expect(textOf(html)).toContain("Reference E-3F9A21C0B4");
    expect(html).not.toContain("<form");
    // No promise of a reply time, no appointment, and no claim of an email sent.
    expect(textOf(html)).not.toMatch(/within|hours|days|email has been|emailed|confirmed|booked/i);
  });

  it.each([
    ["visit", "site_visit"],
    ["studio", "studio_appointment"],
  ])("sends a %s as a %s, and never calls it an appointment", async (interest, requestType) => {
    const api = answer(201, RECEIVED);
    const result = await submit({
      ...VALID,
      interests: [interest, "commercial"],
      budget: "40 lakh",
      propertySize: "1000_to_2000",
      preferredDate: dateInIndia(9),
    });
    expect(api.sent()).toMatchObject({
      requestType,
      services: ["commercial_design"],
      projectType: "other",
      budget: "40 lakh",
      propertySize: "1000_to_2000",
      preferredDate: dateInIndia(9),
    });
    expect(textOf(render("/contact", Contact, load(), result.data))).toContain(
      "No appointment has been made yet",
    );
  });

  it("speaks the API's language: every kind, service and size it sends is one the API accepts", () => {
    const schema = readFileSync(
      new URL("../../Backend/src/modules/enquiry/enquiry.schemas.ts", import.meta.url),
      "utf8",
    );
    for (const interest of INTERESTS) {
      const sent = toApiEnquiry(readEnquiryForm(form({ ...VALID, interests: [interest.value] })));
      for (const value of [sent.requestType, sent.projectType, ...sent.services])
        expect(schema).toContain(`"${value}"`);
    }
    for (const [size] of PROPERTY_SIZES) expect(schema).toContain(`"${size}"`);
  });

  it("confirms the same form sent twice without storing it twice (the API answers 200)", async () => {
    answer(200, RECEIVED);
    expect((await submit(VALID)).data).toMatchObject({
      status: "received",
      reference: "E-3F9A21C0B4",
    });
  });

  it("asks for what is missing before troubling the API, and keeps what was typed", async () => {
    const { spy } = answer(201, RECEIVED);
    const result = await submit({
      ...VALID,
      name: " ",
      phone: "call me",
      interests: [],
      preferredDate: dateInIndia(),
    });
    expect(result.init?.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
    expect(Object.keys(result.data.errors ?? {}).sort()).toEqual([
      "interests",
      "name",
      "phone",
      "preferredDate",
    ]);
    const html = render("/contact", Contact, load(), result.data);
    expect(html).toContain('data-testid="enquiry-problems"');
    for (const field of ["interests", "name", "phone", "preferredDate"])
      expect(html).toContain(`id="enquiry-${field}-error"`);
    expect(html).toContain('href="#enquiry-interest-residential"');
    expect(html).toContain('value="asha@example.in"');
    expect(html).toContain(VALID.submissionId);
    // The optional part is open, because something in it was filled in.
    expect(html).toMatch(/<details[^>]*\bopen\b/);
  });

  it("asks which meeting comes first when both are chosen", async () => {
    const result = await submit({ ...VALID, interests: ["studio", "visit"] });
    expect(result.data.errors).toEqual({
      interests: "Please choose a studio consultation or a visit, whichever comes first.",
    });
  });

  it("shows the API's own field errors beside the fields", async () => {
    answer(400, {
      error: {
        code: "VALIDATION_ERROR",
        details: [
          { path: "message", message: "Please include no more than 3 links." },
          { path: "services.0", message: "Please choose from the services listed." },
        ],
      },
    });
    const result = await submit({ ...VALID, message: "http://a http://b http://c http://d" });
    const html = render("/contact", Contact, load(), result.data);
    expect(html).toContain('id="enquiry-message-error"');
    expect(html).toMatch(/<textarea[^>]*aria-invalid="true"/);
    expect(html).toContain('id="enquiry-interests-error"');
  });

  it("says plainly that nothing was sent when the API cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await submit(VALID);
    expect(result.init?.status).toBe(503);
    const html = render("/contact", Contact, load(), result.data);
    expect(textOf(html)).toContain("could not be sent just now, and nothing was stored");
    expect(textOf(html)).not.toContain("Thank you");
  });

  it("passes on a rate limit as a request to wait", async () => {
    answer(429, { error: { code: "TOO_MANY_ATTEMPTS" } }, { "retry-after": "3600" });
    const result = await submit(VALID);
    expect(result.init?.status).toBe(429);
    expect(result.data.status).toBe("limited");
  });

  it("passes the hidden field on, so the API can refuse what people never fill in", async () => {
    const api = answer(400, { error: { details: [{ path: "form", message: "No." }] } });
    await submit({ ...VALID, website: "https://spam.example" });
    expect(api.sent()).toMatchObject({ website: "https://spam.example" });
  });
});
