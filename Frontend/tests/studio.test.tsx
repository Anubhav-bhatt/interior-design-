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
  const form = (fields: Record<string, string>) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return body;
  };
  const VALID = {
    submissionId: "3f9a21c0-b4d2-4e6f-8a1b-2c3d4e5f6a7b",
    name: "Asha Rao",
    email: "asha@example.in",
    projectType: "residential",
    location: "Pune",
    timeline: "",
    message: "A two-bedroom apartment with a long living room facing east.",
    consent: "yes",
    website: "",
  };
  const submit = (fields: Record<string, string>, origin: string | null = ORIGIN) =>
    contactAction({
      request: new Request(`${ORIGIN}/contact`, {
        method: "POST",
        headers: origin === null ? {} : { origin },
        body: form(fields),
      }),
    } as Args<typeof contactAction>);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders a labelled form whose only required fields are the necessary ones", () => {
    const html = render("/contact", Contact, contactLoader());
    for (const id of [
      "name",
      "email",
      "projectType",
      "location",
      "timeline",
      "budget",
      "phone",
      "message",
      "consent",
    ]) {
      expect(html).toMatch(new RegExp(`<label[^>]*for="enquiry-${id}"`));
    }
    // Preferred contact is a labelled group of two choices, email first and chosen.
    expect(html).toMatch(/<fieldset[^>]*>\s*<legend[^>]*>How should we reply\?<\/legend>/);
    const radios = html.match(/<input[^>]*name="preferredContact"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain('value="email"');
    expect(radios[0]).toContain("checked");
    expect(radios[1]).not.toContain("checked");
    // One submission ID per form served.
    expect(html).toMatch(/<input type="hidden" name="submissionId" value="[0-9a-f-]{36}"/);
    const required = [...html.matchAll(/<(?:input|select|textarea)[^>]*\brequired\b[^>]*>/g)].map(
      (match) => /name="([^"]+)"/.exec(match[0])?.[1],
    );
    expect(required.sort()).toEqual([
      "consent",
      "email",
      "location",
      "message",
      "name",
      "projectType",
    ]);
    expect(html).toContain("(optional)");
    expect(html).toContain("not be added to a mailing list");
    expect(html).toContain('href="/privacy#enquiries"');
  });

  it("refuses a post from another site before anything is sent", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(submit(VALID, "https://elsewhere.example")).rejects.toMatchObject({
      init: { status: 403 },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says the enquiry was received only when the API stored it", async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ data: { received: true, reference: "E-3F9A21C0B4" } }), {
          status: 201,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const result = (await submit(VALID)) as { data: { status: string; firstName: string } };
    expect(result.data).toEqual({
      status: "received",
      firstName: "Asha",
      reference: "E-3F9A21C0B4",
      preferredContact: "email",
    });

    const [url, init] = fetchSpy.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toMatch(/\/api\/v1\/enquiries$/);
    expect(JSON.parse(init.body as string)).toEqual({
      submissionId: VALID.submissionId,
      name: "Asha Rao",
      email: "asha@example.in",
      projectType: "residential",
      location: "Pune",
      timeline: null,
      budget: "",
      preferredContact: "email",
      phone: "",
      message: VALID.message,
      consent: true,
    });
    expect((init.headers as Record<string, string>).origin).toBe(ORIGIN);

    const html = render("/contact", Contact, contactLoader(), result.data);
    expect(textOf(html)).toContain("Thank you, Asha.");
    expect(textOf(html)).toContain("Your enquiry has been received.");
    expect(textOf(html)).toContain("Reference E-3F9A21C0B4");
    // No promise of a reply time unless the studio has made one, and no claim of an email sent.
    expect(textOf(html)).not.toMatch(/within|hours|days|email has been sent|we have emailed/i);
  });

  it("confirms the same form sent twice without storing it twice (the API answers 200)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ data: { received: true, reference: "E-3F9A21C0B4" } }), {
            status: 200,
          }),
        ),
      ),
    );
    const result = (await submit(VALID)) as { data: { status: string; reference: string } };
    expect(result.data).toMatchObject({ status: "received", reference: "E-3F9A21C0B4" });
  });

  it("shows the API's field errors beside the fields, and keeps what was typed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: "VALIDATION_ERROR",
                message: "The request is invalid.",
                details: [
                  {
                    path: "message",
                    message: "Please tell us a little more: at least 20 characters.",
                  },
                ],
              },
            }),
            { status: 400 },
          ),
        ),
      ),
    );
    const result = (await submit({ ...VALID, message: "Too short" })) as {
      data: unknown;
      init: { status: number };
    };
    expect(result.init.status).toBe(400);
    const html = render("/contact", Contact, contactLoader(), result.data);
    expect(html).toContain('data-testid="enquiry-problems"');
    expect(html).toContain('id="enquiry-message-error"');
    expect(html).toMatch(/aria-describedby="enquiry-message-hint enquiry-message-error"/);
    expect(html).toMatch(/<textarea[^>]*aria-invalid="true"[^>]*>Too short<\/textarea>/);
    expect(html).toContain('value="Asha Rao"');
  });

  it("says plainly that nothing was sent when the API cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = (await submit(VALID)) as { data: unknown; init: { status: number } };
    expect(result.init.status).toBe(503);
    const html = render("/contact", Contact, contactLoader(), result.data);
    expect(textOf(html)).toContain("could not be sent just now, and nothing was stored");
    expect(textOf(html)).not.toContain("Thank you");
  });

  it("passes on a rate limit as a request to wait", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { code: "TOO_MANY_ATTEMPTS" } }), {
            status: 429,
            headers: { "retry-after": "3600" },
          }),
        ),
      ),
    );
    const result = (await submit(VALID)) as { data: { status: string }; init: { status: number } };
    expect(result.init.status).toBe(429);
    expect(result.data.status).toBe("limited");
  });
});
