# Project Context

## Scope

**Business pivot (Phase 08).** The project began as an e-commerce platform for carpets and rugs. It is now the website of an **interior architecture and design studio**. Its purposes, in order:

1. communicate a distinctive studio identity;
2. present the studio's work;
3. explain the studio's services;
4. build trust through the quality of the presentation;
5. turn qualified visitors into project enquiries;
6. be a pleasure to browse.

The commerce built in Phases 03–07 (catalogue, discovery, accounts, bag) is kept, unchanged in function, as a **secondary shop**. It no longer leads the navigation or the homepage.

- **Market:** India; English (`en-IN`); shop prices in INR.
- **Positioning:** an internationally competitive, ultra-premium studio; original, calm, photography-led, never a template.

## Design direction: Spatial Cinema (Phase 08)

A digital architectural exhibition: photography of space, light and material carries the identity; a light serif set large carries the voice; the interface recedes; motion explains where things come from and where they go.

| Token        | Value     | Use                                                      |
| ------------ | --------- | -------------------------------------------------------- |
| Ivory        | `#F3F0EA` | Page background                                          |
| Gallery      | `#FBFAF7` | Raised surfaces, form fields                             |
| Stone        | `#D6D0C6` | Image beds, placeholders, the enquiry band               |
| Graphite     | `#20211F` | Text, dark bands, primary buttons (14.2:1 on ivory)      |
| Mist         | `#5F5E58` | Secondary text (5.7:1)                                   |
| Smoked Olive | `#596158` | The one accent: focus, hover, current page (5.6:1)       |
| Muted Bronze | `#A3917B` | Ornament on light; text on dark only (5.3:1 on graphite) |
| Alert        | `#8B3A2F` | Errors only (6.7:1)                                      |

- **Type:** Newsreader (light, at display sizes up to 120px) and Manrope, both already self-hosted; no new font.
- **Layout:** a 1760px studio frame; asymmetric 12-column editorial grids; generous space between sections, tight space within them.
- **Header:** one slim row (56/64px); wordmark left; Projects · Expertise · Studio · Contact; a quieter "Shop" after a hairline; transparent over the homepage photograph.
- **Motion:** CSS and IntersectionObserver only, plus the View Transitions API for project navigation; nothing blocks content; nothing is hidden without JavaScript; all of it off under reduced motion.

Usage rules are in [Frontend/DESIGN.md](Frontend/DESIGN.md). The earlier directions are recorded below for history; their colour names survive as aliases used by the shop's components.

## Earlier design direction: Modern Heritage Gallery (Phases 04.6–07)

Phase 04.6 replaced the original "Quiet Architectural Luxury" palette with **Contemporary Architectural Luxury × Modern Heritage × Editorial E-Commerce**:

- warm, gallery-like light surfaces;
- espresso-dark editorial sections;
- oxblood as the signature accent;
- antique brass for fine rules and numbering.

It stays minimal, spacious and product-led, and copies no competitor.

| Token          | Value     | Use                                                                   |
| -------------- | --------- | --------------------------------------------------------------------- |
| Warm Porcelain | `#F6F1E9` | Page background                                                       |
| Paper White    | `#FFFCF7` | Raised surfaces, panels                                               |
| Warm Sand      | `#E8DED1` | Quiet fills, image mats                                               |
| Dark Espresso  | `#25211F` | Primary text, dark sections, primary actions                          |
| Deep Charcoal  | `#302B29` | Secondary dark surfaces                                               |
| Muted Text     | `#625B54` | Secondary text on light (5.9:1)                                       |
| Oxblood        | `#63383E` | Signature accent, focus ring on light, selected states (8.6:1)        |
| Antique Brass  | `#AF9268` | Rules and numerals; text only on dark (5.4:1), never on light (2.6:1) |
| Warm Taupe     | `#9A8B7D` | Secondary text on dark only (4.8:1); ornament on light                |
| Soft Sage      | `#68776B` | Availability marks only (4.2:1, not body text)                        |
| Fine Border    | `#DCD1C3` | Hairline separators on light (decorative)                             |

**Phase 05.1 refinement: compact and customer-first.** The palette is unchanged; how it is used changed.

- **Principle:** compact components, generous composition, minimal text. The product is the hero.
- **Five-second rule:** the homepage headline names the product ("Rugs and carpets for the modern Indian home."), with one sentence and one "Shop all rugs" action. Product pages put image, name, price, availability, colour and size first; everything else sits behind disclosures.
- **Surfaces:** pages are light throughout. Espresso is used only for the compact footer and the zoom view, and the dark hero, Principles band and full-screen menu are gone. The focus ring is oxblood on light and brass on dark.
- **Type:**
  - Newsreader for names and headings; Manrope for interface text.
  - Headings: hero 34–60px, page and section headings 24–40px, product name 24–34px, card names 17px.
  - Labels: 12px in sentence case. Uppercase only in the wordmark.
- **No editorial numbering:** numbered sections, oversized numerals and image mats were removed.
- **Layout:** 1440px maximum content width; gutters 16px on phones to 64px on wide screens; a sticky 56px (phone) / 64px header.
- **Detail:** hairline borders, no shadows, 2px corner radius, short transitions, reduced motion honoured.

**Phase 07 refinement: the shopping journey.** Same palette and type; the changes serve one path: see the piece, choose a size, add it, review the bag.

- **Header:** brand; Shop · Collections · Our approach; then Search, Account and Bag. On phones: menu, brand, Search and Bag, with Account in the menu. The bag's count is a small numeral over the icon's corner, outside the layout, so the header never changes size.
- **Product page:** name, price and availability, then choices, then one "Add to bag". A product made in one colour states it beside the materials instead of offering a choice of one. The confirmation is a line of text under the button with "View bag".
- **Bag:** a 420px drawer on larger screens and a full sheet on phones, and a `/cart` page. Thumbnail, name, colour and size, quantity, price, Remove; one figure labelled "Subtotal". No checkout button exists, and the page says checkout is not open.

Usage rules are in [Frontend/DESIGN.md](Frontend/DESIGN.md).

Tokens are defined once in `Frontend/app/styles/tokens.css`. Usage rules are in [Frontend/DESIGN.md](Frontend/DESIGN.md).

## Technology decisions

| Decision                | Choice                                                                                                                                         | Reason                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture            | Modular monolith, two apps                                                                                                                     | Simplest structure that keeps frontend and backend separable                                                                                                                                                                                                                                                                                                                                        |
| Frontend                | React Router 8 Framework Mode, SSR                                                                                                             | Approved; server-rendered HTML for performance and SEO                                                                                                                                                                                                                                                                                                                                              |
| Styling                 | Tailwind CSS 4, CSS-first tokens                                                                                                               | Approved; one token source, no runtime styling cost                                                                                                                                                                                                                                                                                                                                                 |
| Backend                 | Express 5, Zod 4, pino, helmet                                                                                                                 | Approved; small and conventional                                                                                                                                                                                                                                                                                                                                                                    |
| Database                | PostgreSQL 18                                                                                                                                  | Approved; authoritative transactional store                                                                                                                                                                                                                                                                                                                                                         |
| Node.js                 | Target 26 LTS, minimum 24 LTS                                                                                                                  | Every dependency supports both. The development machine has 24.19.0 installed, so `engines` allows `>=24`; the suite was also run on 26.13.1                                                                                                                                                                                                                                                        |
| TypeScript              | 6.0.x, not 7.0                                                                                                                                 | `typescript-eslint` 8 supports TypeScript `<6.1`. Move to 7 when the linter does                                                                                                                                                                                                                                                                                                                    |
| ESLint                  | 10, type-aware                                                                                                                                 | `eslint-plugin-jsx-a11y` does not yet support ESLint 10, so it is not installed; accessibility is checked with Lighthouse/axe and browser tests instead                                                                                                                                                                                                                                             |
| Backend dev runner      | Node's built-in type stripping                                                                                                                 | No extra runner dependency; production still uses compiled output                                                                                                                                                                                                                                                                                                                                   |
| Request logging         | Small in-house middleware on pino                                                                                                              | One log line per request with full control over what is recorded                                                                                                                                                                                                                                                                                                                                    |
| Backend HTTP tests      | Real server + `fetch`                                                                                                                          | Exercises the true network path with no extra test dependency                                                                                                                                                                                                                                                                                                                                       |
| Local database port     | 5433                                                                                                                                           | Avoids clashing with a locally installed PostgreSQL on 5432                                                                                                                                                                                                                                                                                                                                         |
| Schema and migrations   | Drizzle ORM 0.45 and Drizzle Kit 0.31                                                                                                          | Approved. The stable line, not the 1.0 release candidate. Drizzle Kit only generates SQL; the project's own command applies it                                                                                                                                                                                                                                                                      |
| Identifiers             | UUIDv7 from PostgreSQL 18                                                                                                                      | Time-ordered, so indexes stay compact; not enumerable                                                                                                                                                                                                                                                                                                                                               |
| Money                   | `bigint` paise plus a currency column                                                                                                          | Exact arithmetic; no price can overflow; orders can snapshot currency later                                                                                                                                                                                                                                                                                                                         |
| Pagination              | Keyset cursors, limit 1–48                                                                                                                     | Constant cost at any depth and stable while the catalogue changes. No page numbers or totals                                                                                                                                                                                                                                                                                                        |
| Catalogue reads         | One read-only snapshot transaction per request                                                                                                 | One connection per request, consistent data, and the public API cannot write                                                                                                                                                                                                                                                                                                                        |
| One-of-a-kind rule      | Composite foreign keys and a partial unique index                                                                                              | Enforced by PostgreSQL without triggers, safe under concurrent writes                                                                                                                                                                                                                                                                                                                               |
| Public availability     | `in_stock` / `out_of_stock` / `unavailable`                                                                                                    | Stock quantities are never exposed                                                                                                                                                                                                                                                                                                                                                                  |
| Integration tests       | Disposable databases cloned from a migrated template                                                                                           | Real PostgreSQL behaviour; parallel-safe; cannot touch development data                                                                                                                                                                                                                                                                                                                             |
| Storefront data         | Server loaders, one API request per page                                                                                                       | Complete HTML before JavaScript; API address stays on the server; no client data library                                                                                                                                                                                                                                                                                                            |
| API contract            | Zod schemas in the frontend, tested against captured API responses                                                                             | A changed API fails tests and pages answer 503, rather than rendering wrong data                                                                                                                                                                                                                                                                                                                    |
| Variant selection       | `?variant=<SKU>` in the URL, options as links                                                                                                  | Shareable, works without JavaScript, never silently shows another price                                                                                                                                                                                                                                                                                                                             |
| Load more               | Links to the next cursor, appended in the browser by a client loader                                                                           | Crawlable, back-button-safe, never loads the whole catalogue                                                                                                                                                                                                                                                                                                                                        |
| Gallery                 | Scroll-snap strip, anchor thumbnails, native `<dialog>` zoom                                                                                   | Accessible and touch-friendly without a carousel dependency                                                                                                                                                                                                                                                                                                                                         |
| Media delivery          | One server-side resolver from storage key to URLs; `local` or `cloudinary`                                                                     | Keys stay stable while providers change; no credential needed                                                                                                                                                                                                                                                                                                                                       |
| Database roles          | Group role granted by migration, login role provisioned by command                                                                             | Grants are reviewed SQL; passwords never enter version control                                                                                                                                                                                                                                                                                                                                      |
| Image sources           | Wikimedia Commons only, through its API                                                                                                        | The only checked source whose terms allow scripted access; every file carries machine-readable licence data and a published checksum. Pexels and Unsplash prohibit scripted access outside their APIs                                                                                                                                                                                               |
| Image delivery          | AVIF and WebP derivatives committed under `public/images`, 4:5 crops                                                                           | Builds without network access; served from the site until a CDN is chosen                                                                                                                                                                                                                                                                                                                           |
| Demonstration images    | Only on `synthetic-` products, always labelled, alt text says "not this product"                                                               | Lets the storefront be reviewed with photographs without misrepresenting any product                                                                                                                                                                                                                                                                                                                |
| Shopping bag            | Carts in PostgreSQL; guests identified by an opaque cookie stored as SHA-256                                                                   | Persists across visits and devices (for customers) with no client storage; a database copy cannot open a bag; no cart ID is ever a credential                                                                                                                                                                                                                                                       |
| Bag count in header     | A second HttpOnly cookie holding only the number of pieces                                                                                     | Every page shows the count without a request to the API; pages are marked private so shared caches never mix visitors                                                                                                                                                                                                                                                                               |
| Stock and the bag       | The bag reads stock and never reserves it                                                                                                      | Reservation belongs to checkout, under the inventory rules in ARCHITECTURE.md; a bag that held stock would let abandoned bags block sales                                                                                                                                                                                                                                                           |
| Bag drawer              | Native modal `<dialog>`, loaded on open                                                                                                        | Focus containment, Escape and focus return come from the browser; prices and availability are current each time it opens                                                                                                                                                                                                                                                                            |
| Portfolio storage (08)  | Validated source files (Zod), shaped as the tables they would become                                                                           | No admin module exists to write projects; photographs already live in a file manifest; studio pages keep working when the API or database is down. Moving to PostgreSQL is mechanical (ARCHITECTURE.md)                                                                                                                                                                                             |
| Truthful portfolio (08) | `kind` is `commission` or `concept_study`; concept studies cannot carry a year or location                                                     | No completed project or studio photography has been supplied, so the portfolio shows labelled concept studies only                                                                                                                                                                                                                                                                                  |
| Enquiries (08)          | PostgreSQL table; the API role may only `INSERT` (seven columns)                                                                               | Server-side persistence without giving the public API the ability to list or alter enquiries; no email provider is configured, so nothing claims an email was sent                                                                                                                                                                                                                                  |
| Spam protection (08)    | Hidden field, strict validation (at most 3 links), PostgreSQL rate limits by hashed email and (behind a trusted proxy) client                  | No third-party service or script; no personal data in counters or logs                                                                                                                                                                                                                                                                                                                              |
| Studio photography (08) | Wikimedia Commons imports of pre-June-2017 (CC0) Unsplash photographs, with archive evidence                                                   | Commons is the only source whose terms allow scripted retrieval; each file is SHA-1 verified; the CC0 date is evidenced per photo (Internet Archive capture or the upload time in Unsplash's image id). Phase 08.1 downloaded the byte-identical originals from the Internet Archive, with the owner's authorisation, while Wikimedia rate-limited this network; Commons remains the licence source |
| Editorial crops (08)    | Native proportions plus named alternates (`portrait`, `tall`)                                                                                  | Art direction for phones without over-downloading; credits follow the photograph                                                                                                                                                                                                                                                                                                                    |
| Motion (08)             | CSS + IntersectionObserver + View Transitions; no animation library                                                                            | No JavaScript weight, no blocking, reduced-motion support everywhere                                                                                                                                                                                                                                                                                                                                |
| View transitions (08)   | React Router's `viewTransition` (deprecated in 8.5), confined to one module                                                                    | React's `<ViewTransition>` needs the router's `useTransitions` mode, which changes every navigation in the shop too; deferred until it can be regression-tested                                                                                                                                                                                                                                     |
| Business profile (09)   | One typed file of facts, each `confirmed` (with source), `draft` or `missing`; validated at start-up                                           | No CMS is needed to replace the placeholder identity; nothing missing can leak onto a page; `npm run business:checklist` tells the owner exactly what to supply                                                                                                                                                                                                                                     |
| Enquiry lifecycle (09)  | Submission ID for idempotency; a transactional outbox filled by a trigger; delivery and reading by an operator command with the migration role | An enquiry can never be lost to an email outage or stored twice; the API stays insert-only; no browser admin is invented while no operator authorisation model exists                                                                                                                                                                                                                               |
| Real projects (09)      | Commissions are content with a publication record; media category `project` for the studio's own photography                                   | The first real project needs no new components or CMS; the rules keep reference photography and built work apart                                                                                                                                                                                                                                                                                    |
| Launch readiness (10)   | Security headers in the storefront's own server entry; an email transport that is switched off; jobs as commands under PostgreSQL locks        | Nothing depends on a provider that has not been chosen; nothing can send, migrate or go public by accident                                                                                                                                                                                                                                                                                          |
| Legal pages (09)        | Drafts written against the code, with visible placeholders for unconfirmed facts, `noindex` until approved                                     | Accurate now, without inventing a legal entity, retention period, jurisdiction or provider                                                                                                                                                                                                                                                                                                          |

## Approved constraints

- Exactly two application folders: `Frontend/` and `Backend/`. One package manager (npm), one lockfile.
- Pricing, inventory and order calculations are server-authoritative.
- Customer authentication uses revocable server-side sessions (implemented in Phase 06). The initial method is email and password; the schema keeps credentials separate so verified email links, mobile OTP or passkeys can be added. SMS OTP needs a verified provider and agreed security requirements first.
- Background jobs start on PostgreSQL; no Redis until measurements justify it.
- Payments via Razorpay; logistics providers must be replaceable.
- Performance, security, accessibility and regression tests are mandatory gates for every phase.
- No fabricated inventory, reviews, delivery promises or origin claims. No hotlinked or unlicensed imagery.
- No commits, pushes or deployments without explicit authorisation. Each phase stops for approval.

## Current implementation status

**Phase 08 (the studio pivot) is implemented.** The site is now an interior architecture and design studio's website: homepage, projects index, project pages, Expertise, Studio and Contact, with the Spatial Cinema design system, a new header and footer, CSS motion and view transitions, five clearly labelled concept studies, and project enquiries stored in PostgreSQL (migrations 0009–0010, insert-only for the API). The shop is unchanged in function and secondary in the navigation. Details and evidence: [PHASE_LOG.md](PHASE_LOG.md), Phase 08.

**Phase 09 (business foundation and client journey) is implemented, with limitations.**

- **Business profile:** one file holds every business fact, with its status.
- **Homepage:** a focused five-section sequence.
- **Enquiry journey:** location required; budget and preferred contact added; duplicate-proof submission and a reference; a notification outbox filled in the same transaction; an operator command to read, mark, export and notify.
- **Portfolio:** real-project readiness, with publication records and a `project` photography category.
- **Legal pages:** draft privacy, terms and cookie pages grounded in the code.
- **Migrations:** activation rehearsed on a copy of the development database.

Live email delivery is blocked until a provider is chosen. The development database was not migrated in this phase (it was on 3 December 2026, below). Simulated mobile LCP remains above target. Details and evidence: [PHASE_LOG.md](PHASE_LOG.md), Phase 09.

**Phase 10 (studio website launch readiness) is implemented, with limitations.** Security headers with a nonce-based policy; `SITE_URL` required in production; `/sitemap.xml`, `/robots.txt` and `/healthz`; an email transport (Resend recommended, not activated); locked and monitored scheduled jobs; a production migration and a restore rehearsed on throwaway servers; and [LAUNCH.md](LAUNCH.md). **The website is not ready to launch:** it waits for the studio's facts and approvals, a domain, hosting, an email provider and approval to migrate a production database. Details and evidence: [PHASE_LOG.md](PHASE_LOG.md), Phase 10.

**Phase 11A (client showcase) is implemented, with limitations.** One-page consultation requests on `/contact`, joined to three customer journeys; a 48-piece demonstration shop with original computer-generated pictures, in its own database (`carpet_commerce_demo`); shop, product and bag refinements; and [DEMO.md](DEMO.md). There is still no checkout. On 3 December 2026, with the owner's approval, the development database was migrated to `0014` and given the same 48 pieces, so they also appear in `npm run dev`; every row already there was unchanged. The public test fixtures were then hidden, with approval ([PHASE_LOG.md](PHASE_LOG.md), Phase 11A, follow-up).

**Phase 08.1 (studio photography) is implemented.** All 23 licensed reference photographs are on the studio pages, each byte-identical to the file reviewed on Wikimedia Commons, imported through `media:import` and verified. The hero was refined and its text contrast measured. The portfolio's crops were sharpened. Lighthouse was measured with the real photography: simulated mobile LCP stays above 2.5 s for framework JavaScript. Details and evidence: [PHASE_LOG.md](PHASE_LOG.md), Phase 08.1.

**Phases 02, 03, 04, 04.5, 04.6, 05, 05.1, 06 and 07 are implemented:**

- engineering foundation and initial frontend;
- PostgreSQL catalogue and read-only API;
- storefront catalogue pages;
- licensed imagery (04.5);
- visual identity redesign (04.6);
- search, filtering, sorting and discovery (05);
- compact, customer-first UI refinement and navbar redesign (05.1);
- customer identity: accounts, server-side sessions, profile, password change, email verification and password reset (06);
- the shopping bag: Add to bag, persistent guest and customer carts, the sign-in merge, the bag drawer and `/cart` (07).

Details and evidence are in [PHASE_LOG.md](PHASE_LOG.md).

- Shopping bag (Phase 07):
  - guests and customers add any published, in-stock variant from the product page;
  - the bag persists in PostgreSQL (60 days for guests, indefinitely for customers) and follows a customer across devices;
  - signing in merges the guest's bag into the account once, capped by stock;
  - every price, line total and the subtotal are computed by the API in paise; stock is checked and never reserved;
  - a drawer and a `/cart` page change quantities and remove lines, with and without JavaScript;
  - **there is no checkout, payment, tax, delivery charge or discount.**
- Frontend: SSR application with design tokens, a compact sticky header (brand, Shop · Collections · Our approach, then Search, Account and Bag; a left drawer on phones), a product-first homepage (hero, newest pieces, collections, approach), and a compact footer.
- Discovery (Phase 05):
  - `/shop` searches and filters by material, construction, category, collection, colour, size, shape, availability and price;
  - five orders, removable chips and live facet counts;
  - all of it in shareable URLs and rendered on the server;
  - header search with suggestions;
  - PostgreSQL full-text search maintained by triggers.
- Storefront: `/shop`, `/collections`, `/collections/:slug` and `/products/:slug`, rendered on the server from the catalogue API. They include:
  - cursor "Load more";
  - variant selection in the URL;
  - a gallery with zoom;
  - specifications and a size guide;
  - SEO metadata and structured data;
  - real 404, 400 and 503 error pages.
- Backend: Express app factory, validated configuration, request IDs and structured logs, security headers, a uniform error format, liveness and readiness endpoints, a PostgreSQL pool and graceful shutdown.
- Catalogue: nine tables (products, variants, inventory levels, media, collections, categories, materials and two link tables) plus the derived `product_search` table, created by five reviewed migrations. Accounts add six tables (migrations 0005–0006) and the bag two (0007–0008). There are six read-only endpoints (products, collections, search, suggestions) and a guarded migration command.
- Database roles: a read-only runtime role, defined by migration 0002 and a guarded provisioning command. The API refuses to start in production with a schema-owning role.
- The catalogue contains **no real products**. The local development database holds the eight synthetic fixtures (loaded with the guarded seed) and, since 3 December 2026, the 48 demonstration pieces, all public and labelled as demonstrations. The fixtures are kept but no longer public: five were hidden with the owner's approval the same day (README, "Demonstration"). Those five carry six licensed **demonstration** images, labelled as such on every page when shown.
- Photography (Phase 04.5): seven licensed images from Wikimedia Commons, described with their provenance in `Frontend/media/manifest.json`, credited at `/image-credits`:
  - one editorial homepage hero;
  - six demonstration images for the synthetic products.

  **No photograph of any real product exists.**

- Tooling: workspace scripts, strict TypeScript, ESLint, Prettier, Vitest (unit and PostgreSQL integration projects), Docker Compose for PostgreSQL, a catalogue benchmark.

## Deferred functionality

Not started, by design: typo-tolerant search, a category page, product video, image upload and derivative generation, catalogue administration (there is no way to create products except SQL or the synthetic seed), an activated email provider (the transport is built), customer acknowledgement emails for enquiries (awaiting the studio's approval), a browser administration screen for enquiries, multi-factor authentication, account deletion and email change, wishlist, checkout, Razorpay, shipping integrations, order processing, inventory reservations and movements, CMS, AI room visualiser, and production deployment.

## Assumptions

- **Brand name is a placeholder.** The site shows "Working Title" / "Working Title Studio", defined only in the business profile (`Frontend/app/lib/business/profile.ts`, status `draft`). The footer says so.
- **No authentic studio material exists yet:** no completed projects, studio photography, team, credentials, address or confirmed service list. The portfolio therefore shows concept studies; Expertise and Studio carry a "Draft" note (`site.draftContent`); no person, award, client or address is named anywhere.
- **Services are described from the business statement only** ("interior design and interior architecture studio"). The four disciplines and their inclusions are a draft for the studio to confirm.
- **Photographs on studio pages are licensed reference images of other spaces**, credited as such on every page and on `/image-credits`. They are never presented as the studio's work.
- **Enquiries are read with the operator command** (`npm run enquiries`). Notifications to the studio are queued for every enquiry. They are delivered locally to the mail outbox, and are blocked in production until an email provider and `STUDIO_NOTIFICATION_EMAIL` are set. The confirmation says only that an enquiry was received, with its reference. The data-use statement beside the form, and /privacy, describe exactly what the system does; both await review by the studio and its adviser.
- **Homepage copy is provisional** and states the studio's intent, not achievements.
- Production will expose only the storefront, behind a host's edge with TLS and HTTP/2; the API stays private. The hosting target is recommended (LAUNCH.md) but not chosen.
- **No real merchandise exists.** Every product in tests, benchmarks and the optional seed is synthetic and labelled as such. Enum vocabularies (constructions, shapes, colour families) and the material list are reasonable starting points, not a verified product range.
- Wikimedia Commons' User-Agent policy asks automated clients for contact details. The pipeline identifies itself without contact details, because none were authorised for sharing. Add a project contact before running it at scale.
- Media is identified by a storage key. Images are served from the site itself (`local` provider) until a CDN is chosen; Cloudinary URL generation is prepared but not verified against an account.
- Product pages show photographs of the selected variant first. A photograph is attached to a variant only when it shows that variant.
- Pile height and thickness are whole millimetres. If half-millimetre precision is needed, that is a schema change.
- The repository root is this directory. A baseline was committed and published after Phase 09; Phases 10 and 11A are uncommitted.
