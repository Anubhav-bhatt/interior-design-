import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { SiteFooter } from "~/components/layout/SiteFooter";
import { SiteHeader } from "~/components/layout/SiteHeader";
import routes from "~/routes";
import { primaryNavigation, site } from "~/lib/site";
import { taglineLines } from "~/lib/studio/tagline";
import Home, { loader, type HomeData } from "~/routes/home";

/**
 * Server-renders the page shell the same way the document does, minus <html>,
 * with the homepage's real loader data unless another value is given.
 */
function renderHomepage(loaderData: HomeData = loader()): string {
  const Stub = createRoutesStub([
    {
      id: "home",
      path: "/",
      Component: () => (
        <>
          <SiteHeader />
          <main id="main">
            <Home />
          </main>
          <SiteFooter />
        </>
      ),
    },
  ]);
  return renderToString(
    <Stub initialEntries={["/"]} hydrationData={{ loaderData: { home: loaderData } }} />,
  );
}

/** Every path the site's route configuration can serve, as patterns. */
function servedPaths(): RegExp[] {
  const patterns: RegExp[] = [/^\/$/];
  const walk = (entries: typeof routes, prefix = ""): void => {
    for (const entry of entries) {
      if (entry.path !== undefined) {
        const path = `${prefix}/${entry.path}`.replaceAll("//", "/");
        patterns.push(new RegExp(`^${path.replaceAll(/:[a-z]+/gi, "[a-z0-9-]+")}$`));
      }
      if (entry.children !== undefined) walk(entry.children, prefix);
    }
  };
  walk(routes);
  return patterns;
}

describe("homepage (server-rendered)", () => {
  const html = renderHomepage();

  it("says at once that this is an interior design studio, in one top-level heading", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>.*Spaces shaped.*around life\..*<\/h1>/s);
    expect(html).toContain("Interior Architecture &amp; Design");
    expect(html).not.toMatch(/rugs and carpets for/i);
  });

  it("keeps the headline's words apart for assistive technology", () => {
    const heading = /<h1[^>]*>(.*?)<\/h1>/s.exec(html)?.[1] ?? "";
    expect(
      heading
        .replaceAll(/<[^>]+>/g, "")
        .replaceAll(/\s+/g, " ")
        .trim(),
    ).toBe("Spaces shaped around life.");
  });

  it("exposes the semantic landmarks", () => {
    expect(html).toMatch(/<header[\s>]/);
    expect(html).toMatch(/<main[\s>]/);
    expect(html).toMatch(/<footer[\s>]/);
    expect(html).toMatch(/<nav[^>]*aria-label="Primary"/);
  });

  it("links the brand to the home page with an accessible name", () => {
    expect(html).toContain(`aria-label="${site.name} — home"`);
  });

  it("puts the studio first in the navigation and the shop after it, quieter", () => {
    expect(primaryNavigation.map((item) => item.label)).toEqual([
      "Projects",
      "Expertise",
      "Studio",
      "Contact",
    ]);
    const nav = /<nav[^>]*aria-label="Primary"[^>]*>(.*?)<\/nav>/s.exec(html)?.[1] ?? "";
    const order = ["/projects", "/expertise", "/studio", "/contact", "/shop"].map((href) =>
      nav.indexOf(`href="${href}"`),
    );
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("does not show shop utilities on studio pages while the bag is empty", () => {
    expect(html).not.toContain('popovertarget="site-search"');
    expect(html).not.toContain('data-testid="bag-link"');
  });

  it("only links to pages that exist", () => {
    const served = servedPaths();
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)]
      .map((match) => match[1] ?? "")
      .filter((href) => href.startsWith("/") && !href.startsWith("//"));
    expect(hrefs.length).toBeGreaterThan(10);
    for (const href of hrefs) {
      const path = href.split(/[?#]/)[0] ?? "";
      if (path.startsWith("/images/")) continue;
      expect(
        served.some((pattern) => pattern.test(path)),
        `no route serves ${href}`,
      ).toBe(true);
    }
  });

  it("wires the mobile menu button to a native popover", () => {
    expect(html).toMatch(/<button[^>]*popovertarget="site-menu"/i);
    expect(html).toMatch(
      /<nav[^>]*id="site-menu"[^>]*popover="auto"|<nav[^>]*popover="auto"[^>]*id="site-menu"/,
    );
  });

  it("opens with the licensed photograph, fetched first, art-directed for phones and credited", () => {
    const image = /<img[^>]*>/.exec(html)?.[0] ?? "";
    expect(image).toMatch(/fetchpriority="high"/i);
    expect(image).toMatch(/width="\d+"/);
    expect(image).toMatch(/height="\d+"/);
    expect(image).toContain('alt="A dim room with a dark pendant lamp');
    // The tall crop serves phones and any upright screen (a tablet held upright),
    // because the photograph fills a frame as tall as the screen.
    const narrow = "(max-width: 47.99rem), (orientation: portrait)";
    const wide = "(min-width: 48rem) and (orientation: landscape)";
    expect(html).toContain(`media="${narrow}" type="image/avif"`);
    expect(html).toMatch(/<source[^>]*srcSet="[^"]*\.tall\.w1600\.avif 1600w/);
    // Each screen preloads exactly one file: the two preloads' media never overlap.
    const preloads = html.match(/<link rel="preload" as="image"[^>]*>/g) ?? [];
    expect(preloads.some((link) => link.includes(`media="${narrow}"`))).toBe(true);
    expect(preloads.some((link) => link.includes(`media="${wide}"`))).toBe(true);
    expect(html).toContain("Reference photograph by");
    expect(html).toContain("Florian Pérennès");
  });

  it("rests the expertise preview on a photograph not already shown on the page", () => {
    const data = loader();
    const elsewhere = [
      data.hero?.wide,
      data.intro,
      ...data.studies.flatMap((study) => [study.cover, study.coverPortrait]),
    ].map((item) => item?.credit?.anchor);
    const resting = data.disciplines[data.restingDiscipline];
    expect(resting?.photo?.credit?.anchor).toBeDefined();
    expect(elsewhere).not.toContain(resting?.photo?.credit?.anchor);
    // Exactly one preview is marked, and it is the one chosen.
    expect(html.match(/data-resting=""/g)).toHaveLength(1);
  });

  it("presents concept studies as concept studies", () => {
    expect(html).toContain("Selected studies");
    expect(html).toContain('data-testid="concept-notice"');
    expect(html).toContain("Concept studies, not completed projects.");
    expect(html.match(/Concept study/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("makes no claims the studio has not verified", () => {
    const text = html.replaceAll(/<[^>]+>/g, " ");
    for (const claim of [
      /award/i,
      /clients include/i,
      /years of experience/i,
      /founded in/i,
      /testimonial/i,
      /★/,
      /\+91/,
    ]) {
      expect(text).not.toMatch(claim);
    }
  });

  it("keeps the focused sequence: hero, work, philosophy, expertise, enquiry", () => {
    const order = [
      'aria-labelledby="hero-heading"',
      'aria-labelledby="work-heading"',
      'aria-labelledby="intro-heading"',
      'aria-labelledby="expertise-heading"',
      'aria-labelledby="enquiry-band-heading"',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((position) => position > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // One action over the photograph; enquiring is offered by the header and further down.
    const hero = html.slice(order[0], order[1]);
    expect(hero.match(/<a /g)).toHaveLength(2); // "Explore projects" and the photograph's credit
    expect(hero).toContain('href="/projects"');
  });

  it("takes its headline from the business profile, in two balanced lines", () => {
    expect(taglineLines("Spaces shaped around life.")).toEqual(["Spaces shaped", "around life."]);
    expect(taglineLines("Light")).toEqual(["Light"]);
    const heading = /<h1[^>]*>(.*?)<\/h1>/s.exec(html)?.[1] ?? "";
    expect(heading.replaceAll(/<[^>]+>/g, "")).toBe(site.tagline);
  });

  it("invites an enquiry", () => {
    expect(html).toContain('href="/contact"');
    expect(html).toContain("Request a consultation");
  });

  it("falls back to plain panels, never broken images, when a photograph is missing", () => {
    const fallback = renderHomepage({
      ...loader(),
      hero: null,
      intro: null,
    });
    expect(fallback).toContain('data-testid="picture-placeholder"');
    expect(fallback).toMatch(/<h1[^>]*>.*Spaces shaped.*<\/h1>/s);
  });
});
