# Architecture

## Shape

The website of an interior architecture and design studio (since Phase 08), with a secondary shop. A **modular monolith** in one repository with two applications:

```
Browser ──► Host's edge (production) / Vite dev server (development)
              └──► Frontend  (React Router SSR, Node) ──► Backend  (Express, Node) ──► PostgreSQL
                                        Scheduled commands (owner role) ──────────────► PostgreSQL
```

Browsers never call the API: every page and form goes through the storefront's server, so the API can stay private in production. (The Vite dev server also proxies `/api`, for convenience.)

There are no microservices, queues or caches. Redis will not be added until a measured requirement justifies it; background jobs run on PostgreSQL (see "Scheduled jobs").

## Responsibilities

| Concern                                    | Owner                  |
| ------------------------------------------ | ---------------------- |
| HTML rendering, routing, presentation      | Frontend               |
| Business rules, pricing, inventory, orders | Backend                |
| Persistent state                           | Backend, in PostgreSQL |
| Authentication, sessions, the shopping bag | Backend                |

The frontend never connects to the database and never computes an authoritative price, stock level or order total. It renders what the API returns.

## Frontend

- **React Router 8 in Framework Mode with `ssr: true`** (`Frontend/react-router.config.ts`). Every document request is rendered on the server and then hydrated. SPA mode is not permitted.
- **Routes** are declared explicitly in `app/routes.ts`. Each route module is its own client chunk.
- **`app/root.tsx`** owns the document: `<html>`, metadata, font preloads, skip link, header, `<main>`, footer and the root error boundary (which also renders 404s).
- **Design tokens** live only in `app/styles/tokens.css` as a Tailwind 4 `@theme` ("Spatial Cinema", Phase 08). Tailwind's default colour, font, type, radius and shadow scales are cleared, so components can only use brand tokens. The shop's earlier colour names are aliases of the new palette. `app/styles/app.css` holds the base layer (focus ring, reduced-motion handling), the utilities (`shell`, `shell-wide`, `surface-dark`, `meta`, `link-draw`, `link-line`, `media-zoom`, the hero keyframes) and, unlayered so they outrank utilities, the header-over-photograph and scroll-reveal states. Colour roles, contrast ratios, motion and component patterns are documented in [Frontend/DESIGN.md](Frontend/DESIGN.md).
- **Components**: `components/layout` (site chrome), `components/studio` (the studio's pages: `Picture`, `ProjectCard`, editorial pieces, the editorial grid, view transitions), `components/ui` (shared primitives), `components/catalog` (shop lists and cards), `components/product` (the product page), `components/cart` (the bag drawer and the lines shared with `/cart`).
- **Fonts** are self-hosted from `@fontsource-variable` and bundled by Vite. No third-party origins are contacted.
- **Client JavaScript** is limited to React and React Router's runtime. Interactions prefer platform features; the mobile menu is a native `popover` and works without JavaScript. Motion is CSS plus two IntersectionObservers (header state, scroll reveals) and the View Transitions API; no animation library is loaded.
- **Before first paint** an inline script in `<head>` adds `js` to `<html>`. Only then does the homepage header lie transparently over the photograph; without JavaScript the header is solid.
- **`app/entry.server.tsx`** (Phase 10) is React Router's default server entry with two additions: it validates the configuration when the server starts, and it sets the security headers (see "Storefront security headers"). It uses `@react-router/node` and `isbot`.

### Pages

The site is an interior architecture and design studio (Phase 08); the shop is a secondary destination.

| Route                | Loader requests                            | Notes                                                                                                       |
| -------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `/`                  | none                                       | The studio's homepage: hero, statement, selected studies, expertise, material story, enquiry                |
| `/projects`          | none                                       | Portfolio index; `?category=` filters (unknown values ignored, filtered views `noindex`)                    |
| `/projects/:slug`    | none                                       | A project (currently a concept study): cover, facts, spreads, next project; 404 when unknown or unpublished |
| `/expertise`         | none                                       | Four disciplines, each with an enquiry path; draft-marked                                                   |
| `/studio`            | none                                       | Introduction, principles, process; draft-marked; no team or credentials                                     |
| `/contact`           | none; the action calls `POST /enquiries`   | One consultation request form; `?interest=studio` or `visit` preselects; works without JavaScript           |
| `/shop`              | `GET /products?limit=24[&cursor]`          | Product grid, "Load more"                                                                                   |
| `/collections`       | `GET /collections?limit=24[&cursor]`       | Staggered covers: each collection's first product with an image                                             |
| `/collections/:slug` | `GET /collections/:slug?limit=24[&cursor]` | Collection heading and its product grid, "Load more"                                                        |
| `/products/:slug`    | `GET /products/:slug`                      | Gallery, variant selection, Add to bag, specifications, size guide                                          |
| `/cart`              | `GET /cart` (only with a session or bag)   | The shopping bag; private (Phase 07)                                                                        |

Every shop page makes **exactly one** API request per document or navigation, from its server loader. Studio pages make none: their content and photographs come from validated source files and the media manifest, so they render even when the API or database is down. The header's bag count costs nothing: it is read from a cookie (see "Shopping bag").

### Portfolio (Phase 08)

Projects are editorial content, maintained in source and validated with Zod when the server starts (and by the test suite):

- `lib/portfolio/content.server.ts`: the categories and projects;
- `lib/portfolio/schema.server.ts`: the content model;
- `lib/portfolio/portfolio.server.ts`: the only queries (published only, in order, next project, categories with counts).

**Why not PostgreSQL yet.** There is no administration module to write projects, the photographs already live in a file manifest, and the studio's own pages should not fail when the API does. The model is shaped as the tables it would become, so moving it is mechanical:

| Future table              | Columns                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `portfolio_categories`    | `slug`, `name`, `position`                                                                                                                                               |
| `portfolio_projects`      | `slug`, `kind` (`commission`/`concept_study`), `category`, `status` (`draft`/`published`), `position`, `title`, `summary`, `introduction`, `premise`, `year`, `location` |
| `portfolio_project_media` | `project`, `asset_key`, `position`, `layout` (`full`/`offset`/`pair`), `align`, `caption`                                                                                |
| `portfolio_project_text`  | `project`, `position`, `heading`, `body`                                                                                                                                 |

**Truthfulness is part of the model.** `kind` distinguishes completed commissions from concept studies; every image is a media-manifest key, so its credit and licence travel with it. Today every published project is a concept study, and the pages say so.

**Real projects (Phase 09).** A completed commission is added as content, with no component changes:

- `services`: what was delivered, as service IDs from `lib/studio/content.server.ts`. A concept study lists the disciplines it explores.
- `related`: up to three published projects.
- `publication`: who approved publishing it, when, and the photography rights. A published commission without this is refused.
- `year` and `location`: only when verified.

The rules, enforced at start-up and in the tests (`schema.server.ts`, and `validatePortfolioReferences` in `portfolio.server.ts`):

|                                    | Concept study                                                                                          | Commission                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Year, location, publication record | Refused                                                                                                | Allowed (record required to publish)                                     |
| Photographs                        | `editorial` only: licensed reference photography of other spaces, credited "Reference photograph by …" | `project` only: the studio's own photography, credited "Photograph by …" |
| Notice                             | The concept-study notice on the page, the index and the homepage                                       | None                                                                     |

Services must exist, and related projects must be published.

### Photographs on studio pages

`lib/studio/photos.server.ts` resolves a manifest key (and optionally a named crop such as `portrait`) through the same media resolver as the shop, adding alt text, orientation and credit. It accepts only `editorial` and `project` images; shop demonstration images never resolve on a studio page. Components receive finished URLs. `components/studio/Picture.tsx` renders them with reserved dimensions, AVIF/WebP/JPEG sources, art direction for phones (`<source media>`), and a `priority` mode that preloads the right file for each screen width with mutually exclusive media queries.

### Business profile (Phase 09)

`lib/business/profile.ts` holds every fact the site states about the studio. That covers identity (name, wordmark, discipline, description, tagline, logo), legal (entity, registration, privacy contact, retention, jurisdiction, document approval, email provider, hosting), contact (email, phone, address, service areas, social profiles, reply-time promise), people and the approval state of the editorial copy. Each fact is a `Fact<T>`:

- `confirmed` (with its source): shown publicly;
- `draft` (with a note): shown only where the page marks drafts, or not at all;
- `missing` (with what is needed): never shown, never guessed.

How the rest of the site uses it:

- **`site.ts`:** derives the brand values that components use, so no component names the studio itself.
- **Validation:** `profile.server.ts` checks the profile (with Zod) in the root loader, once per server. A confirmed email must be an email address, a social profile an https URL, a phone number international.
- **Gaps:** `npm run business:checklist` lists what is still missing or awaiting approval.
- **Display:** the footer shows contact details, and the Studio page shows people, only once confirmed. Structured data on the homepage stays `WebSite` only while the name is a placeholder.

### Project enquiries (Phase 08, extended in Phase 09)

`/contact` is an ordinary POST form, served `no-store`. Its loader issues a random submission ID (UUIDv4) in a hidden field, so the same form sent twice is recognised. A retry after a failure re-sends the same ID, so it can never store twice. The action:

1. checks that the request came from this site (`assertSameOrigin`);
2. reads the form into bounded strings;
3. sends JSON to `POST /api/v1/enquiries` with the browser's Origin (`lib/enquiry/api.server.ts`);
4. reports exactly what happened:
   - **received** only on the API's 201 (stored now) or 200 (this form was already stored), with the enquiry's reference;
   - field errors on 400;
   - "wait an hour" on 429;
   - "could not be sent, nothing was stored" on anything else.

Fields (Phase 11A; `lib/enquiry/form.ts`):

- **Required:** name, email, at least one interest, project location, consent.
- **Optional:** phone, the project in the sender's words and, in a closed `<details>`, budget, property size and preferred date.

One form, five interests, the same table. The interests decide the request:

| Chosen              | `requestType`         |
| ------------------- | --------------------- |
| Property/site visit | `site_visit`          |
| Studio consultation | `studio_appointment`  |
| Neither             | `design_consultation` |

A visit and a studio consultation together are refused with one sentence, since a request is for one meeting. `projectType` is `residential` only when residential is chosen without commercial, otherwise `other`: the form does not ask which kind of commercial space.

A preferred date is a preference. Nothing is booked, no availability is shown, and the confirmation says that no appointment has been made. It never claims an email was sent. Nothing in a request is logged by the storefront. The page works without JavaScript; with it, focus moves to the confirmation or to the first problem.

### Legal pages (Phase 09)

`/privacy`, `/terms` and `/cookies` are one route module (`routes/legal.tsx`) with three documents in `lib/legal/documents.ts`.

- **Grounding:** the content is written against the code: the fields stored, the cookies set, what is logged, the retention the clean-up job enforces.
- **Unconfirmed facts:** anything not confirmed in the business profile appears as a visible bracketed placeholder.
- **Draft state:** until `legal.documentsApproved` is confirmed, each page carries a Draft notice and `noindex`.
- **Tests:** they keep the cookie names and the enquiry columns in step with the backend source.

### Catalogue integration

- **Server-only access.** `lib/catalog/client.server.ts` is the only code that calls the API. The `.server` suffix keeps it, and the API's address, out of the browser bundle; browsers receive rendered HTML and serialized loader data, never the API URL. Configuration is read from `process.env` on the server (`lib/config.server.ts`), never from Vite's `import.meta.env`.
- **Bounded and validated.** Each call has a timeout (`CATALOG_API_TIMEOUT_MS`, default 4 s), refuses redirects, forwards the request ID, and parses the response with Zod (`lib/catalog/schemas.server.ts`). Objects are not strict, so the API can add fields. Values that drive behaviour (availability, currency, product type, integer paise) are checked exactly, and a response that breaks the contract is logged and treated as an outage. The captured fixtures in `Frontend/tests/fixtures/api/` are real API responses; the contract tests fail if the two drift apart.
- **Real HTTP statuses.** Loaders turn failures into responses (`lib/catalog/loaders.server.ts`): unknown or unpublished resource → **404**; an invalid or expired cursor → **400** ("Link expired"); timeout, network failure, 5xx or contract violation → **503** ("temporarily unavailable"). An outage is never rendered as an empty list. A slug or cursor that could not have been issued is rejected before any request is made.
- **No business logic in the frontend.** Prices, availability and publication come from the API unchanged in meaning. The frontend only formats them: Indian digit grouping for rupees, centimetres and feet-and-inches for sizes.
- **No state library.** Loader data is the state.

### Rendering and navigation

- Initial HTML contains the complete page, including product names, prices, availability and every link, before any JavaScript runs.
- Client navigation uses the same loaders through React Router. A hairline progress bar and a screen-reader status announce loading. After a page change, focus moves to `<main>` as it would on a full page load.
- Position changes between pages are instant. Smooth scrolling remains for in-page links only, so restoring a long list on Back does not visibly scroll through it.

### "Load more"

The API's keyset cursor is used unchanged: no page numbers, totals or invented sort options.

- "Load more" is an ordinary link to `?cursor=…`. Without JavaScript, and for crawlers, it opens the next page.
- With JavaScript, the route's `clientLoader` appends the next page to the pages already shown (`lib/catalog/accumulate.ts`). The URL is replaced rather than pushed, so Back still leaves the list. Scroll position is kept, and focus moves to the first new product.
- The accumulated list lives in memory for the tab. Returning from a product with Back restores the whole list and the scroll position without refetching earlier pages.
- Opening a cursor URL directly shows that page alone, with a "you are part-way through this list" notice and a link to the start. Cursor URLs are `noindex` and canonicalise to the list's first page.
- Only the next page is ever fetched; the catalogue is never loaded whole.

### Discovery: search, filters and sort (Phase 05)

- **One page.** `/shop` is both the listing and the search results page (`/shop?q=…`). Its loader makes one `GET /api/v1/search` request and renders the results, the total and every filter count on the server.
- **The URL is the state.** `lib/catalog/discovery.ts` parses and writes it. It uses the API's parameter names, repeated parameters for several values, a fixed parameter order and sorted values, and leaves the default order out. Equal states therefore have equal URLs, and links, Back/Forward, reload and sharing all restore exactly what was chosen.
- **Lenient parsing.** Malformed values are dropped and reported in one notice, and a mistyped link still shows rugs. Only shapes are checked in the frontend. If the API rejects a well-formed value (an unknown colour, say), the loader retries once without that filter and shows the notice. An invalid cursor remains a 400 "link expired" page, as before.
- **Controls.** These are native popovers with ordinary GET forms, so they work without JavaScript:
  - the filter drawer;
  - the header's search panel;
  - the sort `<select>`, which has a `<noscript>` Apply button.

  With JavaScript, each filter choice applies at once. The first change of a drawer visit pushes a history entry and later ones replace it, so Back returns to the page as it was before the drawer opened. Fields are synchronised in place after navigation, so keyboard focus is never lost.

- **The variant rule in links.** When size, colour, shape, price or availability is chosen, a card links to `/products/<slug>?variant=<SKU>` of the cheapest matching variant and shows the matching price. The product page then opens on what the shopper asked for.
- **Suggestions.** The header search is an ARIA combobox. It requests `GET /search-suggestions?q=…`, a React Router resource route on the frontend server that calls the API, resolves images and returns JSON. The browser never calls the API directly. Requests are debounced (160 ms), a newer request replaces an older one, and suggestions are shown only while the field still holds the text they were made for.
- **"Load more"** keeps the filters: the cursor is appended to the canonical URL, and the counts of the first page are kept in memory for the appended pages (the API computes counts only on first pages).

### Variant selection

- The selection is the URL: `/products/<slug>?variant=<SKU>`. Shareable, and every option is a plain link that works without JavaScript.
- `lib/catalog/variants.ts` derives the selection from the API's variants. With no `?variant`, the first in-stock variant is chosen, or the first variant if none is in stock. Choosing a colour keeps the chosen size when that colour comes in it. A size not made in the chosen colour is shown struck through, not linked to another colour.
- Selecting changes price, SKU, dimensions, availability and imagery together, from data already on the page: `shouldRevalidate` prevents a server round trip, and option links replace history so Back leaves the product rather than stepping through every colour.
- An unknown, outdated or unpublished SKU in the URL fails safely. The default variant is shown, together with a notice that the linked option is no longer offered, so a different price is never shown silently.
- There is deliberately no purchase control. In development builds only, a note says purchasing arrives in a later phase.

### Gallery

Built on platform features, with no carousel library:

- the images sit in a native scroll-snap strip, so swiping needs no script;
- thumbnails are anchor links to each slide;
- the enlarged view is a native modal `<dialog>`, which traps focus, closes on Escape and returns focus;
- arrow keys, Home and End move between images.

The selected variant's own photographs come first, followed by those of the product as a whole; another variant's photographs are never shown. The high-resolution file is fetched only when the enlarged view opens.

### Media

The catalogue stores a storage key per image (for example `products/plain-weave/front.jpg`), never a URL. `lib/media/resolve.server.ts` is the single boundary that turns a key into URLs, on the server, in loaders:

- **Validation.** Keys are checked against the same pattern PostgreSQL enforces, which cannot express `..`, absolute paths, backslashes, schemes, queries or encoded characters. An invalid key, or one with no file behind it, resolves to `null` and the labelled placeholder is shown. Arbitrary remote URLs are never accepted.
- **`local` provider (default).** Serves first-party files from `public/images`. It indexes what exists rather than following keys into the file system: the development server lists the directory, and a production build carries the list made when it was built (`vite.config.ts`), so the server needs no images on its own disk (on Vercel it has none). Responsive derivatives are named `<stem>.w<width>.<avif|webp|jpg>` and offered through `<picture>` sources, best format first. A moderate JPEG is the fallback `src`, and the largest WebP is the zoom file.
- **`cloudinary` provider (prepared, not verified).** Builds `res.cloudinary.com/<cloud>/image/upload/f_auto,q_auto,c_limit,w_<n>/<key>` URLs from the same keys. It needs only a public cloud name, with no SDK, account or credential. The key-to-public-ID mapping must be confirmed when media is first uploaded.
- **Loading.**
  - The `<img>` element reserves the box with `width`/`height` and a shared 4:5 `aspect-product` token, so nothing shifts.
  - Exactly one image per page is `priority`: the first photograph in a list, or the first gallery image. It is preloaded from `<head>` in its best format, fetched at high priority and decoded synchronously.
  - The rest of a list's first row loads eagerly at normal priority. Thumbnails are low priority and everything else is lazy.
- **Placeholders.** A product without a usable image shows an abstract, labelled "Image to follow" panel in the same proportions, never an invented photograph. When a product has some usable images, records without a file are left out of its gallery. Video records are stored by the catalogue but not presented yet.
- **Provenance.** `lib/media/manifest.server.ts` reads `Frontend/media/manifest.json` on the server only. For each image in it, the resolver adds:
  - a credit (creator, licence and link), which the gallery shows and `/image-credits` lists in full;
  - a `demonstration` flag. Demonstration images carry a visible "Demonstration image" label (except on thumbnails), and their alt text begins "Demonstration image, not this product:".

  Images outside the manifest are treated as owned photography.

- **Computer-generated pieces (Phase 11A).** `Frontend/media/renders.json` lists the demonstration shop's own images (`demo/pieces/…`), with their provenance. Their alt text always begins "Computer-generated demonstration image:". Pages that show a `demo-` product carry one notice, are `noindex`, emit no Product structured data and stay out of the sitemap.
- **Pipeline.** `Frontend/scripts/media.ts` fetches or imports originals, builds derivatives and verifies them against the manifest. Every original is checked against the SHA-1 Commons publishes, however it arrived: `fetch` downloads only from Wikimedia's upload host; `import` accepts files a person (or an authorised alternate source, such as the Internet Archive in Phase 08.1) saved into `media/import/`, only if they are byte-identical, and records where they came from separately from the licence source. Product and demonstration images are 4:5 crops; editorial photographs keep their own proportions (`crop.aspect: null`) and add named alternate crops where a layout needs them (`<stem>.<name>.w<width>.<format>`, for example a 4:5 `portrait` or the 3:4 `tall` phone hero). Formats: AVIF and WebP at the layout widths (per-asset limits; product zoom files stay WebP-only), one JPEG fallback; metadata removed. The test suite fails if any served image is missing, altered or unlisted. Details: `Frontend/media/README.md`.
- **Editorial images** (every photograph on the studio's pages) are resolved by their route's loader from the manifest, through the same resolver, by `lib/studio/photos.server.ts`, which accepts only the `editorial` category. A crop's credit is that of the photograph it was cut from. They are never stored in `product_media`.

### SEO

- Every page sets a server-rendered title, description, one canonical URL and Open Graph basics (`lib/seo.ts`). The canonical origin is `SITE_URL`: required in production, where a `Host` header must never decide it. In development it defaults to the request's origin.
- **`/sitemap.xml`** (Phase 10): the studio's pages and every published project; the legal pages only once approved; the shop, its collections and products only when real products are published (synthetic fixtures never count). If the API cannot be reached, the sitemap still answers with the studio's pages, and is not cached.
- **`/robots.txt`** (Phase 10): names the sitemap and excludes only `/search-suggestions`. Drafts and private pages rely on `noindex`, which a crawler can only see if it may fetch the page.
- Canonical URLs omit `?variant` and `?cursor`; cursor pages are `noindex, follow`.
- **Discovery URLs (Phase 05).** `/shop` alone is the one indexable listing. Any search, filter, sort or cursor makes it a view, not a page: `noindex, follow` with `/shop` as canonical. Crawlers still reach every product through ordinary links, and thousands of filter combinations never become index entries. Collection pages remain indexable, in their curated order.
- Product and collection pages emit `BreadcrumbList` structured data matching the visible breadcrumb. Product pages emit `Product` data limited to name, description, URL, real images and an INR `AggregateOffer` (price range, offer count, and stock state only when in stock or sold out). There is no brand, rating, review, shipping or origin data, because none is verified.
- Unknown and unpublished pages answer 404; outages answer 503.

## Backend

```
src/
  server.ts          process entry: config, listen, signals, shutdown
  app.ts             createApp(deps): Express app factory, no side effects
  config/env.ts      Zod-validated environment → typed, frozen config
  db/
    database.ts      the one pg pool, Drizzle bound to it, error classification
    schema/          Drizzle table definitions (source of the migrations)
    repositories/    SQL: every query, and every visibility rule
    migrations.ts    migration planning, history verification, guarded execution
    migrate.ts       the migration command
  lib/               logger, AppError / ValidationError and the error envelope
  middleware/        request context (ID + logging), 404 and error handler
  routes/v1.ts       mounts every module under /api/v1
  modules/
    health/          liveness and readiness
    catalog/         router → controller → service, request schemas, public types
    search/          product discovery (Phase 05)
    identity/        customer accounts and sessions (Phase 06)
    cart/            the shopping bag (Phase 07)
    enquiry/         project enquiries from the studio's contact page (Phase 08)
migrations/          generated SQL migrations and Drizzle's journal
scripts/             developer commands (synthetic seed, benchmark); not shipped
```

- **Factory and entry are separate.** `createApp` receives its dependencies (logger, database, shutdown flag), so tests run the real middleware stack over HTTP with substitutes.
- **Modules.** Each domain is a folder under `src/modules/` exposing a router factory, mounted in `routes/v1.ts`. Modules depend on `db/` and `lib/`, not on each other's internals.
- **Layers inside a module.** The _controller_ only validates input and sends the result. The _service_ holds business rules (availability, cursors, what a missing resource means) and maps records to the public contract. The _repository_ holds SQL and nothing else. A field reaches a client only if the service maps it into a type in `catalog.types.ts`.
- **Runtime.** Development runs the TypeScript source directly on Node's built-in type stripping (`node --watch`), so only erasable syntax is allowed and relative imports use `.ts` extensions. Production runs `tsc` output from `dist/`.

### API conventions

- All endpoints are under **`/api/v1`**.
- Responses are JSON. Every error uses one envelope:

  ```json
  { "error": { "code": "NOT_FOUND", "message": "…", "requestId": "…" } }
  ```

  | Code                     | Status | Meaning                                                             |
  | ------------------------ | ------ | ------------------------------------------------------------------- |
  | `VALIDATION_ERROR`       | 400    | A parameter was rejected. Adds `details: [{ "path", "message" }]`   |
  | `INVALID_JSON`           | 400    | The request body is not valid JSON                                  |
  | `NOT_FOUND`              | 404    | No such route, or no such **public** resource                       |
  | `PAYLOAD_TOO_LARGE`      | 413    | The JSON body exceeds 100 kB                                        |
  | `UNSUPPORTED_MEDIA_TYPE` | 415    | Unsupported request encoding                                        |
  | `INTERNAL_ERROR`         | 500    | Anything unexpected. Logged in full server-side, generic to clients |
  | `SERVICE_UNAVAILABLE`    | 503    | PostgreSQL cannot be reached or did not answer in time              |

  A database outage is distinguished from a bug by the driver's error code (network errors, SQLSTATE class 08, shutdown, pool exhaustion, statement timeout). When a query fails for any other reason, the log records the SQL text and driver error but never the bound parameters, since those are request input.

- Every response carries **`X-Request-Id`**. A well-formed ID from an upstream gateway is kept; otherwise one is generated.
- JSON request bodies are limited to **100 kB**.

### Health

| Endpoint                   | Meaning                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/v1/health/live`  | The process answers HTTP. Never touches PostgreSQL. `200 {"status":"ok"}`                    |
| `GET /api/v1/health/ready` | The instance can serve traffic. `200` or `503`, with `{"status", "checks": {"database": …}}` |

Readiness returns **503** when the database is required and does not answer, and while the server is shutting down. `checks.database` is `up`, `down` or `disabled`. Failure reasons are logged, never returned.

### Lifecycle

- **Startup:** invalid configuration or a failed bind exits with code 1. An unreachable database is logged but does not stop the process; readiness reports it.
- **Shutdown** (`SIGTERM`/`SIGINT`): readiness flips to 503, the listener stops accepting connections, in-flight requests finish, the pool is closed, and the process exits 0. After `SHUTDOWN_TIMEOUT_MS` the exit is forced with code 1.

## Catalogue API

Read-only. There are no write routes; catalogue data is maintained by a future admin module.

| Endpoint                        | Returns                                                        |
| ------------------------------- | -------------------------------------------------------------- |
| `GET /api/v1/products`          | Published products, newest first, paginated                    |
| `GET /api/v1/products/:slug`    | One product with its public variants, media and specifications |
| `GET /api/v1/collections`       | Published collections in display order, paginated              |
| `GET /api/v1/collections/:slug` | One collection and a page of its products, in collection order |

**Envelopes.** A single resource is `{ "data": {…} }`. A list is `{ "data": […], "page": { "limit", "hasMore", "nextCursor" } }`.

**Pagination.** `?limit=` (1–48, default 24) and `?cursor=`. Pagination is keyset-based: the cursor is an opaque token holding the sort key of the last row, so every page costs the same however deep it is, and products published or removed between requests never cause repeats or gaps. To read the next page, send `nextCursor` back as `cursor`; it is `null` on the last page. There are no page numbers and no total count.

**Ordering** is always deterministic: products by `(published_at DESC, id DESC)`; a collection's products by `(position, product_id)`; collections by `(position, id)`; variants and media by `(position, id)`.

**Strict input.** Unknown query parameters are rejected with 400 rather than ignored, so an unsupported filter can never silently return unfiltered data. Slugs must be lowercase words joined by single hyphens, at most 120 characters. A cursor issued by one list is rejected by another.

**Visibility.** Enforced in SQL by the repository:

- A product is public when it is `published` **and** has at least one `published` variant.
- A variant is public when it is `published` and its product is public.
- Media attached to a variant is public only if that variant is.
- A collection is public when it is `published`; only public products appear in it.

Anything not public answers `404 NOT_FOUND` with exactly the same body as a resource that does not exist.

**Availability** replaces stock numbers, which are never exposed:

| Value          | Meaning                                                |
| -------------- | ------------------------------------------------------ |
| `in_stock`     | Offered for sale and `on_hand - reserved > 0`          |
| `out_of_stock` | Offered for sale, none available (or no inventory row) |
| `unavailable`  | Shown, but `sales_status` is not `active`              |

A product takes the best availability among its public variants.

**Money** is integer paise with an explicit currency: `{ "currency": "INR", "amountPaise": 42500000 }` is ₹4,25,000.00.

**Media** is returned as an `assetKey` (object-storage key), not a URL. Composing delivery URLs belongs to the media pipeline, which does not exist yet.

### Examples

These responses come from the synthetic test fixtures.

`GET /api/v1/products?limit=1`

```json
{
  "data": [
    {
      "id": "01a1d784-c4e1-7a7a-888f-dff695b78e2c",
      "slug": "synthetic-sold-out",
      "name": "Synthetic Sold Out (test fixture)",
      "productType": "standard",
      "construction": null,
      "materials": [],
      "primaryImage": null,
      "price": { "currency": "INR", "fromPaise": 6400000, "toPaise": 11200000 },
      "variantCount": 3,
      "colors": ["Ash"],
      "availability": "out_of_stock"
    }
  ],
  "page": {
    "limit": 1,
    "hasMore": true,
    "nextCursor": "eyJrIjoicCIsInQiOjE3Njg0MzUyMDAwMDAsImlkIjoiMDFhMWQ3ODQtYzRlMS03YTdhLTg4OGYtZGZmNjk1Yjc4ZTJjIn0"
  }
}
```

`GET /api/v1/products/synthetic-one-of-a-kind` (media shortened to one entry)

```json
{
  "data": {
    "id": "01a1d784-c4e1-7a5b-966a-5556c1825a44",
    "slug": "synthetic-one-of-a-kind",
    "name": "Synthetic One of a Kind (test fixture)",
    "description": "Synthetic test fixture. Not real merchandise.",
    "productType": "one_of_a_kind",
    "category": { "slug": "synthetic-rugs", "name": "Synthetic Rugs (test fixture)" },
    "collections": [
      { "slug": "synthetic-studio-neutrals", "name": "Synthetic Studio Neutrals (test fixture)" }
    ],
    "specifications": {
      "construction": "hand_knotted",
      "pileHeightMm": 8,
      "thicknessMm": 12,
      "materials": [{ "slug": "wool", "name": "Wool", "percentage": null }]
    },
    "price": { "currency": "INR", "fromPaise": 42500000, "toPaise": 42500000 },
    "availability": "in_stock",
    "variants": [
      {
        "id": "01a1d784-c4e3-7a1c-ba8d-9772c701e3a1",
        "sku": "SYN-OOAK-0001",
        "color": { "name": "Madder Field", "family": "red", "hex": null },
        "shape": "rectangle",
        "widthMm": 2470,
        "lengthMm": 3390,
        "price": { "currency": "INR", "amountPaise": 42500000 },
        "availability": "in_stock"
      }
    ],
    "media": [
      {
        "id": "01a1d784-c4e6-788c-bd75-114a974b2dc8",
        "type": "image",
        "variantId": null,
        "assetKey": "synthetic/synthetic-one-of-a-kind/front.jpg",
        "alt": "Synthetic placeholder: one of a kind, front view",
        "widthPx": 2400,
        "heightPx": 3000
      }
    ]
  }
}
```

A variant is identified by `id` (UUID) and by `sku`; both are stable. `GET /api/v1/collections/:slug` returns the collection's `id`, `slug`, `name` and `description` plus `products`, an array of the same summaries as the product list, with the same `page` object.

`GET /api/v1/products?limit=500`

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "requestId": "4f3a2db0-1dbc-4ee6-b7ea-4199ecb8db55",
    "details": [{ "path": "limit", "message": "Must be at most 48" }]
  }
}
```

## Product discovery API (Phase 05)

Read-only, public, under the same versioning, error format and request IDs as the catalogue.

| Endpoint                             | Returns                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `GET /api/v1/search`                 | Products matching a text query and filters, in a chosen order, with facet counts           |
| `GET /api/v1/search/suggestions?q=…` | Up to 6 products and 4 catalogue names (materials, collections, …) for a query being typed |

`GET /api/v1/products` is unchanged. It is equivalent to `/search` with no parameters, but its cursors belong to it alone.

**Parameters.** All are optional. Unknown parameters are rejected with 400, never ignored.

| Parameter                            | Meaning                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `q`                                  | Free text, at most 100 characters; at least one letter or digit                                                 |
| `material`, `collection`, `category` | Slugs; repeatable. A category includes its sub-categories; only published collections match                     |
| `construction`, `color`, `shape`     | Enum values (`hand_knotted`, `ivory`, `runner`, …); repeatable. `color` is the colour family                    |
| `size`                               | `WIDTHxLENGTH` in centimetres with at most one decimal (`160x230`); repeatable; exact match                     |
| `availability`                       | `in_stock`, `out_of_stock`, `unavailable`; repeatable                                                           |
| `min_price`, `max_price`             | Whole rupees, converted to integer paise by multiplying by 100; `min_price ≤ max_price`                         |
| `sort`                               | `relevance` (default with `q`; requires `q`), `newest` (default without), `price-asc`, `price-desc`, `name-asc` |
| `limit`, `cursor`                    | 1–48 (default 24); an opaque cursor from `nextCursor`                                                           |

Each repeatable filter accepts at most 24 values.

**Matching.**

- **Filter logic:** values within one filter are alternatives (OR); different filters must all hold (AND).
- **The variant rule:** price, size, colour, shape and availability describe a variant, so they are tested together against one published variant. A product matches only if a single variant satisfies all of them. With size 160×230 and "in stock", a product whose 160×230 is sold out does not match just because another size is in stock.
- **Product-level filters:** material, construction, category and collection describe the product.
- **Visibility:** the rules are the catalogue's. Only published products with a published variant are matched, counted or suggested, and draft variants and unpublished collections contribute no words to the search.

**Text search.**

- **Normalisation:** the query is NFKC-normalised, lower-cased and split on anything that is not a letter, mark or digit. That yields at most 8 distinct words, so operators and punctuation never reach PostgreSQL's query parser.
- **Word matching:** every word must match. A word matches in its stemmed form (`english`: "rugs" finds "rug") or as the beginning of a word (`simple` prefix: "jut" finds "jute"; two characters or more).
- **Ranking:** `ts_rank` over a weighted document:
  - A: name and SKUs;
  - B: materials, construction, category path and published collections;
  - C: colours and shapes;
  - D: the description.

  A product whose whole name equals the query is placed first, and one whose name begins with it next. Ties fall to newest, then ID.

- **Not supported:** typo tolerance (`pg_trgm`). No benchmark justified an unrestricted fuzzy scan; see PHASE_LOG.

**Response.**

- `data`: product summaries (the catalogue's shape) plus `match`. That holds the cheapest matching variant's SKU, the number of matching variants and their price range. `price` remains the product's full range.
- `meta`: the normalised `terms`, the `sort` and `total`.
- `facets`: counts of products per value for every filter, and the price span. Each facet is counted under every other filter but not its own, so a second value can always be chosen and its count says what it would add. Values with no matching products are omitted.
- **Continuation pages** (requests with a cursor) return `total` and `facets` as `null`; they describe the whole search, which the first page already returned.

**Sorting and cursors.**

- **Ordering:** every order ends in the product ID, so no two rows compare equal.
- **Price orders** use the lowest price among the matching variants, and that is the price the storefront shows.
- **Cursors:** a cursor holds the sort key of the last row (relevance as an exact decimal string, never a float). It also carries the order and a fingerprint of the search's words, filters and order. A cursor from another search, order or endpoint is rejected with 400, never silently applied.
- **Catalogue changes:** within an unchanged catalogue, paging never repeats or skips a product. If a product's price or name changes while someone is paging, that product may move to an earlier or later page; the storefront drops duplicates when appending.

## Database

PostgreSQL is the single source of truth and is accessed only by the backend, through one bounded pool (`DATABASE_POOL_MAX`) with connection and statement timeouts. Drizzle ORM is bound to that pool and opens no connections of its own.

### Catalogue model

```mermaid
erDiagram
    categories ||--o{ categories : "parent of"
    categories ||--o{ products : classifies
    products ||--o{ product_variants : "is sold as"
    product_variants ||--o| inventory_levels : "is stocked as"
    products ||--o{ product_media : "is shown by"
    product_variants ||--o{ product_media : "may be shown by"
    products ||--o{ product_materials : "is made of"
    materials ||--o{ product_materials : "is used in"
    products ||--o{ product_collections : "appears in"
    collections ||--o{ product_collections : groups

    products {
        uuid id PK
        text slug UK
        text name
        text description
        product_type product_type
        publication_status status
        timestamptz published_at
        uuid category_id FK
        construction construction
        int pile_height_mm
        int thickness_mm
    }
    product_variants {
        uuid id PK
        uuid product_id FK
        product_type product_type FK
        text sku UK
        publication_status status
        sales_status sales_status
        text color_name
        color_family color_family
        text color_hex
        variant_shape shape
        int width_mm
        int length_mm
        bigint price_paise
        char3 currency
        int position
    }
    inventory_levels {
        uuid variant_id PK
        product_type product_type FK
        int on_hand
        int reserved
    }
    product_media {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        media_type media_type
        text storage_key
        text alt_text
        int width_px
        int height_px
        int position
    }
    collections {
        uuid id PK
        text slug UK
        text name
        text description
        publication_status status
        timestamptz published_at
        int position
    }
    product_collections {
        uuid product_id PK
        uuid collection_id PK
        int position
    }
    categories {
        uuid id PK
        uuid parent_id FK
        text slug UK
        text name
        int position
    }
    materials {
        uuid id PK
        text slug UK
        text name
    }
    product_materials {
        uuid product_id PK
        uuid material_id PK
        smallint percentage
        smallint position
    }
```

Every table except the two pure link tables also has `created_at` and `updated_at`.

| Table                 | Purpose                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `products`            | A rug design as presented. Holds verified specifications; has no price or stock of its own   |
| `product_variants`    | What can be bought: one colour, shape and size, with a SKU and a price                       |
| `inventory_levels`    | Current stock of one variant (one row per variant, at most)                                  |
| `product_media`       | Metadata for an image or video in object storage; optionally tied to one variant             |
| `collections`         | Curated merchandising groups. A product may be in many                                       |
| `product_collections` | Membership, with the product's position inside the collection                                |
| `categories`          | What a product _is_ (a tree). A product has at most one. Not exposed as its own endpoint yet |
| `materials`           | Controlled vocabulary of fibres                                                              |
| `product_materials`   | Fibre composition of a product, with an optional percentage                                  |

**Design decisions**

- **Identifiers** are UUIDv7 generated by PostgreSQL (`uuidv7()`): unguessable in bulk, and time-ordered so indexes stay compact. Public URLs use slugs; variants are also addressable by SKU.
- **Typed attributes, not a JSON blob.** Construction, shape and colour family are enums; dimensions, pile height and thickness are integer millimetres; material composition is normalised because rugs are blends and filtering needs a shared vocabulary. Colour keeps a free marketing name (`color_name`) beside the typed family.
- **Specifications are nullable.** A value is stored only once verified; `null` means "not stated", never a guess.
- **Money** is `bigint` paise with an explicit `currency` column constrained to `INR`. No floating-point, `numeric` or `money` column exists anywhere in the schema.
- **Categories versus collections.** A category answers "what is it" (one per product, hierarchical). A collection answers "which edit is it in" (many per product, ordered, publishable). Neither duplicates the other.
- **One-of-a-kind pieces.** `product_type` is copied onto variants and inventory rows through composite foreign keys with `ON UPDATE CASCADE`. That lets plain constraints, rather than triggers, guarantee that a unique piece has one variant and at most one unit, even under concurrent writes, and blocks converting a multi-variant product into a unique piece.
- **Deletion.** Variants are never removed by cascade (`ON DELETE RESTRICT`), because they carry SKUs, prices and stock; a product is retired by archiving it. Descriptive rows (media, collection links, composition) cascade with their product.
- **Timestamps** have millisecond precision so they round-trip through JavaScript exactly, which the pagination cursor relies on. `updated_at` is set by a trigger from the transaction time, so it does not depend on application code or application server clocks.

### Constraints

Integrity is enforced by PostgreSQL, not only by TypeScript: 39 `CHECK` constraints, 10 foreign keys, and 10 unique constraints or indexes beyond the 9 primary keys. The ones that carry business rules:

| Rule                                                    | Enforced by                                                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Unique product, collection, category and material slugs | `*_slug_unique`, plus `*_slug_format` checks                                                  |
| Unique SKU                                              | `product_variants_sku_unique`, `product_variants_sku_format`                                  |
| No duplicate variant of a product                       | `product_variants_definition_unique`                                                          |
| No duplicate product–collection link                    | `product_collections_pk`                                                                      |
| Published rows carry a publication time                 | `products_published_has_timestamp`, `collections_published_has_timestamp`                     |
| Only valid publication, sale, shape, … states           | PostgreSQL enum types                                                                         |
| Positive dimensions; round and square have equal sides  | `product_variants_dimensions_positive`, `product_variants_equal_sides`                        |
| Non-negative price, INR only                            | `product_variants_price_nonnegative`, `product_variants_currency_inr`                         |
| Non-negative stock; reservations within stock           | `inventory_levels_on_hand_nonnegative`, `…_reserved_nonnegative`, `…_reserved_within_on_hand` |
| A unique piece has one variant                          | `product_variants_one_of_a_kind_single_idx` (partial unique index)                            |
| A unique piece has at most one unit                     | `inventory_levels_one_of_a_kind_single_unit`                                                  |
| Variant and inventory agree with the product's type     | `product_variants_product_fk`, `inventory_levels_variant_fk` (composite)                      |
| Media can only reference a variant of its own product   | `product_media_variant_fk` (composite)                                                        |
| Storage keys are relative object keys, never URLs       | `product_media_storage_key_format`                                                            |
| A category is not its own parent                        | `categories_not_own_parent`                                                                   |

Not enforced by the database, and therefore the responsibility of the future admin module: category cycles longer than one step, and material percentages summing to at most 100.

### Indexes

Beyond primary keys and the unique constraints above, there are three indexes, each serving a query that exists today:

| Index                                                                            | Serves                                                        |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `products_published_listing_idx (published_at, id) WHERE status = 'published'`   | The product list, read backwards: no sort, no scan, any depth |
| `product_collections_collection_order_idx (collection_id, position, product_id)` | A collection's products in order, keyset-paginated            |
| `product_media_product_order_idx (product_id, position, id)`                     | A product's media in order, and its first image               |

Lookups of variants by product use the leading column of `product_variants_definition_unique`, so no separate index is needed.

Phase 05 adds one index: `product_search_document_idx`, a GIN index on `product_search.document`, serving every text search and suggestion.

Still deliberately absent: indexes on `products.category_id`, `product_materials.material_id` and `product_media.variant_id`.

- **Why they are not needed:** filters test these columns for products the query is already visiting, through the product's own primary-key lookups. Measured at 10,000 products, filtered searches stay well under the latency target without them (PHASE_LOG, Phase 05).
- **When they would be:** if filters must start from a rare material or category in a much larger catalogue.

### Search document

`product_search` (migration 0003) holds one `tsvector` per product: derived data that application code never writes.

- **What it contains:** only text a customer may already see. That is the name, the SKUs, colours and shapes of published variants, materials, construction, the category path, the names of published collections, and the description. Each piece is indexed both stemmed and as written.
- **How it stays current:** statement-level triggers maintain it (migration 0004) on `products`, `product_variants`, `product_materials`, `product_collections`, `materials`, `collections` and `categories`. Each statement refreshes the documents of the products it touched, once, set-based. A bulk import of 10,000 products therefore costs one refresh per statement, not per row.
- **Integrity:** the triggers never change a catalogue row; prices, stock and history are untouched. `product_search_refresh(uuid[])` is not executable by `PUBLIC`.
- **Access:** the read-only runtime role has `SELECT` on the table, like every other table, and nothing else.
- **Visibility:** whether a product is public is still decided at query time, from `products`, so a document can never make a draft visible.

### Reading the catalogue

Each public read runs in one `REPEATABLE READ, READ ONLY` transaction. That gives three properties at once: the request uses exactly one pooled connection, every statement sees the same snapshot, and the request cannot write even if a query tried to.

The number of statements is fixed and does not grow with page size, so there is no N+1:

| Request           | SELECT statements                                                |
| ----------------- | ---------------------------------------------------------------- |
| Product list      | 4: the page, variant aggregates, first images, materials         |
| Product detail    | 5: product, variants with stock, media, materials, collections   |
| Collection detail | 5: collection, the page, then the same three as the product list |
| Collection list   | 1                                                                |

Stock is reduced to a boolean inside the repository's SQL; quantities never leave the database layer.

### Inventory: requirements for later phases

`inventory_levels` holds `on_hand` and `reserved`; sellable stock is `on_hand - reserved`. `reserved` exists now so the invariants are in place, and is always 0 until checkout is built. The phases that add reservations and stock movements must keep to the following.

1. Change stock only with a single atomic statement of the form `UPDATE … SET reserved = reserved + $n WHERE variant_id = $id AND on_hand - reserved >= $n`, and treat "0 rows updated" as "not available". Never read a quantity in application code and write back a computed value.
2. Reserve, release and deduct inside the same transaction as the order or cart row that causes them.
3. Record every change in an append-only `inventory_movements` table (not yet created) written in the same transaction, so `on_hand` can always be reconciled against history.
4. Give reservations an expiry and release them with a PostgreSQL-backed job.
5. Lock variants in a consistent order (by `variant_id`) when one transaction touches several, to avoid deadlocks.
6. Keep the public API on availability states; do not expose quantities.

The existing checks (`reserved <= on_hand`, non-negative values, one unit for unique pieces) will reject any code path that breaks these rules.

### Orders: what the catalogue must not prevent

Orders will need to show what was bought at the price paid, long after the catalogue changes. Nothing here blocks that: order lines will copy name, SKU, dimensions, price and currency into their own columns at purchase time, and reference the variant with `ON DELETE RESTRICT`. Variants already cannot be cascade-deleted, prices already carry a currency, and nothing in the catalogue is designed to be overwritten in a way an order would depend on.

### Migrations

Schema changes are version-controlled SQL files in `Backend/migrations/`, generated by Drizzle Kit from `src/db/schema/` and applied only by the project's own command. The API never migrates on startup, and `drizzle-kit push` cannot run because Drizzle Kit is given no database credentials.

| Migration                  | Contents                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `0000_catalog_foundation`  | 7 enum types, 9 tables, all constraints and indexes (generated)                                  |
| `0001_updated_at_triggers` | `set_updated_at()` and one trigger per table with `updated_at` (hand-written)                    |
| `0002_runtime_role`        | `carpet_commerce_runtime` group role with `SELECT` on the nine catalogue tables (hand-written)   |
| `0003`–`0004`              | The product search document and its triggers (Phase 05)                                          |
| `0005`–`0006`              | Customer identity tables, rules and grants (Phase 06)                                            |
| `0007`–`0008`              | Shopping bag tables, triggers and grants (Phase 07)                                              |
| `0009_studio_enquiries`    | Project enquiries: three enum types, the `enquiries` table and its index (generated, Phase 08)   |
| `0010_enquiry_rules`       | The enquiries `updated_at` trigger and the runtime role's column-limited `INSERT` (hand-written) |

**Making a change**

1. Edit the table definitions in `Backend/src/db/schema/`.
2. `npm run db:generate --workspace Backend -- --name=<what_changed>`. For SQL Drizzle cannot express (triggers, data fixes), add `--custom` and write the file by hand.
3. Read the generated SQL. Look for `DROP`, `ALTER COLUMN … TYPE` and anything that rewrites or locks a large table. Destructive changes are split into expand, backfill and contract steps across separate releases.
4. `npm run test --workspace Backend` applies every migration to a disposable database through the real migration code.
5. `npm run db:migrate:status`, then `npm run db:migrate`.

**Safeguards in the migration command**

- **Target check.** The database name must start with `carpet_commerce_`. A remote host, or `NODE_ENV=production`, additionally requires `MIGRATE_CONFIRM_DATABASE=<exact name>`.
- **History verification.** Before applying anything, the applied history is compared with the files by hash and timestamp. The run is refused if an applied migration was edited, removed or reordered, if the journal is out of order (as after a bad merge), or if the database is ahead of the code. Drizzle's own migrator checks none of these.
- **Mutual exclusion.** A PostgreSQL advisory lock prevents two deployments migrating at once.
- **Atomicity.** All pending migrations run in one transaction; a failure leaves the database exactly as it was.
- **No stalls.** `lock_timeout` is 10 seconds, so a migration fails rather than queueing behind a long transaction and blocking the application.
- **Credentials.** `MIGRATION_DATABASE_URL` is used if set, so production can migrate with a schema-owning role while the API runs with a lesser one. Output names the host and database only.

**Recovery**

- _A migration fails:_ nothing was applied. Fix the SQL and run again.
- _An applied migration needs changing:_ never edit it (the hash check will refuse to proceed). Write a new migration that makes the correction.
- _A release must be rolled back:_ migrations are forward-only. Deploy the previous application version, which must still work against the newer schema; that is why destructive changes are split across releases.
- _Data was lost or corrupted:_ restore from backup. Backups and point-in-time recovery belong to the deployment phase and do not exist yet.
- _"History has diverged" in development:_ your local database was migrated from a branch that changed. Recreate the local database; never do this to a shared one.

### Testing against PostgreSQL

Backend tests are split into two Vitest projects.

- **`unit`** needs only Node: configuration, HTTP behaviour with substitute dependencies, the migration target guard, and outage handling (using a port where nothing listens).
- **`integration`** needs PostgreSQL. A global setup creates a template database named `carpet_commerce_test_<timestamp>_<random>_template` and applies the real migrations to it with the production migration code. Each test file then clones its own database from the template, so files run in parallel without sharing state, and drops it afterwards.

Test code can create or drop a database only if its name matches the disposable pattern, and otherwise connects only to PostgreSQL's `postgres` maintenance database. The development database is never opened by a test. Databases left by a crashed run are removed by the next run once they are an hour old.

The suites cover migrations (clean apply, idempotency, each history conflict, atomic failure, concurrent runs), every integrity constraint by name, the API contract and its visibility rules against synthetic fixtures, and query count, query plans, full-catalogue pagination and pool behaviour against 10,000 generated products. Latency is measured separately by `npm run perf:catalog --workspace Backend` and is not asserted in tests, to keep them deterministic.

### Database roles

The API process must not own the schema it serves.

| Role                                           | Kind                                           | May                                                                                                                                                                                                   |
| ---------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration role                                 | Owns the schema (`MIGRATION_DATABASE_URL`)     | Run migrations, create roles, seed development data                                                                                                                                                   |
| `carpet_commerce_runtime`                      | Group role, cannot log in (migration 0002)     | `USAGE` on `public`; `SELECT` on the nine catalogue tables, listed one by one; column-limited writes on the account (0006) and cart (0008) tables; column-limited `INSERT` only on `enquiries` (0010) |
| Runtime login role, e.g. `carpet_commerce_api` | Created by `npm run db:provision-runtime-role` | Log in, and whatever its group grants: nothing else                                                                                                                                                   |

- **Grants are reviewed SQL.** A new table is invisible to the API until a migration grants it. The password never enters version control: it lives only in the API's `DATABASE_URL`.
- **Provisioning.** The command refuses role names outside the `carpet_commerce_` namespace, a different host or database, passwords under 16 characters, and any existing role that is a superuser or owns objects. Re-running it rotates the password.
- **Startup check.** At startup the API checks its own role. A role that is a superuser, owns tables, or can create objects is a warning in development and a refusal to start in production.
- **Tests.** Integration tests provision a real login role and prove that it:
  - serves the whole catalogue;
  - cannot insert, update, delete or truncate any catalogue table;
  - cannot create, alter or drop tables, indexes, triggers, functions or schemas;
  - cannot read or edit migration history or run migrations;
  - cannot raise its own privileges, and survives password rotation.
- **Production requirement.** Migration 0002 creates a role, so the migrating role needs `CREATEROLE` once, or an administrator must run 0002's statements.

## Customer identity (Phase 06)

Email and password, with server-side sessions in PostgreSQL. It follows the decision recorded in PROJECT_CONTEXT.md: revocable server-side sessions, never tokens in browser storage, no client-managed JWTs. The schema separates credentials from the profile, so a verified phone number or a passkey can later be added as another credential table.

### Data

| Table                      | Holds                                                                                                        | Notes                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `customers`                | Email (trimmed, lower-cased, unique), optional name, status, email-verified time                             | Status `active ↔ disabled → closed`; a trigger makes `closed` final                  |
| `customer_credentials`     | Argon2id PHC string, when it changed                                                                         | Read only when a password is checked                                                 |
| `customer_sessions`        | SHA-256 of the cookie value, created, last seen, absolute expiry, revocation time and reason                 | The cookie value is never stored                                                     |
| `customer_tokens`          | SHA-256 of emailed one-time links, purpose, expiry, used time                                                | Verification 24 hours, reset 30 minutes; single use; a newer link retires older ones |
| `auth_throttles`           | Attempt counters per hashed key                                                                              | Brute-force limits without Redis                                                     |
| `customer_security_events` | Registrations, sign-ins and failures, sign-outs, password changes and resets, verifications, profile changes | No secrets, no email addresses; the API may insert only                              |

The tables are created by migration 0005 (generated). Migration 0006 is hand-written: `updated_at` triggers, the status guard, and grants.

The runtime role gets exactly what the API needs. Updates are column-limited: only name and email-verified time on customers, the password columns on credentials, the activity and revocation columns on sessions, and the used time on tokens. It can insert but not read security events, and it still owns nothing and can create nothing. The catalogue stays read-only.

### Passwords

- **Hashing:** Argon2id via Node's built-in `crypto.argon2` (OpenSSL 3.5; Node 24.7 or later): 19 MiB, 2 passes, 1 lane, a 16-byte salt and a 32-byte tag, stored as a PHC string.
- **Upgrades:** weaker stored parameters are re-hashed at the next successful sign-in.
- **Normalisation:** passwords are NFKC-normalised, so equivalent Unicode forms match.
- **Policy** (in line with NIST SP 800-63B):
  - 12 to 128 characters, with no composition rules;
  - common passwords, one repeated character, and passwords containing the email's local part are refused.

### Sessions

| Rule                       | Value                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token                      | 32 random bytes (256 bits), base64url; stored as SHA-256                                                                                                                                                            |
| Idle timeout               | 7 days since last use (`SESSION_IDLE_TIMEOUT_HOURS`)                                                                                                                                                                |
| Absolute timeout           | 30 days from sign-in (`SESSION_ABSOLUTE_TIMEOUT_HOURS`)                                                                                                                                                             |
| Activity                   | `last_seen_at` is written at most every 5 minutes                                                                                                                                                                   |
| Concurrent sessions        | Up to 10 per customer; signing in an 11th ends the oldest                                                                                                                                                           |
| On sign-in                 | Always a new token; any token the browser presented is revoked, never upgraded (no session fixation)                                                                                                                |
| On password change         | This session is rotated (new token); every other session ends                                                                                                                                                       |
| On password reset          | Every session ends                                                                                                                                                                                                  |
| Sign out                   | Revokes the session server-side and clears the cookie; repeating it is harmless                                                                                                                                     |
| Sign out of other devices  | Revokes every session but the current one                                                                                                                                                                           |
| Disabled or closed account | Its sessions stop working immediately (validation requires an active account)                                                                                                                                       |
| Clean-up                   | Ended sessions of a customer are deleted at their next sign-in. `npm run auth:cleanup` (migration role, run on a schedule) deletes all ended sessions and spent tokens, idle counters, and events older than a year |

### Cookie

- **Attributes:** `HttpOnly; SameSite=Lax; Path=/`, with no `Domain`.
- **Lifetime:** `Max-Age` and `Expires` match the absolute limit; the idle limit is enforced on the server.
- **Production:** the cookie is named `__Host-cc_session` and is `Secure`; startup refuses insecure cookies there. Local HTTP uses `cc_session`.
- **No-JavaScript failure mode:** a cookie that no longer works is cleared on the next authenticated request.

### API

All endpoints are under `/api/v1`. Every response is `Cache-Control: no-store`, and request bodies are limited to 8 KB.

| Endpoint                                 | Purpose                                                                                     | Success                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------- |
| `POST /auth/register`                    | `{ email, password, name? }`: creates an account and signs it in; sends a verification link | 201 + cookie                    |
| `POST /auth/login`                       | `{ email, password }`                                                                       | 200 + new cookie                |
| `POST /auth/logout`                      | Ends the session                                                                            | 204 + cleared cookie            |
| `GET /auth/session`                      | The signed-in customer and the session's times                                              | 200, or 401                     |
| `GET /account/profile`                   | Profile and the number of signed-in devices                                                 | 200, or 401                     |
| `PATCH /account/profile`                 | `{ name }` (null clears it)                                                                 | 200                             |
| `POST /account/password`                 | `{ currentPassword, newPassword }`                                                          | 200 + rotated cookie            |
| `POST /account/sessions/sign-out-others` | Ends every other session                                                                    | 200 `{ signedOut }`             |
| `POST /auth/email-verification`          | Sends a new verification link (signed in)                                                   | 202, or 200 if already verified |
| `POST /auth/email-verification/confirm`  | `{ token }`                                                                                 | 200                             |
| `POST /auth/password-reset`              | `{ email }`: the same 202 whether or not an account exists                                  | 202                             |
| `POST /auth/password-reset/confirm`      | `{ token, password }`: sets the password; ends every session                                | 200                             |

**Errors:** `VALIDATION_ERROR` (400, per field), `INVALID_CREDENTIALS` (401), `UNAUTHENTICATED` (401), `INVALID_TOKEN` (400), `EMAIL_TAKEN` (409), `FORBIDDEN_ORIGIN` (403), `TOO_MANY_ATTEMPTS` (429 with `Retry-After`), `SERVICE_UNAVAILABLE` (503).

**Responses** describe the customer as `{ email, name, emailVerified, memberSince }`. There are no internal IDs, statuses, hashes or tokens.

**Authorisation:**

- **The session decides the account.** One middleware resolves the cookie to a live session and an active customer, and the authenticated routes act on that customer only. No request carries a customer ID, and request bodies are strict, so an `id` or `email` field is a 400. Future commerce modules reuse the same `requireAuth`.

**Enumeration:**

- **Sign-in:** a wrong password, an unknown address and a disabled account get the same response. Unknown addresses cost the same Argon2id work as real ones.
- **Password reset:** answers identically for any address, and does its lookup and emailing after the response.
- **Registration:** necessarily says an address is taken (409). That is accepted for usability and limited by throttling.

### Rate limits

All limits block for a period, never permanently, so they cannot lock an owner out for good. Counters are stored in PostgreSQL.

| Action                                   | Per email address (hashed)                                   | Per client address (only when `TRUST_PROXY` is set) |
| ---------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------- |
| Sign-in failures                         | 5 in 15 minutes, then blocked 15 minutes                     | 50 in 15 minutes                                    |
| Registrations                            | 5 an hour                                                    | 10 an hour                                          |
| Password-reset requests                  | 3 an hour (extra requests get the same 202 and send nothing) | 20 an hour                                          |
| Verification emails                      | 3 an hour per customer                                       |                                                     |
| Wrong current password (password change) | 5 in 15 minutes per customer                                 |                                                     |

**Client address and proxies:**

- `TRUST_PROXY` (default 0) sets how many proxies' `X-Forwarded-For` the API trusts. With 0, the header is ignored, and per-client limits are off, because every request arrives from the storefront server and sharing one bucket would let an attacker lock everyone out.
- The storefront does not forward the visitor's address, so **leave it at 0 in production**: trusting a proxy would count every visitor as one client.
- In production, put per-client limits at the gateway, which is the only layer that sees every visitor's address.

### Cross-site request forgery

State-changing requests must pass three independent checks:

1. **React Router 8** refuses action requests whose `Origin` does not match the `Host` (400). Deployments must preserve the `Host` header, or set `allowedActionOrigins`.
2. **Each storefront action** compares `Origin` with its own origin (`SITE_URL` when set) and refuses cross-site Fetch Metadata (403).
3. **The API** requires `Origin` to be in `ALLOWED_ORIGINS` (default `PUBLIC_SITE_URL`), refuses `Sec-Fetch-Site: cross-site`, and accepts JSON only (415 otherwise), which a cross-site HTML form cannot send.

`SameSite=Lax` cookies are a further layer.

### Storefront

- **Browsers never call the account API.** Pages under `/account` are rendered, and their forms handled, by the storefront server, which forwards only the session cookie and the checked `Origin`, and passes the API's `Set-Cookie` back.
- **Forms:** every one is an ordinary POST that works without JavaScript.
- **Public pages** perform no session lookup. The header's account icon is a plain link, so catalogue pages are unchanged in cost. Since Phase 07 every page carries its visitor's bag count, so public pages send `Cache-Control: private, no-cache` and `Vary: Cookie`: a browser may keep them, a shared cache may not.
- **Return address:** `redirectTo` is the page itself. A navigation without a reload requests `/account.data?_routes=…`; `pagePath()` turns that back into `/account` (fixed in Phase 07).
- **Private headers:** account pages send `Cache-Control: no-store`, `Vary: Cookie`, `Referrer-Policy: same-origin` and `robots: noindex, nofollow`. The referrer policy is not `no-referrer`, because that makes browsers send `Origin: null` on form posts, which the same-origin checks would refuse.
- **Signed out:** visitors to `/account` go to sign-in with a `redirectTo`. Only same-site paths are accepted; anything else falls back to `/account`. An ended session is announced ("Your session has ended").
- **Emailed links** put the token in the URL fragment (`#token=…`), which browsers never send to a server. It cannot reach access logs or `Referer` headers. The page reads it and removes it from the address bar; this step needs JavaScript.
- **Verification** is a button (POST), so link scanners cannot use up the link.

### Email

- **Development and tests:** `MAIL_TRANSPORT=outbox` (the default outside production) writes each message as a file (mode 0600) to `Backend/.mail-outbox/`, which git ignores. `npm run mail:latest --workspace Backend` prints the newest one.
- **Production:** startup refuses the outbox; the default is `disabled`. Verification and reset emails then cannot be sent (logged without details), and the reset request still answers 202.
- **Delivery provider:** none is configured. That is a production blocker; see PHASE_LOG, Phases 06 and 09.
- **Adding one:** implement `Mailer` (`lib/mailer.ts`) for the chosen service, honouring `replyTo` and, where supported, `idempotencyKey`. Select it with a new `MAIL_TRANSPORT` value and keep its credentials in the environment. Account emails and enquiry notifications both use it. Tests use `createMemoryMailer` and never send.

## Shopping bag (Phase 07)

A cart held in PostgreSQL, for guests and signed-in customers. The interface calls it the bag; the code and the API call it the cart. There is no checkout: the bag ends at a subtotal.

### Data

| Table        | Holds                                                                                           | Notes                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `carts`      | Its owner: either `customer_id` or `guest_token_hash`, never both; `expires_at` for guest carts | One cart per customer and per guest token (unique indexes); UUIDv7 primary key  |
| `cart_items` | `cart_id`, `variant_id`, `quantity`, the unit price when added, the last request key            | One row per variant per cart (unique); quantity 1–10; both foreign keys cascade |

- **Checks:** exactly one owner; a guest cart must have an expiry; the token hash is 64 hex characters; quantity between 1 and 10; price not negative.
- **Indexes:** the two unique owner indexes, `(cart_id, variant_id)`, `variant_id` (for the cascade), and `expires_at` (for clean-up).
- **Migrations:** 0007 is generated from the Drizzle schema. 0008 is hand-written: `updated_at` triggers and grants. Neither touches an existing table's rows.
- **Runtime role:** `SELECT`, `INSERT`, `DELETE` on both tables; `UPDATE` only on `carts.expires_at` and on `cart_items.quantity`, `unit_price_paise_at_add` and `last_request_key`. It cannot move a cart to another owner or a line to another cart, and it still cannot write `inventory_levels`.

`unit_price_paise_at_add` is never charged or shown as the price. It exists so the bag can say "Price updated from ₹…" when the catalogue price has changed since.

### Ownership

No request names a cart. The owner is worked out on the server for every request:

1. **A live session** (the Phase 06 cookie): the customer's cart.
2. **Otherwise the guest cookie:** `cc_cart` (`__Host-cc_cart`, Secure, in production), HttpOnly, SameSite=Lax, Path=/, 60 days. Its value is 256 random bits; PostgreSQL stores only the SHA-256, so a copy of the database cannot be used to open anyone's bag.
3. **Neither:** an empty bag. Nothing is created until the first piece is added.

Line IDs appear in `PATCH` and `DELETE` paths, but they are not credentials: every statement is scoped `WHERE id = $item AND cart_id = $owner's cart`. Someone else's line ID answers 404 on change and changes nothing on removal.

A guest cart expires 60 days after its last change (each change moves the expiry). An expired or unknown token is treated as no cart; the next add starts a new one with a new cookie. `npm run auth:cleanup --workspace Backend` deletes expired guest carts. Customer carts do not expire.

### API

Under `/api/v1`. Every response is the whole bag, with `Cache-Control: no-store` and `Vary: Cookie`.

| Method and path              | Body                              | Success | Errors                                                                                                           |
| ---------------------------- | --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /cart`                  |                                   | 200     |                                                                                                                  |
| `POST /cart/items`           | `{ sku, quantity?, requestKey? }` | 200     | 400 invalid; 404 `VARIANT_NOT_FOUND`; 409 `VARIANT_UNAVAILABLE`, `SOLD_OUT`, `QUANTITY_UNAVAILABLE`, `CART_FULL` |
| `PATCH /cart/items/:itemId`  | `{ quantity }`                    | 200     | 400 invalid; 404 `ITEM_NOT_FOUND`; 409 `QUANTITY_UNAVAILABLE`                                                    |
| `DELETE /cart/items/:itemId` |                                   | 200     | 404 for a malformed ID; removing a line that is already gone is a 200                                            |

All four answer 503 during a database outage, and state-changing requests pass the same origin checks as account requests (403 `FORBIDDEN_ORIGIN`, 415 for anything but JSON). Bodies are strict: an unknown field, such as a price, is a 400.

```json
{
  "data": {
    "lines": [
      {
        "id": "019e…",
        "sku": "SYN-PLAIN-CHALK-120X180",
        "product": { "name": "…", "slug": "synthetic-plain-weave", "productType": "standard" },
        "color": "Chalk",
        "size": { "shape": "rectangle", "widthMm": 1200, "lengthMm": 1800 },
        "images": [{ "assetKey": "…", "alt": "…", "widthPx": 2400, "heightPx": 3000 }],
        "quantity": 2,
        "maxQuantity": 4,
        "unitPrice": { "currency": "INR", "amountPaise": 4800000 },
        "lineTotal": { "currency": "INR", "amountPaise": 9600000 },
        "status": "available",
        "issue": null,
        "previousUnitPrice": null
      }
    ],
    "count": 2,
    "subtotal": { "currency": "INR", "amountPaise": 9600000 },
    "hasIssues": false
  }
}
```

- `status` is `available`, `sold_out` or `unavailable` (unpublished, or withdrawn from sale).
- `issue` is `unavailable`, `sold_out`, `exceeds_stock` (more in the bag than can be sold now), `price_changed`, or null.
- `lineTotal` is null for a line that cannot be bought; such lines are left out of `subtotal`. A line with more than can be sold counts only what can be.
- `images` are up to four candidates, the variant's own first: only the storefront knows which files exist.

### Prices and stock

- **Integer paise, computed by the API.** The unit price is read from `product_variants` every time the bag is shown; line totals and the subtotal are computed from it. No request can send a price, and the storefront only formats what it receives.
- **Subtotal only.** There is no tax, delivery charge or discount, so the figure is labelled "Subtotal" and nothing is called a total.
- **Limits:** a line holds at most the sellable stock (`on_hand - reserved`), capped at 10, and at 1 for a one-of-a-kind piece; a bag holds at most 20 lines. Lowering a quantity is always allowed.
- **Refused on add:** an unknown, draft or archived variant or product (404, indistinguishable from missing); a variant withdrawn from sale; one with no stock; a quantity above the limit.
- **Nothing is reserved.** The cart reads `inventory_levels` and never writes it. Two customers can hold the same last piece; checkout will decide. A line whose piece has since sold out stays in the bag, marked, unpriced and removable.

### Concurrency

Every change runs in one transaction that first locks the cart row (`SELECT … FOR UPDATE`), then reads stock and price, then writes. Requests for the same cart are therefore applied one after another against fresh data.

- **Double clicks and retries:** the storefront sends one `requestKey` per intended add. An add whose key matches the line's last key is acknowledged without adding again.
- **New customer carts:** created with `INSERT … ON CONFLICT DO NOTHING`, so simultaneous first adds share one cart.

### Merging on sign-in

Signing in or registering with a guest bag moves it into the account, in one transaction:

1. Lock the guest cart, then the customer's cart (always in that order, so two merges cannot deadlock).
2. For each guest line, the new quantity is `min(account + guest, limit)`. Pieces that can no longer be bought, or that would exceed 20 lines, are left behind.
3. Delete the guest cart in the same transaction.
4. Clear the guest cookie on the response.

A repeated or simultaneous merge finds no guest cart and adds nothing, so quantities cannot be multiplied. A failed sign-in changes nothing. A guest bag that turns up beside a live session is folded in the same way on the next cart request. Signing out clears the count cookie; the browser is left with an empty bag, never the customer's. Signing in as a different customer shows that customer's bag only.

The identity module does not know about carts: `createIdentityRouter` takes optional `afterSignIn` and `afterSignOut` hooks, and the cart module supplies them.

### Storefront

- **Browsers never call the cart API.** The product page's action (Add to bag) and the `/cart` route's loader and action call it from the server, forwarding only the session and guest cookies and the checked `Origin`, and passing the API's `Set-Cookie` back.
- **The header count** comes from `cc_bag`, a second HttpOnly cookie the API sets on every cart response, holding only the number of pieces. The root loader reads it, so no public page asks the API for the bag. The root loader runs again only after a form submission. A browser with a session or guest cookie but no count is looked up once.
- **The drawer** is a modal `<dialog>` that loads `/cart`'s loader when opened, so prices and availability are current each time. The bag link is an ordinary link to `/cart` that opens the drawer once the page is interactive.
- **Forms:** Add to bag, the quantity buttons and Remove are ordinary POST forms. With JavaScript they are submitted in place and the page revalidates; without it the page reloads with the result. In that case the action leaves the new count in the request's context, so the header in the same response is already correct.
- **No client state:** nothing about the bag is kept in `localStorage` or in a state library. Loader data is the state.
- **Outages:** if the API cannot be reached, Add to bag says so beside the button and the bag says it is temporarily unavailable; the rest of the site works.

## Project enquiries (Phase 08)

The studio's contact form stores enquiries in PostgreSQL. The studio reads them, and their notifications are delivered, by an operator command run with the migration role. No HTTP route reads an enquiry, and the API's runtime role could not if one did.

**Lifecycle (Phase 09).**

1. **Received:** `POST /enquiries`, insert-only.
2. **Stored and queued:** a trigger adds a `studio_new_enquiry` row to `enquiry_notifications` in the same transaction.
3. **Notified:** `npm run enquiries:notify` sends it to `STUDIO_NOTIFICATION_EMAIL`.
4. **Read:** `npm run enquiries -- list|show`.
5. **Managed:** `mark <reference> read|archived`, and `export`.

An email provider outage can therefore delay a notification but never lose or reject an enquiry.

### Data

| Table                   | Holds                                                                                                                                                                                                                                              | Notes                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `enquiries`             | Name, email, kind of space, location (required from Phase 09), timing, budget, preferred contact and phone (optional), message, the time consent was given, status (`new`/`read`/`archived`), `submission_id` (unique) and the derived `reference` | No IP address, user agent or other device data              |
| `enquiry_notifications` | One row per enquiry and kind: status (`pending`/`sent`/`failed`), attempts, next attempt, last error class, sent time                                                                                                                              | No enquiry content; the runtime role has no privilege on it |

- **Checks:** name 1–120 characters; an email-shaped address up to 254; location up to 120; message up to 4,000, and at least 20 for a project enquiry; a preferred time only with a date; at most six services.
- **Enums:** `enquiry_project_type` (`residential`, `hospitality`, `workplace`, `retail`, `other`), `enquiry_timeline` (`undecided`, `within_3_months`, `3_to_6_months`, `6_to_12_months`, `over_12_months`), `enquiry_status`.
- **Index:** `(status, created_at)`, for reading new enquiries in order.
- **Migrations:**
  - `0009_studio_enquiries` (generated, additive only);
  - `0010_enquiry_rules` (hand-written: the `updated_at` trigger and the grant);
  - `0011_studio_enquiry_lifecycle` (generated, additive: new columns with defaults, the outbox table);
  - `0012_enquiry_outbox_rules` (hand-written: the outbox trigger, its `SECURITY DEFINER` function with a fixed `search_path`, and the grants);
  - `0013_consultation_requests` (Phase 11A: request type, services, property size, preferred date and time, and their checks; `message` becomes optional for consultations, so its length check is replaced; nothing is deleted or rewritten);
  - `0014_consultation_grants` (hand-written: `INSERT` on the new columns).
- **Runtime role:** `INSERT` on the columns the API writes, and nothing else: no `SELECT`, `UPDATE` or `DELETE`, and nothing at all on the outbox. A compromised API process cannot list or alter the people who wrote to the studio. Hence:
  - the repository inserts without `RETURNING`;
  - a repeated form is absorbed with a target-less `ON CONFLICT DO NOTHING`, since a conflict target would need `SELECT` on its column;
  - `submission_id` is the table's only unique column besides the generated key, so that clause can only mean "already stored". The `reference` is indexed but deliberately not unique, so a clash in its ten hex digits can never drop an enquiry; the operator command shows every match.
- **Reference:** `E-` and the first ten hex digits of the random submission ID, generated by the database. The API computes the same value to return it without reading the row.

### API

| Method and path   | Body                                                                                                                                                                                                             | Success                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `POST /enquiries` | `{ submissionId, name, email, requestType?, projectType, location, services?, propertySize?, preferredDate?, preferredTime?, timeline?, budget?, preferredContact?, phone?, message?, consent: true, website? }` | 201 `{ "data": { "received": true, "reference": "E-…" } }`; 200 with the same body when that submission ID was already stored |

- **Validation:** strict (unknown fields are a 400); text is trimmed and control characters removed; messages with more than three links are refused. Error messages are written for the person filling in the form, and the storefront shows them beside each field.
- **Automated submissions:** `website` is a field people never see (hidden from view and from assistive technology). A filled-in value is refused with a 400 and nothing is stored.
- **Rate limits** (PostgreSQL `auth_throttles`, hashed keys, shared with customer identity): 3 enquiries an hour per email address, case-insensitive; 10 an hour per client address, only when `TRUST_PROXY` names it. Over the limit: 429 with `Retry-After`. A limit is counted only after an enquiry is stored, so a failure never uses up the allowance.
- **Other answers:** the same origin and JSON checks as accounts (403, 415); 413 over 16 KB; 503 when the database is unavailable or not configured.
- **Logging:** request logs carry method, path, status and duration only; no enquiry content is logged by the API or the storefront.

### Notifications

`modules/enquiry/enquiry.notifications.ts`, run by `npm run enquiries:notify` (once, or `--watch` every minute; schedule it in production):

- **Claiming:** each due notification is claimed with `FOR UPDATE SKIP LOCKED` and settled in its own transaction, so concurrent dispatchers never send the same one.
- **Delivery:** at least once. The notification ID is passed as the message's idempotency key, for providers that support one.
- **Failures:** recorded with the error's class only (never content), then retried after 1, 5, 15, 60, 180, 360, 720 and 1,440 minutes. After the eighth failure the row is `failed`; `retry-failed` re-queues it.
- **Blocked states:** no `STUDIO_NOTIFICATION_EMAIL`; no provider (`MAIL_TRANSPORT=disabled`, the production default); a provider that refuses the key or the sender's domain; or its sending limit reached. Nothing is attempted or no attempt is counted, the row stays as it was, and the command says why.
- **Transport (Phase 10):** `MAIL_TRANSPORT=resend` is built (`lib/mailer.ts`) and tested against a substitute server. It sends the notification ID as the `Idempotency-Key`. It is not activated: see LAUNCH.md, section 4.
- **For a scheduler:** `notify` exits 1 when a notification failed for the last time, or when production cannot send. `status` prints counts only and exits 1 when one has failed or waited longer than `--max-age` minutes.
- **Message:** plain text, everything the sender gave, with reply-to set to the sender. No tracking.
- **Customer acknowledgements:** not sent. The studio has not approved them; adding one is a new `enquiry_notification_kind`.

### Operator command

`npm run enquiries -- list|show|mark|export|notify|retry-failed|status` (`scripts/enquiries.ts`, functions in `modules/enquiry/enquiry.operator.ts`):

- **Role:** connects with `MIGRATION_DATABASE_URL` (or `DATABASE_URL`). A permission error explains that the runtime role cannot read enquiries by design.
- **Production:** refused unless `--production` is passed.
- **Output:** prints to the terminal only, never to application logs.
- **Exports:** CSV, mode 0600, never over an existing file or inside the repository, with spreadsheet formulas neutralised.

There is no browser administration screen: no operator authorisation model exists, and customer accounts must not grant access to enquiries.

## Scheduled jobs (Phase 10)

Jobs are commands that end, run by the host's scheduler with the owner's role, never by the API or a URL. Commands, frequency and environment: LAUNCH.md, section 6.

- **`enquiries:notify`** may overlap itself: each notification is claimed by one run.
- **`auth:cleanup`** runs one at a time. `db/job-lock.ts` takes a PostgreSQL session advisory lock on its own connection, released when the job ends or its process dies. A second run says so and does nothing. The lock needs a direct connection: a pooler in transaction mode would hand the session to somebody else.
- **`enquiries … status`** only reads counts.

## Storefront security headers (Phase 10)

Set by the storefront itself (`app/lib/security/headers.server.ts`, applied in `app/entry.server.tsx`), so they do not depend on a gateway:

- **Content Security Policy**, in built servers only (Vite's development server needs inline scripts and a WebSocket). Scripts run only with the response's own random nonce, plus the hash of the one pre-paint script. Everything else comes from the site itself: no third parties, no framing, no plug-ins, and forms post only to the site. Inline styles are allowed, because React writes `style` attributes.
- **Always:** `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`.
- **HSTS** (one year, without subdomains) and `upgrade-insecure-requests` only in production with an https `SITE_URL`.
- **A route's own stricter header is kept:** account pages keep `Referrer-Policy: same-origin`.
- **Fonts stay files.** Vite would inline a small subset as a `data:` URL, which the policy refuses; `vite.config.ts` turns that off for fonts.
- **Not covered:** files under `/assets` and `/images` are served by `react-router-serve` before React Router, without these headers. Add `nosniff` at the edge.
- **A new external origin** (analytics, a CDN, Cloudinary) needs a deliberate change to the policy and to the privacy notice. `MEDIA_PROVIDER=cloudinary` adds Cloudinary's image origin, and nothing else, to `img-src` by itself.

`GET /healthz` answers `ok` without touching the API or the database.

## Security principles

- Secrets come only from the environment and are validated at startup. Error messages name variables, never values.
- Responses never include stack traces, connection strings or internal configuration.
- Logs are structured JSON with a request ID. Only method, path, status and duration are logged per request: no query strings, headers or bodies.
- `helmet` sets response headers on the API, with a deny-all Content Security Policy since it serves JSON only. `X-Powered-By` is removed.
- **Same-origin by design:** no CORS headers are sent. The browser reaches the API through `/api` on the frontend's origin.
- The API binds to loopback by default; the local database is published on loopback only.
- All SQL is parameterised through Drizzle. Request input is validated by Zod before it reaches a query, including the decoded contents of pagination cursors.
- Public catalogue reads run in read-only transactions, and the public response types are an allowlist: internal columns are not serialised unless explicitly mapped.
- Unpublished resources are indistinguishable from missing ones.
- The API connects with a read-only runtime role in production (see "Database roles"); it refuses to start with a role that owns the schema.
- The storefront reaches the API only from its own server. The API's address, timeouts and media settings are server-only configuration and never appear in HTML or client bundles.
- Media keys are validated before use and never followed into the file system; remote URLs are never trusted as media.
- Customer authentication uses revocable server-side sessions in an HttpOnly cookie, never tokens in browser storage (see "Customer identity").
- The shopping bag is owned by the session or by an opaque guest cookie stored only as a hash; no request names a cart or sends a price, and the cart never writes inventory (see "Shopping bag").
- **Search input (Phase 05).** Every search parameter is allowlisted and bounded:
  - queries are at most 100 characters and 8 words, reduced to letters and digits before they reach `to_tsquery`;
  - each filter takes at most 24 values;
  - sorts come from a fixed list, so no client value is ever used as a column name;
  - prices are whole rupees up to ₹100 crore;
  - pages are 48 rows at most;
  - cursors are validated and tied to their search.

  Each request's work is therefore bounded: one indexed page query, three batched summary queries and one facet statement, under the pool's statement timeout. The search table is readable, not writable, by the runtime role, and suggestions only ever return published products.

- **Rate limiting** is not implemented in the API. Every request reaches it from the storefront server, so the API cannot see real client addresses without trusted-proxy configuration. Per-client limits on `/shop` and `/search-suggestions` belong at the gateway or CDN in front of the storefront when it is deployed.

Not yet in place: gateway-level rate limiting, an activated email provider, multi-factor authentication, TLS configuration for database connections, and HTTP caching for catalogue responses and pages. CSRF protection and account rate limits exist since Phase 06; storefront security headers since Phase 10.

## Performance requirements

Targets to be validated in production conditions:

| Metric                          | Target      |
| ------------------------------- | ----------- |
| Largest Contentful Paint        | ≤ 2.5 s     |
| Interaction to Next Paint       | ≤ 200 ms    |
| Cumulative Layout Shift         | ≤ 0.1       |
| Lighthouse Performance, mobile  | ≥ 90        |
| Lighthouse Performance, desktop | ≥ 95        |
| Accessibility                   | WCAG 2.2 AA |

For the API, the initial target is p95 under 300 ms for catalogue reads at a documented load.

Standing rules: keep SSR on, add no client JavaScript without a reason, reserve dimensions for all media, self-host fonts, add no third-party scripts, and use CSS transitions rather than animation libraries. Measured results are recorded per phase in [PHASE_LOG.md](PHASE_LOG.md).

**Mobile LCP under Lighthouse's simulation (Phase 09 investigation).**

- **Observed run:** the homepage first paints after its JavaScript has downloaded and hydrated (63 ms, against 25 ms for the last script). The simulation therefore charges React and React Router's JavaScript (about 140 KiB compressed, 17 module requests) to first paint and LCP on a slow 4G link.
- **Removal experiments:**

  | Removed                | Simulated LCP | FCP   |
  | ---------------------- | ------------- | ----- |
  | Nothing                | 3.1–3.2 s     | 2.2 s |
  | JavaScript             | 2.6 s         | 1.2 s |
  | Below-fold photographs | No change     | —     |
  | Web fonts              | 3.0 s         | —     |

- **Tried and rejected:** removing the font preloads made FCP worse (2.6 s) without improving LCP.
- **Applied throttling:** the same page measures LCP 2.3–2.4 s.
- **Conclusion:** reaching 2.5 s under the simulation would need less framework JavaScript or a different hydration strategy. That is an architectural change, not a tuning one.
- **Corrected in Phase 10:** that conclusion holds only for HTTP/1.1, which is all `react-router-serve` speaks. Over HTTP/2 and TLS, as any suitable host provides, the same build measures 98 and LCP 2.3 s under the same simulation. No optimisation was made against the local server's limit. Figures and remaining risks: LAUNCH.md, section 12.

## Future module boundaries

The catalogue module exists and is read-only. Planned modules, each added in its own phase, and how they meet it:

| Module                 | Boundary with the catalogue                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue discovery    | Adds search, filters and sorting to the list endpoints, with the indexes each one needs                                                        |
| Media pipeline         | Uploading, derivatives and storage. Delivery URLs are already produced by `lib/media/resolve.server.ts`; a provider is chosen by configuration |
| Administration         | The only writer of catalogue tables; enforces the two rules the database cannot                                                                |
| Inventory              | Owns changes to `inventory_levels` and the future movements ledger, under the rules above                                                      |
| Customers and sessions | Independent of the catalogue                                                                                                                   |
| Cart (exists)          | Reads variants by `sku`; recomputes every price on the server; never writes the catalogue or inventory                                         |
| Checkout               | Turns a bag into an order: re-validates every line, reserves stock under the inventory rules above, and computes tax and delivery              |
| Payments (Razorpay)    | Works on order totals, never on catalogue rows                                                                                                 |
| Shipping               | Behind a provider interface so carriers are replaceable; uses variant dimensions                                                               |
| Orders                 | Snapshots catalogue data at purchase time                                                                                                      |
