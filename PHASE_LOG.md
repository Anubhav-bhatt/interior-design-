# Phase Log

## Phase 02 — Engineering Foundation & Initial Luxury Frontend

**Date:** 14 November 2026
**Status:** COMPLETE WITH LIMITATIONS (all required gates passed; limitations listed below are noncritical)

### Summary

Created the repository from an empty directory: an npm workspace with a server-rendered React Router frontend and an Express API, a local PostgreSQL service, shared tooling and documentation. No commerce functionality was built.

### Files added

**Root:** `package.json`, `package-lock.json`, `eslint.config.js`, `.gitignore`, `.editorconfig`, `.prettierrc.json`, `.prettierignore`, `.nvmrc`, `README.md`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, `PHASE_LOG.md`

**Frontend/**

- `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `react-router.config.ts`
- `app/root.tsx`, `app/routes.ts`, `app/routes/home.tsx`
- `app/styles/tokens.css`, `app/styles/app.css`
- `app/lib/site.ts`
- `app/components/layout/SiteHeader.tsx`, `SiteFooter.tsx`
- `app/components/ui/ActionLink.tsx`, `Eyebrow.tsx`
- `app/components/home/HeroStudy.tsx`
- `public/favicon.svg`
- `tests/home.test.tsx`

**Backend/**

- `package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `docker-compose.yml`, `.env.example`
- `src/server.ts`, `src/app.ts`
- `src/config/env.ts`, `src/db/database.ts`
- `src/lib/logger.ts`, `src/lib/errors.ts`
- `src/middleware/request-context.ts`, `src/middleware/error-handler.ts`
- `src/routes/v1.ts`, `src/modules/health/health.router.ts`
- `tests/env.test.ts`, `tests/app.test.ts`, `tests/database.test.ts`

Not created, because nothing needs them yet: `Frontend/public/images/` and a separate `Backend/src/routes` per-feature tree.

Local only and ignored by git: `Backend/.env` (generated from the example with a random local password), `node_modules/`, `Frontend/build/`, `Frontend/.react-router/`, `Backend/dist/`.

### Installed versions

| Package                                        | Version |     | Package    | Version |
| ---------------------------------------------- | ------- | --- | ---------- | ------- |
| Node.js (development machine)                  | 24.19.0 |     | Express    | 5.3.0   |
| Node.js (also verified)                        | 26.13.1 |     | Zod        | 4.6.7   |
| npm                                            | 11.17.0 |     | pg         | 8.23.1  |
| React / React DOM                              | 19.3.1  |     | pino       | 10.4.0  |
| React Router                                   | 8.5.1   |     | helmet     | 8.3.0   |
| Vite                                           | 8.3.8   |     | TypeScript | 6.0.3   |
| Tailwind CSS                                   | 4.3.5   |     | Vitest     | 5.1.0   |
| PostgreSQL (Docker image `postgres:18-alpine`) | 18.7    |     | ESLint     | 10.14.0 |

### Tests performed and outcomes

Automated gates, run from the repository root:

| Check                               | Outcome                                                       |
| ----------------------------------- | ------------------------------------------------------------- |
| `npm install` (clean, one lockfile) | Pass                                                          |
| `npm run typecheck`                 | Pass                                                          |
| `npm run lint`                      | Pass, no warnings                                             |
| `npm run format:check`              | Pass                                                          |
| `npm run test`                      | Pass: Backend 22 tests in 3 files, Frontend 6 tests in 1 file |
| `npm run build`                     | Pass                                                          |

Frontend, checked against both the dev server and the production build:

| Check                                                                                                                                                | Outcome |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Dev server starts on 5173; `/api` proxy reaches the backend                                                                                          | Pass    |
| SSR response contains meaningful HTML (12.6 kB document, 1,612 characters of visible text, all landmarks and headings, before any JavaScript)        | Pass    |
| Document metadata: `lang="en-IN"`, title, description, viewport, Open Graph                                                                          | Pass    |
| All 9 local assets referenced by the HTML return 200                                                                                                 | Pass    |
| No console errors or warnings, including hydration, at 7 viewports (320, 390, 768, 1024, 1280, 1440, 1920)                                           | Pass    |
| No horizontal overflow at any of the 7 viewports                                                                                                     | Pass    |
| Content width capped at 1480px; gutters 18px → 64px                                                                                                  | Pass    |
| Mobile menu: opens, closes on Escape, on outside tap, and after following a link                                                                     | Pass    |
| Mobile menu works with JavaScript disabled                                                                                                           | Pass    |
| Keyboard: skip link first and functional; logical tab order; 2px focus outline on every stop; menu operable by keyboard with focus returned on close | Pass    |
| All visible interactive targets on mobile are at least 44px tall                                                                                     | Pass    |
| Reduced motion disables smooth scrolling and transitions                                                                                             | Pass    |
| Unknown URL returns HTTP 404 with the styled error page and no stack trace                                                                           | Pass    |

43 scripted checks in headless Chrome passed on each build, and screenshots were reviewed by eye.

Backend:

| Check                                                                                                                                      | Outcome |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| Starts in development (TypeScript source) and production (`dist/`)                                                                         | Pass    |
| `GET /api/v1/health/live` returns 200 with the database stopped                                                                            | Pass    |
| `GET /api/v1/health/ready` returns 200 with PostgreSQL up, **503 within 2 ms of the container being stopped**, and 200 again after restart | Pass    |
| Unknown route → 404 envelope; malformed JSON → 400; oversized body → 413                                                                   | Pass    |
| Security headers present; `X-Powered-By` absent; no CORS headers                                                                           | Pass    |
| Missing or invalid configuration exits 1, naming variables without printing values                                                         | Pass    |
| Port already in use exits 1 with a single fatal log                                                                                        | Pass    |
| `SIGTERM` and `SIGINT` drain, close the pool, release the port and exit 0                                                                  | Pass    |
| Losing the database while idle is logged and does not crash the process                                                                    | Pass    |
| The local database password does not appear in any log or response                                                                         | Pass    |
| Connection timeout honoured against a socket that never answers                                                                            | Pass    |

Repository:

| Check                                                                           | Outcome                                                                                                                                       |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Only `Frontend/` and `Backend/` application folders; one lockfile               | Pass                                                                                                                                          |
| Generated output and `.env` are ignored; `.env.example` holds placeholders only | Pass                                                                                                                                          |
| Every declared dependency is used                                               | Pass (`@react-router/node`, `@react-router/serve` and `isbot` are used by React Router's server entry and the `start` script, not by imports) |
| `npm audit --omit=dev`                                                          | 0 vulnerabilities                                                                                                                             |
| Full suite, both builds and SSR on Node 26.13.1                                 | Pass                                                                                                                                          |

### Defects found by verification and fixed in this phase

1. Request logs recorded the router-relative path (`/live`), so health probes were not demoted to debug level. The path is now captured before routing.
2. A failed port bind logged "API server listening" before failing, because Express 5 passes bind errors to the listen callback. The callback now handles the error.
3. The hero action fell below the fold at 1440×900 and the visual was oversized at tablet width. The hero grid was rebalanced and now starts at 768px.
4. Bronze text at 12px failed contrast (2.92:1). Bronze is now used for decorative lines only.

### Performance findings

Lighthouse 13.6.0, headless Chrome, production build served locally with default simulated throttling. These are **lab results on localhost**, not production measurements.

|         | Performance | Accessibility | Best Practices | SEO | FCP   | LCP   | TBT  | CLS |
| ------- | ----------- | ------------- | -------------- | --- | ----- | ----- | ---- | --- |
| Mobile  | 100         | 100           | 100            | 100 | 0.8 s | 0.8 s | 0 ms | 0   |
| Desktop | 100         | 100           | 100            | 100 | 0.2 s | 0.2 s | 0 ms | 0   |

Homepage transfer: **213 KiB in 11 requests**: scripts 118 KiB (React and React Router runtime; page code is under 9 KiB), fonts 82 KiB (two preloaded Latin files), CSS 7.5 KiB, HTML 4.9 KiB. Hashed assets are served with `immutable` one-year caching.

Remaining budget against targets: LCP 0.8 s of 2.5 s; CLS 0 of 0.1. Interaction to Next Paint is a field metric and was **not measured**; lab Total Blocking Time is 0 ms. These figures will fall as real photography and product data arrive, and must be re-measured on production infrastructure.

### Not tested

- Real devices, Safari and Firefox. Verification used Chromium only. The mobile menu relies on the Popover API (supported in current Safari, Firefox and Chromium).
- Screen readers (VoiceOver, TalkBack, NVDA).
- Interaction to Next Paint and any field performance data.
- Performance and behaviour behind a production gateway.

### Known limitations

- The brand name, hero visual and homepage copy are placeholders (see `PROJECT_CONTEXT.md`).
- The frontend's HTML responses carry no security headers or CSP yet; these belong with the gateway in the deployment phase.
- No rate limiting, CSRF protection or database TLS configuration yet; none is needed until there are mutations, sessions or a remote database.
- No database schema or migration tooling.
- `eslint-plugin-jsx-a11y` is not installed because it does not yet support ESLint 10.
- TypeScript is held at 6.0.x until `typescript-eslint` supports 7.
- `npm audit` reports 9 moderate advisories, all one `minimatch` issue reached only through ESLint (development tooling). Production dependencies report none. The offered fix is a breaking downgrade and was not applied.
- No route has a `loader` yet, so there is no pending-navigation UI.
- At 1280×720 the hero action sits close to the bottom of the viewport.

### Next phase

Phase 03: catalogue data foundation. Choose migration tooling, design the product and variant schema, and expose read-only catalogue endpoints. Not started; requires approval.

---

## Phase 03 — PostgreSQL Catalog Foundation & Read-Only Product API

**Date:** 14 November 2026
**Status:** COMPLETE WITH LIMITATIONS (all twelve quality gates passed; limitations listed below are noncritical)

### Summary

Added the catalogue's relational model through two reviewed migrations, a guarded migration command, and four read-only endpoints for products and collections. The frontend was not touched. The catalogue contains no real products.

### Baseline before changes

- Git: no commits; 49 untracked files, all from Phase 02; no uncommitted changes by anyone else.
- Phase 02 gates (typecheck, lint, tests, build) all passed before any change.
- The development database had no tables.
- Fingerprints (SHA-256) were recorded for all 18 frontend files and for `Backend/.env`.

### Files added

**Backend/**

- `drizzle.config.ts`
- `migrations/0000_catalog_foundation.sql`, `migrations/0001_updated_at_triggers.sql`, `migrations/meta/` (journal and snapshots)
- `src/db/schema/enums.ts`, `columns.ts`, `taxonomy.ts`, `products.ts`, `collections.ts`, `inventory.ts`, `index.ts`
- `src/db/repositories/catalog.repository.ts`
- `src/db/migrations.ts`, `src/db/migrate.ts`
- `src/modules/catalog/catalog.router.ts`, `catalog.controller.ts`, `catalog.service.ts`, `catalog.schemas.ts`, `catalog.types.ts`
- `scripts/seed-synthetic-catalog.ts`, `scripts/benchmark-catalog.ts`
- `tests/migration-target.test.ts`, `tests/catalog.unavailable.test.ts`
- `tests/integration/global-setup.ts`, `migrations.test.ts`, `catalog.schema.test.ts`, `catalog.api.test.ts`, `catalog.performance.test.ts`
- `tests/support/test-database.ts`, `integration.ts`, `synthetic-catalog.ts`, `large-catalog.ts`

### Files changed

| File                                                                 | Change                                                                                                          |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Backend/src/db/database.ts`                                         | Binds Drizzle to the existing pool; adds pool statistics, an optional query observer, and outage classification |
| `Backend/src/lib/errors.ts`                                          | Adds `ValidationError` and optional `details` in the error envelope                                             |
| `Backend/src/middleware/error-handler.ts`                            | Maps database outages to 503; logs failed statements without their parameters                                   |
| `Backend/src/routes/v1.ts`                                           | Mounts the catalogue router, or a 503 when no database is configured                                            |
| `Backend/src/server.ts`                                              | Constructs the catalogue service                                                                                |
| `Backend/package.json`, `tsconfig.json`, `vitest.config.ts`          | Drizzle dependencies, new scripts, unit and integration test projects                                           |
| `Backend/.env.example`                                               | Documents three optional variables                                                                              |
| Root `package.json`, `package-lock.json`                             | `db:migrate`, `db:migrate:status`; lockfile                                                                     |
| `README.md`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, `PHASE_LOG.md` | Documentation                                                                                                   |

No Phase 02 test file was modified. `Backend/.env` and every file under `Frontend/` are byte-identical to the baseline.

### Dependencies added

| Package     | Version | Scope                |
| ----------- | ------- | -------------------- |
| drizzle-orm | 0.45.4  | Backend, production  |
| drizzle-kit | 0.31.11 | Backend, development |

### Migration results

| Step                                                                                   | Outcome                                                                                                                                 |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Generated SQL reviewed before use                                                      | Additive only: `CREATE TYPE`, `CREATE TABLE`, `ADD CONSTRAINT`, `CREATE INDEX`. No `DROP`, `TRUNCATE` or column rewrite                 |
| `drizzle-kit check`                                                                    | Pass                                                                                                                                    |
| Applied to an empty disposable database (every test run)                               | Pass: 9 tables, 22 indexes, 7 triggers, 2 history rows                                                                                  |
| Re-run on a migrated database                                                          | No-op                                                                                                                                   |
| Applied to `carpet_commerce_dev` with `npm run db:migrate`                             | Pass: 0 applied, 2 pending → 2 applied, 0 pending; second run a no-op                                                                   |
| Compiled command (`node dist/db/migrate.js status`)                                    | Pass                                                                                                                                    |
| Edited applied migration, diverged history, database ahead of code, misordered journal | Each refused with a specific message                                                                                                    |
| Migration failing part-way                                                             | Fully rolled back; history unchanged                                                                                                    |
| Three concurrent runs                                                                  | Migrations applied exactly once; the others refused on the lock                                                                         |
| Target guards from the command line                                                    | Refused: a database without the project prefix, production without confirmation, a remote host without confirmation, an unknown command |
| Development database and its Docker volume                                             | Preserved; contains the schema and 0 products                                                                                           |

Two defects were found during migration review and testing, and fixed before anything was applied to the development database:

1. Drizzle emitted the listing index as `DESC NULLS LAST`, which does not match `ORDER BY published_at DESC, id DESC` and would have forced a sort. Replaced with a plain ascending index scanned backwards.
2. The media dimensions check evaluated to `NULL` (which PostgreSQL accepts) when only one dimension was given. Rewritten with `num_nulls`; the other 38 checks were audited for the same flaw.

### Tests performed and outcomes

Run from the repository root with PostgreSQL 18.7 running:

| Check                                                                        | Outcome                                                        |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Pass                                                           |
| `npm run test`                                                               | Pass: Backend 150 tests in 9 files, Frontend 6 tests in 1 file |
| `npm run test:unit --workspace Backend` (no database)                        | Pass: 39 tests                                                 |
| Full backend suite on Node 26.13.1                                           | Pass: 150 tests                                                |

Backend tests by file:

| File                                                                    | Tests | Covers                                                                  |
| ----------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------- |
| `app.test.ts`, `env.test.ts`, `database.test.ts` (Phase 02, unmodified) | 22    | Health, errors, headers, configuration, pool                            |
| `migration-target.test.ts`                                              | 7     | Which databases may be migrated; no credentials in refusals             |
| `catalog.unavailable.test.ts`                                           | 10    | 503 on outage for all four endpoints; outage classification             |
| `integration/migrations.test.ts`                                        | 9     | Apply, idempotency, history conflicts, atomic failure, locking          |
| `integration/catalog.schema.test.ts`                                    | 36    | Every integrity rule, asserted by constraint name                       |
| `integration/catalog.api.test.ts`                                       | 54    | Contract, visibility, pagination, validation, 404s, read-only surface   |
| `integration/catalog.performance.test.ts`                               | 12    | Query counts, plans, full pagination and pool safety at 10,000 products |

**Schema** (each rejected by PostgreSQL, verified by constraint name): duplicate slug; duplicate SKU; duplicate variant definition; malformed slug, SKU and storage key (including `../`, absolute paths and URLs); missing product, mismatched product type, missing category, media pointing at another product's variant; deleting a product that has variants; a self-parenting category; zero and negative dimensions; unequal round or square sides; half-specified media dimensions; negative price; non-INR currency; negative stock; negative or excessive reservations; more than one unit or more than one variant for a unique piece, including three concurrent inserts; converting a multi-variant or multi-unit product to a unique piece; duplicate collection membership; publication without a timestamp; states outside the enum. Also verified: prices beyond 32 bits are stored exactly, no inexact numeric column exists, identifiers are time-ordered UUIDv7, and `updated_at` is maintained by the database.

**API:** all requirements in the phase brief are covered. Unknown, draft, archived and variant-less products return byte-identical 404 bodies (apart from the request ID), as do unknown and draft collections. 23 malformed inputs return structured 400s. A product published between two page requests causes neither a repeat nor a gap. No write method is routed on any catalogue path.

**Test effectiveness:** seven deliberate defects were introduced into the repository one at a time (serving unpublished variants, listing drafts, serving draft-variant media, serving draft collections, dropping the published-variant rule, an inclusive keyset comparison, ignoring sale status in stock). Six were caught immediately. The seventh exposed a missing fixture; after adding it, all seven are caught.

**Live verification** (dev servers, development database):

| Check                                                                | Outcome                                                                    |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| All four endpoints, directly and through the frontend's `/api` proxy | 200 with empty pages (the catalogue is empty)                              |
| Invalid limit, unknown parameter, malformed slug, unknown product    | 400, 400, 400, 404 with the documented bodies                              |
| PostgreSQL container stopped                                         | Catalogue endpoints 503 `SERVICE_UNAVAILABLE`; liveness 200; readiness 503 |
| PostgreSQL restarted                                                 | Recovered without restarting the API                                       |
| API started against a database that was never migrated               | 500 `INTERNAL_ERROR`; nothing about SQL in the response                    |
| Compiled API with `NODE_ENV=production`                              | Serves the catalogue; shuts down cleanly                                   |
| Database password in logs or responses                               | 0 occurrences                                                              |

**Regression (Phase 02):**

| Check                                                                                                                                            | Outcome                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All 22 Phase 02 backend tests and 6 frontend tests, unmodified                                                                                   | Pass                                                                                                                                                                                                                          |
| Health endpoints and database readiness                                                                                                          | Pass                                                                                                                                                                                                                          |
| SSR returns the homepage content                                                                                                                 | Pass                                                                                                                                                                                                                          |
| 43 headless-Chrome checks (console errors, hydration, layout, mobile menu, keyboard, reduced motion, no-JavaScript) on dev and production builds | 43/43 on both                                                                                                                                                                                                                 |
| Frontend source                                                                                                                                  | All 18 files byte-identical                                                                                                                                                                                                   |
| Screenshots against Phase 02 at 7 viewports                                                                                                      | 10 of 15 pixel-identical. The other 5 differ by at most 684 of 11 million pixels. Two runs of the _same_ build differ by the same amounts in the same places, so this is anti-aliasing noise in headless Chrome, not a change |

### Performance findings

Measured with `npm run perf:catalog`. **Development load on one machine, not a production result.**

- Machine: Apple M4 (10 cores), Node 24.19.0, PostgreSQL 18.7 in local Docker.
- Data (synthetic): 10,000 products (8,800 public), 35,716 variants, 30,000 media rows, 20,000 collection links, 20 collections.
- Load: 2,000 requests per endpoint from 20 concurrent clients over loopback HTTP, after a discarded warm-up; pool limit 10.

| Endpoint                                         |     p50 |     p95 |     p99 |      max | req/s |
| ------------------------------------------------ | ------: | ------: | ------: | -------: | ----: |
| `GET /products` (limit 24)                       | 14.6 ms | 19.4 ms | 23.3 ms |  33.4 ms | 1,332 |
| `GET /products` (limit 48)                       | 21.2 ms | 27.6 ms | 41.2 ms |  45.1 ms |   914 |
| `GET /products` (pages throughout the catalogue) | 14.5 ms | 19.7 ms | 23.4 ms |  29.4 ms | 1,338 |
| `GET /products/:slug`                            | 11.2 ms | 24.1 ms | 60.1 ms | 122.8 ms | 1,434 |
| `GET /collections`                               |  3.3 ms |  5.7 ms |  7.9 ms |  10.4 ms | 5,424 |
| `GET /collections/:slug` (limit 24)              | 15.9 ms | 28.8 ms | 40.9 ms |  63.3 ms | 1,126 |

Against the target of p95 under 300 ms: **met at this load, with the worst p95 at 28.8 ms.** It is unverified for production, which adds network latency to the database, real hardware and real traffic.

`EXPLAIN ANALYZE` of the statements actually issued:

- Product list, deep page: the page query is an `Index Scan Backward` on `products_published_listing_idx` reading 25 rows, with no sort; 0.10 ms. The three batched queries take 0.11–0.12 ms each.
- Product detail: `products_slug_unique`, then index scans for variants, inventory and media; 0.04–0.07 ms per statement.
- Collection detail: `Index Only Scan` on `product_collections_collection_order_idx`; 0.13 ms for the page query.
- The only sequential scans are on `materials` (6 rows), `collections` (20 rows) and `categories` (0 rows), where a scan is the correct plan.
- Pages at the start and deep in the catalogue cost the same (19.4 ms and 19.7 ms p95), as keyset pagination intends.

Database time is about 0.4 ms per request. Latency at this concurrency is dominated by the Node process and by six round trips per request (`BEGIN`, four or five statements, `COMMIT`), not by the queries.

Also verified by tests: statement count is constant for limits 1, 24 and 48; a burst of 120 concurrent requests against a pool of 5 never opened a sixth connection and left none checked out; a full walk returned all 8,800 public products exactly once.

### Security and integrity verification

- Public responses are built from an allowlist of types. Tests assert the exact key set of list and detail responses and that stock quantities, statuses, timestamps, positions and the names of hidden fixtures never appear.
- Unpublished and missing resources are indistinguishable.
- All SQL is parameterised. Injection-shaped slugs and cursors are rejected by validation with 400 before any query runs.
- Catalogue reads run in read-only transactions; a write attempted inside one is rejected by PostgreSQL (`25006`).
- Errors never include credentials, SQL, hostnames or stack traces. Failure logs contain the statement with placeholders, not the values.
- The migration command cannot be pointed at a database outside the project by accident, and prints no credentials.
- Test and benchmark code can only create or drop databases matching `carpet_commerce_test_*`. After all runs, the server holds only `postgres` and `carpet_commerce_dev`.
- `npm audit --omit=dev`: 0 vulnerabilities.

### Not tested

- Latency on production infrastructure, or with a remote database.
- Catalogues much larger than 10,000 products.
- Behaviour while an administrator is writing to the catalogue at volume (no write path exists yet).
- Migrating a database that already holds data (the first migrations create everything from nothing).
- A PostgreSQL role with reduced privileges.

### Known limitations

- **The catalogue is empty and cannot be populated through the application.** There is no admin interface; rows can be created only with SQL or the synthetic seed.
- **The storefront does not use the catalogue yet.** The frontend is deliberately unchanged.
- **No search, filtering or sorting.** Lists have one order each. Unknown query parameters are rejected.
- **No total counts or page numbers.** Keyset pagination trades them for constant cost and stability.
- **Categories are stored but have no endpoint** of their own; a product's category appears in its detail response.
- **Media has keys, not URLs.** No object storage or CDN exists.
- **Two rules are not enforced by the database:** category cycles longer than one step, and material percentages totalling more than 100. Both are assigned to the admin module.
- **Catalogue responses carry no caching headers**, so every request reaches PostgreSQL. Appropriate caching belongs with the gateway.
- **The API uses the role that owns the schema.** A read-mostly role should be introduced with deployment.
- **Each read takes six round trips** to the database. Negligible locally; worth revisiting if the production database is not on the same network.
- **`npm run test` now requires PostgreSQL.** `npm run test:unit --workspace Backend` remains database-free.
- **`npm audit` reports 12 moderate advisories, all in development tooling:** the Phase 02 `minimatch` issue under ESLint, and an `esbuild` development-server issue under Drizzle Kit, which this project uses only to generate SQL files. Production dependencies report none.
- Reservations and inventory movements are designed for (see `ARCHITECTURE.md`) but not built.
- All Phase 02 limitations still apply.

### Next phase

Phase 04: storefront catalogue pages. Server-rendered product listing, product detail and collection pages in the approved visual language, loading data from the Phase 03 API through React Router loaders. It will need real or explicitly approved placeholder imagery and a decision on media storage. Not started; requires approval.

---

## Phase 04 — Ultra-Premium Storefront & Catalog Integration

**Date:** 14 November 2026
**Status:** COMPLETE WITH LIMITATIONS (quality gates passed; limitations below are noncritical or depend on assets and decisions outside this phase)

### Summary

Connected the catalogue API to four server-rendered storefront pages: shop, collections, collection and product. Added a server-side media resolver, SEO metadata and structured data, and separated the API's database role from the schema owner. The approved homepage is unchanged apart from navigation and metadata.

### Baseline before changes

- Git: no commits; 83 untracked files from Phases 02–03; no changes by anyone else since Phase 03.
- All gates passed: typecheck, lint, format, build, and 156 tests (150 backend, 6 frontend).
- Development database: migrations 0000–0001 applied, 0 products. The API connected as `carpet_commerce`, a superuser that owns the schema.
- SHA-256 fingerprints recorded for all 72 source files under `Frontend/` and `Backend/`, and for `Backend/.env`.

### Reconciliation of the Phase 03 test count

The Phase 03 delivery report said "122 new backend tests"; that was an arithmetic error. The phase log's per-file table sums to 128, and a fresh run confirms it: 150 backend tests in total, of which 22 are from Phase 02, so **128 were added in Phase 03**.

### Files added

**Frontend/app/**

- Routes: `routes/shop.tsx`, `routes/collections.tsx`, `routes/collection.tsx`, `routes/product.tsx`
- Catalogue: `lib/catalog/client.server.ts`, `schemas.server.ts`, `loaders.server.ts`, `types.ts`, `format.ts`, `variants.ts`, `accumulate.ts`
- Media: `lib/media/keys.ts`, `lib/media/resolve.server.ts`
- Other libraries: `lib/config.server.ts`, `lib/seo.ts`, `lib/fonts.ts`
- Components:
  - `components/catalog/CatalogImage.tsx`, `MediaPlaceholder.tsx`, `ProductCard.tsx`, `ProductList.tsx`, `CollectionCard.tsx`, `PageHeader.tsx`, `EmptyState.tsx`
  - `components/product/ProductGallery.tsx`, `VariantSelector.tsx`, `ProductSpecifications.tsx`
  - `components/ui/Breadcrumbs.tsx`, `components/layout/NavigationProgress.tsx`

**Frontend/tests/:** `format.test.ts`, `variants.test.ts`, `media.test.ts`, `catalog-client.test.ts`, `accumulate.test.ts`, `contract.test.ts`, `seo.test.ts`, `pages.test.tsx`, and `fixtures/api/` (eight real API responses captured from the backend with the synthetic fixtures loaded).

**Backend/:** `migrations/0002_runtime_role.sql` (and its snapshot), `src/db/roles.ts`, `src/db/provision-runtime-role.ts`, `tests/provision-role.test.ts`, `tests/integration/runtime-role.test.ts`.

### Files changed

| File                                                                                  | Change                                                                                                                                                           |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Frontend/app/root.tsx`                                                               | Origin loader for canonical URLs; navigation progress; focus moves to `<main>` after page changes; instant scroll between pages; error copy for 404, 400 and 503 |
| `Frontend/app/routes.ts`                                                              | Four new routes                                                                                                                                                  |
| `Frontend/app/lib/site.ts`, `components/layout/SiteHeader.tsx`                        | "Shop" and "Collections" added to the navigation; the current page is marked                                                                                     |
| `Frontend/app/routes/home.tsx`                                                        | Canonical URL and `og:url` only                                                                                                                                  |
| `Frontend/app/styles/tokens.css`                                                      | One token: the 4:5 product photograph proportion                                                                                                                 |
| `Frontend/app/styles/app.css`                                                         | The page does not scroll behind the open image viewer                                                                                                            |
| `Frontend/package.json`                                                               | `zod` (already used by the backend, same version)                                                                                                                |
| `Backend/src/db/database.ts`, `Backend/src/server.ts`                                 | Startup privilege check: a warning in development, refusal in production                                                                                         |
| `Backend/tests/support/test-database.ts`, `Backend/scripts/seed-synthetic-catalog.ts` | Prefer `MIGRATION_DATABASE_URL` once the API's role is read-only; tests also clean up the roles they create                                                      |
| `Backend/package.json`, root `package.json`                                           | `db:provision-runtime-role`                                                                                                                                      |
| `eslint.config.js`                                                                    | Allows throwing React Router's `data()` responses from loaders                                                                                                   |
| `README.md`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, `PHASE_LOG.md`                  | Documentation                                                                                                                                                    |

Unchanged:

- **Phase 02 and 03 test files:** no assertion was edited.
- **Schema:** schema files and migrations 0000–0001 are byte-identical.
- **`Backend/.env`:** byte-identical.
- **Dependencies:** none added except `zod` in the frontend workspace.

### Changes to the development environment

- Migration `0002_runtime_role` applied to `carpet_commerce_dev`, which creates the cluster role `carpet_commerce_runtime` (no login).
- The eight synthetic fixtures were loaded into `carpet_commerce_dev` with the guarded seed, after confirming the target was the local development database.
- `Backend/.env` was not edited, so the development API still connects as the schema owner and logs a warning saying so. The README gives the four-step switch.

### Homepage

Changes:

- "Shop" and "Collections" were added to the header, mobile menu and footer navigation.
- Canonical and `og:url` metadata were added.

Evidence the homepage is otherwise unchanged:

- The `<main>` region was compared pixel by pixel against the Phase 03 production screenshots at 320, 390, 768, 1024, 1280, 1440 and 1920 px. It is identical at all seven in the final run. An earlier run differed in at most 684 pixels, the same anti-aliasing noise Phase 03 measured between two runs of one build.
- The Phase 02 browser script passes 43/43. Its three navigation expectations were updated to the new link order, and nothing else was changed.

The 1280×720 hero action was measured, as requested: its bottom edge is 9 px above the fold at 1280×720, 15 px at 1366×768, and 89 px at 1280×800. This is unchanged from Phase 02. I left it as is, because this phase forbids restyling the approved homepage. The fix would be a single spacing change, pending your approval.

### Tests performed and outcomes

Automated gates from the repository root:

| Check                                                                                               | Outcome                                            |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`                        | Pass                                               |
| Backend tests                                                                                       | **177 passed** in 11 files (150 existing + 27 new) |
| Frontend tests                                                                                      | **159 passed** in 9 files (6 existing + 153 new)   |
| `npm audit --omit=dev`                                                                              | 0 vulnerabilities                                  |
| Client bundle search for the API address, configuration names, the media resolver, Zod or `node:fs` | None found                                         |

New frontend tests by file:

| File                     | Tests | Covers                                                                                                                                                                        |
| ------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pages.test.tsx`         | 28    | Server-rendered shop, collections, collection and product pages; variant pricing; fallback for unknown SKUs; gallery ordering and loading; empty states; no purchase controls |
| `media.test.ts`          | 30    | Key validation (traversal, absolute paths, URLs, schemes, encodings), the local index, fallbacks, Cloudinary URLs                                                             |
| `catalog-client.test.ts` | 27    | One request per call, 404, 400 and 5xx mapping, timeout, unreachable API, refused redirects, contract violations, log hygiene, cursor validation                              |
| `format.test.ts`         | 18    | Rupee grouping, sizes in cm and ft-in, labels, descriptors                                                                                                                    |
| `variants.test.ts`       | 15    | Defaults, requested and invalid SKUs, colour and size option derivation, sparse colour-by-size grids                                                                          |
| `contract.test.ts`       | 14    | Captured API responses accepted by the frontend contract; card mapping                                                                                                        |
| `seo.test.ts`            | 13    | Meta, canonical, structured data, server configuration                                                                                                                        |
| `accumulate.test.ts`     | 8     | "Load more" appending, back and forward, catalogue drift, separate lists                                                                                                      |

New backend tests: `provision-role.test.ts` (9, no database needed) and `integration/runtime-role.test.ts` (18, real PostgreSQL role).

**Browser verification of production builds.** The servers were:

- the synthetic catalogue;
- a disposable 10,000-product catalogue;
- an empty catalogue;
- an unreachable API;
- an API slower than the timeout.

Labelled "TEST IMAGE" files were placed in the build output only, to exercise the gallery, then removed.

| Suite                                                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium: 8 pages × 8 widths (320, 375, 390, 768, 1024, 1280, 1440, 1920) | 64/64: HTTP 200, no console errors or hydration warnings, no horizontal overflow, no broken images                                                                                                                                                                                                                                                                                                                                            |
| Chromium: interactions, states and SEO                                    | 56/56 checks. Covers variant selection without a server round trip, history entries or layout change; gallery thumbnails, arrow keys, swipe, zoom dialog focus and Escape; "Load more" continuity against the API across 72 products, focus, scroll, Back restoring list and position; no-JavaScript fallbacks; keyboard order and focus outlines; mobile menu; 404, 400 and 503 pages; 4 s timeout; canonical, `noindex` and structured data |
| WebKit (Playwright 1.65 build)                                            | 12/12, including 30 page and width combinations                                                                                                                                                                                                                                                                                                                                                                                               |
| Firefox (Playwright 1.65 build)                                           | 12/12. The build emits a microtask warning on every page, including the untouched homepage, so that single message is ignored                                                                                                                                                                                                                                                                                                                 |
| Firefox 160 (installed application)                                       | 56 page and width combinations: no console errors or warnings, no overflow                                                                                                                                                                                                                                                                                                                                                                    |
| Phase 02 homepage script                                                  | 43/43                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Defects found by verification and fixed in this phase

1. **Availability text ran together** ("Sold out· Chalk") for screen readers and copied text. The visual gap came from layout, not a character. The unit test had masked it by inserting spaces when stripping tags; it now checks the exact text.
2. **Restoring scroll animated.** The Phase 02 smooth-scroll style also applied to React Router's scroll restoration, so Back visibly scrolled through 7,700 px of products. Position changes between pages are now instant; in-page links still glide.
3. **High priority went to placeholders and thumbnails**, delaying the real photograph on mobile. It now goes to the first card that has a photograph, and thumbnails are low priority.
4. **A media setting could index files that nothing served**, producing broken URLs. The setting was removed.
5. **An invalid collection slug threw synchronously** instead of returning a rejected promise.
6. **Role separation would have broken the seed command and the integration tests**, which wrote through `DATABASE_URL`. Both now use `MIGRATION_DATABASE_URL` when set.

### Performance findings

These are Lighthouse 13.6 results against the production build on this machine, served over HTTP/1.1 without a gateway. The images are flat-colour test files, so **image weights are not representative of photography**; re-measure once real images exist.

| Page                  | Mobile LCP, real throttling | Mobile LCP, simulated (default) | Mobile score | Desktop score | Desktop LCP | CLS | Transfer, requests |
| --------------------- | --------------------------: | ------------------------------: | -----------: | ------------: | ----------: | --: | ------------------ |
| Home                  |                       2.1 s |                           0.8 s |     97 / 100 |           100 |      ≤0.2 s |   0 | 220 KiB, 15        |
| Shop                  |                       2.2 s |                           2.9 s |      96 / 95 |           100 |      ≤0.6 s |   0 | 257 KiB, 25        |
| Collection            |                       2.1 s |                           2.7 s |      97 / 96 |           100 |      ≤0.6 s |   0 | 252 KiB, 25        |
| Product               |                       1.6 s |                           2.9 s |      99 / 96 |           100 |      ≤0.6 s |   0 | 293 KiB, 24        |
| Shop, 10,000 products |                       1.6 s |                           0.8 s |     99 / 100 |           100 |      ≤0.2 s |   0 | 241 KiB, 22        |

Mobile scores are given as real throttling / simulated. Accessibility, best practices and SEO scored 100 on every page and setting. Total blocking time was 0 ms everywhere.

- **Targets met:** the mobile score target (≥90) and the desktop target (≥95). CLS is 0 everywhere. Under real throttling, LCP is 1.6–2.2 s on every page, and the main photograph paints together with first paint.
- **Targets not met:** under Lighthouse's default simulated method, mobile LCP is estimated at 2.7–2.9 s for pages with images. The simulation models the image as waiting for the JavaScript, because in the fast reference trace it happened to paint after hydration. This is reported as **not met** under the default method.
- **Not measured:** INP, which needs field data. Lab total blocking time is 0 ms.
- **Weight:** client JavaScript is 127 KiB transferred. React and React Router account for 109 KiB; the product page's own code is 4.4 KiB, the shop's 0.7 KiB. Fonts are 97 KiB on pages with prices (the Latin Extended file, for ₹, is preloaded) and 82 KiB on the homepage.
- **Next lever:** HTTP/2 at the gateway. With HTTP/1.1, the ten small JavaScript modules compete with the photograph for six connections.

### Security

- **Role separation:** implemented and tested end to end against PostgreSQL, as described under "Database roles" in `ARCHITECTURE.md`. The API refuses to start in production with a role that owns the schema.
- **Local setup:** the development `.env` still uses the owner role (by instruction, it was not edited); switching takes four documented steps.
- **Pre-production requirement:** provision the runtime role in each environment. The migrating role needs `CREATEROLE` once, for migration 0002.
- **Storefront:** the API address, timeouts and media settings are server-only. Errors show no internal detail, and the frontend logs omit the API address and response bodies. Media keys are validated before use.
- **Unchanged from Phase 02:** the storefront's HTML responses still carry no security headers or Content Security Policy; that belongs with the gateway.

### Not tested

- Physical phones and tablets; Safari itself. WebKit was tested through Playwright's build, not Safari.app.
- Screen readers (VoiceOver, TalkBack, NVDA). Semantics were checked in code and by Lighthouse.
- INP or any field performance; behaviour behind an HTTP/2 gateway or CDN.
- The Cloudinary provider against a real account.
- Performance with real photography.

### Known limitations

- **No product photography exists.** Every product shows a labelled "Image to follow" placeholder until rights-cleared photographs are added under their storage keys.
- Collections have no imagery in the catalogue, so collection cards are typographic.
- Product videos are stored by the catalogue but not presented.
- There is no category page; a product's category appears only in its breadcrumb data.
- "Load more" state lives in memory for the tab. A reload of a later page shows that page alone, with a link to the start.
- Simulated mobile LCP for pages with images is above target, as explained above.
- No caching headers on pages or API responses.
- The 1280×720 hero action sits 9 px above the fold, unchanged pending approval.
- All Phase 02 and Phase 03 limitations still apply, except that the API's least-privilege role is now implemented.

### Next phase

Phase 04.5 (requested): sourcing, licensing, optimising and integrating photography. Recorded below.

---

## Phase 04.5 — Premium Carpet Image Sourcing, Optimisation & Integration

**Date:** 14 November 2026
**Status:** COMPLETE WITH LIMITATIONS (no real product photography exists, and only one editorial image met the brief; all gates pass)

### Baseline

- Phase 04 was complete, with all gates passing. Work continued in the same working tree. It is still a git repository with no commits. My earlier scratch folder had been emptied between sessions, so the browser tooling was rebuilt. Spot checks confirmed the project files held Phase 04's final state.
- Before this phase the site served no photographs: the homepage used a drawn placeholder, and every product showed "Image to follow".

### Source research and licence rules

Official terms were checked on 14 November 2026:

| Source            | Licence                                                                           | Scripted access                                                                                                                                                       | Used          |
| ----------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Pexels            | Free commercial use, no attribution required                                      | Terms §8 prohibit "the use of programs or robots for automatic data collection" and "bulk… or systematic copying"; access is through the API, and no key is available | No            |
| Unsplash          | Free commercial use, no attribution required                                      | Terms §8 prohibit access with "bots, spiders, scripts… or other automated tools" except via the API under its terms; no key is available                              | No (directly) |
| Wikimedia Commons | Per file (CC0, public domain, CC BY, CC BY-SA, …), with machine-readable metadata | Documented API, subject to the User-Agent policy and rate limits                                                                                                      | **Yes**       |

- **Commons searches:** 57 queries (living, bedroom and dining rooms; minimalist, Scandinavian and architectural interiors; hand-knotted rugs; weaving in India; looms; wool; jute; kilim; dhurrie; flat weave; textures). They also covered CC0 photographs that Commons imported from Unsplash and Pexels.
- **Filters:** only JPEG, at least 1,800 px wide, licensed CC0, public domain, CC BY or CC BY-SA, and with no flagged restrictions. 719 files passed.
- **Review:**
  - 512 previews, after excluding off-brief subjects such as places of worship, museums, animals and shops;
  - 19 shortlisted and viewed at 1,280 px;
  - 7 selected.
- **Rate limits:** Wikimedia returned HTTP 429 three times. Each time the run waited as asked and retried.
- **Unmet hero brief:** none of the legally verifiable candidates shows a premium carpet in a modern architectural interior at sufficient quality. Rooms were cluttered or dated, barely showed a rug, were dominated by third-party artworks, or were a design firm's portfolio shot.

**Rejected candidates (and why):**

- _Indigofera by TheAlfredCollection_ (CC BY-SA 4.0) is the strongest architectural rug image found. It is a named rug design photographed for another rug business, so showing it here would imply we sell it.
- _Towel or Rug Texture_: the subject is not identifiable as a rug.
- Weaving workshop scenes: they show identifiable people, and commercial use would need their consent.
- _Interior design by IRchitect_: a design firm's portfolio work.

### Asset inventory

| Category                                    | Count | Assets                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage hero (editorial)                   |     1 | Woven textile, detail: Trang Nguyen, **CC0**                                                                                                                                                                                                                    |
| Demonstration images for synthetic products |     6 | Knot on a carpet loom (Parsa 2au, CC BY-SA 4.0); carpet in progress on a loom (Zephyris, CC BY-SA 3.0); jute sacking (Tamorlan, CC BY 3.0); cut-pile carpet (Yinan Chen, public domain); raw wool (Rob, CC BY 2.0); yarn cones and notes (yeowatzup, CC BY 2.0) |
| Collection imagery                          |     0 | The only collections are synthetic test fixtures; giving them editorial imagery would invent a taxonomy                                                                                                                                                         |
| Room imagery                                |     0 | No candidate met the quality and rights bar                                                                                                                                                                                                                     |
| Real product photography                    |     0 | No real products exist                                                                                                                                                                                                                                          |

**Licence verification:**

- **Hero (CC0):** Commons' own review was still pending ("Images from Unsplash (review needed)"), so the claim was verified independently through the Internet Archive:
  - Unsplash's licence page on 2017-04-23 states that "All photos published on Unsplash are licensed under Creative Commons Zero";
  - the photo's Unsplash page was captured on 2017-05-03, while that licence applied.
- **Two Flickr imports:** passed Commons licence review.
- **Three uploads:** the uploaders' own work under CC licences.
- **One public-domain dedication:** from the photographer.

All of this evidence is recorded per image in `Frontend/media/manifest.json` and `Frontend/media/CREDITS.md`.

**Attribution:**

- `/image-credits` lists creator, source link, licence link and use for every image, and says that adapted CC BY-SA images are shared under the same licence.
- The footer links to it.
- Each gallery image shows its own credit, and the hero caption credits its photographer.

### Image optimisation

- **Crop:** every image is cropped to 4:5 around a focus point, resized without upscaling, and stripped of metadata and converted to sRGB.
- **Encoding:** AVIF (quality 52) and WebP (quality 76) at the widths the layouts use, WebP only above 1,600 px for the zoom view, plus one 800 px JPEG fallback. Tool: sharp 0.35.5 (libvips 8.18), a development dependency only.
- **Totals:** 78 files, **6.9 MB** committed, from **38.7 MB** of originals. The originals are not committed; they are re-downloadable and checksum-verified.

| Asset                            | Original           | 240 AVIF | 480 AVIF | 800 AVIF | 1200 AVIF | 1600 AVIF | Zoom WebP | Files |
| -------------------------------- | ------------------ | -------: | -------: | -------: | --------: | --------: | --------: | ----: |
| `editorial/woven-textile-detail` | 7.4 MB, 4288×2848  |        – |   18 KiB |   35 KiB |    60 KiB |    91 KiB |         – |     9 |
| `demo/hand-knotting-on-loom`     | 13.2 MB, 8000×6000 |        5 |       16 |       36 |        72 |       120 | 2400: 372 |    12 |
| `demo/knotted-band-on-loom`      | 3.5 MB, 4277×2848  |        6 |       20 |       44 |        84 |       138 | 2200: 319 |    12 |
| `demo/woven-jute`                | 2.2 MB, 3888×2592  |        8 |       26 |       63 |       116 |       174 | 2000: 316 |    12 |
| `demo/cut-pile-texture`          | 1.2 MB, 2592×1728  |       12 |       43 |      101 |       189 |         – |         – |     9 |
| `demo/raw-wool-fleece`           | 3.9 MB, 4288×2848  |        7 |       22 |       50 |        91 |       137 | 2200: 317 |    12 |
| `demo/yarn-cones-and-notes`      | 7.4 MB, 3888×2592  |        4 |       10 |       19 |        34 |        55 | 2000: 139 |    12 |

The cut-pile texture's fine grain compresses poorly; it was kept at full detail rather than blurred.

### Database integration

- `npm run db:demo-media --workspace Backend -- --confirm` (`Backend/scripts/demo-media.ts`) inserts `product_media` rows for the six demonstration placements. They sit at positions 0–1, product level only, never tied to a variant, with the alt text and dimensions from the manifest.
- **Fixture records:** the synthetic fixtures' own media records (keys under `synthetic/`, pointing at files that were never created) are moved behind the new rows (position + 10), not deleted. That is the only change to existing rows, made so a product's first image is one that exists.
- **Guards:**
  - local `carpet_commerce_dev` or a disposable test database only; `--confirm` required; production refused;
  - only `synthetic-` products and `demo/` images; positions 0–9;
  - one transaction, no deletes.
- **Against `carpet_commerce_dev`:**
  - without `--confirm`: refused;
  - first run: 6 inserted, 8 fixture records moved;
  - second run: 6 unchanged, nothing moved.
- **Unchanged:** product IDs, SKUs, prices, statuses and inventory, confirmed by a checksum over all of them before and after.
- **Not stored in the database:** the homepage hero is an editorial image, resolved from the manifest by the homepage loader.
- **Schema:** no change and no migration.

### Frontend integration

- **Homepage:** the drawn study is replaced by the photograph in the same 4:5 figure, with a credit caption. Layout, typography and spacing are unchanged. The drawing remains as a fallback if the file is ever missing.
- **Product cards and galleries:**
  - demonstration images carry a "Demonstration image" label (not on thumbnails, where it cannot be read);
  - the gallery shows the current image's credit and licence link;
  - records with no file are left out when real images exist.
- **New page `/image-credits`**, linked from the footer. This and the footer link are the only additions to approved screens, and they exist to meet licence attribution.
- **Loading change:** product grids now load only a phone's first row eagerly, after measurement showed off-screen cards competing with the first photograph.

### Tests

| Check                                          | Outcome                                                                                                                                                                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, format, build                 | Pass                                                                                                                                                                                                                                                                |
| Backend tests                                  | **187 passed** (177 + 10 new: `integration/demo-media.test.ts`)                                                                                                                                                                                                     |
| Frontend tests                                 | **170 passed** (159 + 11 new or extended: `media-manifest.test.ts`, plus media, page and home tests)                                                                                                                                                                |
| `npm run media:verify`                         | 7 assets, 78 files: present, decodable, checksums and dimensions match, no metadata, nothing unlisted                                                                                                                                                               |
| `npm audit --omit=dev`                         | 0 vulnerabilities                                                                                                                                                                                                                                                   |
| Chromium, production build: 8 pages × 8 widths | 64/64: no console errors or hydration warnings, no overflow, no broken images                                                                                                                                                                                       |
| Chromium interactions with real images         | 9/9. Zoom file fetched only on opening; focus moves to Close and returns on Escape; credit follows the selected image; variant changes keep the right images with no placeholders; 3× phones get the 1,200 px hero and ≤800 px cards; no zoom file loaded on phones |

Updated existing tests, each because the behaviour changed as requested:

- **`home.test.tsx`:** now supplies the homepage's loader data. Its Phase 02 assertion about the temporary drawing is kept unchanged, against the fallback path, and a new test covers the photograph.
- **`media.test.ts`:** one exact-object expectation gained the two new fields.
- **`pages.test.tsx`:** the image fixture gained the two new fields; the loading expectation reflects the two-card eager rule.

Two defects found by tests and fixed:

- the demonstration label was being drawn on 64 px thumbnails;
- the import command never ran when invoked, because the project path contains a space.

### Performance

Lighthouse 13 against the production build, with real images, on this machine (HTTP/1.1, no CDN). Mobile:

| Page          | LCP (real throttling) | LCP (simulated, default) | Score (real / simulated) |   CLS | Images on load                       | Page weight             |
| ------------- | --------------------: | -----------------------: | ------------------------ | ----: | ------------------------------------ | ----------------------- |
| Home          |                 2.1 s |                    2.9 s | 99 / 96                  | 0.001 | 1, 35 KiB (hero, 800 AVIF)           | 257 KiB, 18 requests    |
| Shop          |             1.5–1.6 s |                3.2–3.3 s | 99 / 92–93               |     0 | 5, 118 KiB                           | 361 KiB, 29–30 requests |
| Product       |                 2.0 s |                    2.9 s | 99 / 95                  |     0 | 4, 92 KiB (2 gallery + 2 thumbnails) | 336 KiB, 24 requests    |
| Image credits |                 1.5 s |                    0.8 s | 100 / 100                |     0 | none                                 | 220 KiB, 17 requests    |

- **Desktop:** scored 100 on every page in both modes, with LCP of 0.1–0.7 s.
- **Accessibility, best practices, SEO:** 100 on every page in every mode.
- **Versus Phase 04:** the homepage's LCP element is now the photograph rather than the headline (real-throttled 2.1 s, unchanged), and its weight grew by 37 KiB. The shop's real-throttled LCP improved from 2.2 s to 1.5 s, thanks to the eager-loading change.
- **Targets:** met under real throttling. **Not met** under Lighthouse's default simulation on mobile (2.9–3.3 s against 2.5 s), as in Phase 04, for the reason given there. INP was not measured.

### Remaining limitations

- **No real product photography.** Real products need owner- or supplier-supplied photographs of the exact pieces (see `Frontend/media/README.md`).
- **The hero is a textile detail, not a carpet in an architectural interior.** The source describes it as a woven textile, and the caption says so. A commissioned or properly licensed interior photograph is the remaining gap.
- No collection or room imagery.
- Pexels and Unsplash were not used: they need API keys (used within their API terms) or manual downloads by a person.
- The pipeline's Wikimedia User-Agent carries no contact details (none were authorised for sharing). Wikimedia's policy asks for them.
- Simulated mobile LCP is above target; field data is needed.
- Not tested in this phase: WebKit and Firefox, screen readers, physical devices.

### Next phase

Phase 05: customer accounts and server-side sessions, the prerequisite for a cart. Alternatively, if photography comes first: commissioned or licensed product photography and an admin upload path for it. Not started; requires approval.

## Phase 04.6 — Ultra-Premium UI Transformation & Visual Identity Refinement

**Date:** 14 November 2026
**Status:** COMPLETE WITH LIMITATIONS (simulated mobile LCP is still above 2.5 s, and the hero is still a textile detail; all gates pass)

### Audit (before)

Production build, screenshots at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 px of every page, plus the empty, 404 and API-down states.

- **Pale and generic:** ivory on ivory with a single green button. There was no dark surface and no accent strong enough to give the brand an identity.
- **Flat typography:** headings, labels and body sat at similar weights. Nothing was editorial except the serif.
- **Weak hero:** a two-column text and image split with a lot of empty space. At **1280×720 the only call to action sat 9 px below the fold** (open since Phase 04).
- **Bare product cards:** the image, a sans title and a price, with the demonstration label over the photograph's corner.
- **Spec-sheet product page:** price, options and specifications had equal weight. The variant tiles were thin outlines, and the right-aligned specification values were hard to scan.
- **Thin header and footer:** a right-aligned link row and a single-line footer.

### Direction (old → new)

| Aspect   | Phase 02–04.5 "Quiet Architectural Luxury" | Phase 04.6 "Modern Heritage Gallery"                                                    |
| -------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Palette  | Ivory, linen, ink, forest green, bronze    | Porcelain, paper, sand; espresso and charcoal; oxblood, brass, taupe, sage              |
| Surfaces | All light                                  | Light pages with espresso editorial sections (hero, Principles, menu, lightbox, footer) |
| Type     | Newsreader 400 for headings                | Newsreader 300 at display sizes up to 92px; 11 px tracked small capitals for labels     |
| Motifs   | Hairline before a label                    | Numbered sections, brass rules, oversized numerals, images in sand mats                 |
| Header   | Wordmark left, four links right            | Catalogue links left, wordmark centred, house links right; full-screen dark mobile menu |
| Footer   | One line                                   | Dark colophon with description and three link columns                                   |

Tokens, colour roles and component patterns are documented in `Frontend/DESIGN.md`. The palette summary is in `PROJECT_CONTEXT.md`.

### Contrast (WCAG 2.2, measured)

- **Light surfaces:** espresso 14.2:1, oxblood 8.6:1, muted 5.9:1.
- **Dark surfaces:** porcelain 14.2:1, sand 12.0:1, brass 5.4:1, taupe 4.8:1.
- **Limited use:** sage on porcelain (4.2:1) is used only for the availability dot. Brass (2.6:1), taupe (2.9:1) and the line colour (1.3:1) are decorative only on light surfaces.
- **Focus ring:** oxblood on light (8.6:1) and brass on dark (5.4:1), switched by `surface-dark`.

### Files changed

All in `Frontend/app` (32 files); no backend, test, schema, migration, media or environment file changed.

- **Styles:** `styles/tokens.css` (rewritten) and `styles/app.css` (new `surface-dark`, `link-draw` and `animate-settle` utilities; selection colour; scroll lock behind the lightbox).
- **Layout:** `root.tsx` (error page, skip link), `layout/SiteHeader.tsx`, `layout/SiteFooter.tsx`, `layout/NavigationProgress.tsx`, `lib/site.ts` (the navigation split into two groups for the header).
- **UI:** `ui/Eyebrow.tsx` (index and tone), `ui/ActionLink.tsx` (three variants), `ui/Breadcrumbs.tsx` (tone).
- **Home:** `routes/home.tsx` (recomposed: split dark hero, Approach, dark Principles with oversized numerals, entry panels), `home/HeroStudy.tsx` (palette).
- **Catalogue:** `PageHeader.tsx`, `EmptyState.tsx`, `ProductCard.tsx`, `ProductList.tsx`, `CollectionCard.tsx`, `CatalogImage.tsx` (the label can be drawn by the parent), `MediaPlaceholder.tsx`; routes `shop.tsx`, `collections.tsx`, `collection.tsx`, `image-credits.tsx`.
- **Product:** `routes/product.tsx`, `ProductGallery.tsx`, `VariantSelector.tsx`, `ProductSpecifications.tsx`.
- **Documentation:** `Frontend/DESIGN.md` (new), `PROJECT_CONTEXT.md`, `ARCHITECTURE.md` (one paragraph), this entry.

Loaders, meta, API calls, the SSR setup, prices, inventory, media records and licensing are unchanged.

### Key changes

- **Homepage hero:** a dark text panel (seven columns) beside the textile photograph (five columns), filling the first screen. The caption still reads "Woven textile, detail. Photograph: Trang Nguyen (trang3019), CC0." Nothing positions the photograph as a room or a product. The primary action is now ≥48 px tall and **above the fold at 1280×720**, 1366×768, 1440×900, 1920×1080, 390×844 and 375×667 (tested).
- **Product page:**
  - the gallery sits in a sand mat with a "01 / 02" counter and a hover "Enlarge" cue;
  - the title is light serif;
  - the price sits between rules and settles in on a variant change;
  - availability shows a sage dot;
  - the selected variant is solid espresso;
  - specifications are a two-column ruled table.

  The demonstration label and per-image credit line are unchanged.

- **Cards and listings:**
  - cards have a sand mat, a gentle image zoom on hover, a serif title and a price on a rule;
  - "One of a kind" is an oxblood label below the image rather than an overlay;
  - listings show a visible "N pieces shown" status, and "Load more pieces" is a bordered action between rules.
- **Collections:** an editorial index of numbered rows.
- **Micro-interactions:** drawn underlines, arrow nudges, image zoom on hover, the menu and lightbox fade, and the price settle. All are CSS-only and switched off under reduced motion.

### Accessibility

- **axe-core 4 (WCAG 2.0, 2.1 and 2.2, A and AA), production build:** **0 violations**.
  - Pages: home, shop, collections, a collection, two product pages, image credits, 404, empty shop and API-down.
  - Widths: 1440 and 390, plus the open mobile menu and the open zoom view.
- **Defect found and fixed:** the "Enlarge" and "Demonstration image" text inside the zoom button changed its accessible name (label-content-name-mismatch). It now sits outside the button as a visual overlay.

### Cross-browser regression (Playwright 1.65.1, production build)

| Browser                     | Result                                                                   |
| --------------------------- | ------------------------------------------------------------------------ |
| Chromium (installed Chrome) | 25/25                                                                    |
| Firefox                     | 25/25                                                                    |
| WebKit                      | 22/22 (3 tab-order checks skipped: Safari skips links on Tab by default) |

Coverage:

- 8 pages × 8 widths: no console errors, horizontal overflow or broken images;
- hero action above the fold;
- variant selection and the selected style;
- gallery thumbnails, arrows and lightbox focus return;
- "Load more" on a disposable 10,000-product catalogue, focus placement and Back scroll restoration;
- tab order through the split header;
- the focus ring colour on light and dark surfaces;
- the mobile menu;
- reduced motion;
- variant links without JavaScript;
- empty, 404, 400 and 503 states.

**Defect found (WebKit only) and fixed:** after "Load more", focus was not placed on the first new piece, because WebKit does not focus links programmatically by default. The list item now receives focus as a fallback.

The disposable catalogue database was dropped on exit, and no test databases or roles remain.

### Gates

| Check                          | Result                                    |
| ------------------------------ | ----------------------------------------- |
| Typecheck, lint, format, build | Pass                                      |
| Frontend tests                 | 170 passed (no test changed)              |
| Backend tests                  | 187 passed                                |
| `npm run media:verify`         | 7 assets, 78 files, all matching manifest |

### Performance

Lighthouse 13, production build, mobile. The 04.5 value is shown before the arrow.

| Page        | LCP (real throttling)    | LCP (simulated) | Score (real / simulated) |
| ----------- | ------------------------ | --------------- | ------------------------ |
| Home        | 2.1 → 2.2 s (now the h1) | 2.9 → 2.7 s     | 96 / 96                  |
| Shop        | 1.5 → 1.6 s, CLS 0.006   | 3.3 → 3.0 s     | 99 / 95                  |
| Product     | 2.0 → 2.0 s              | 2.9 → 3.1 s     | 99 / 94                  |
| Collections | 2.1 s                    | 0.8 s           | 97 / 100                 |

- **Desktop:** 100 everywhere.
- **Accessibility, best practices, SEO:** 100 everywhere.
- **Weight:** CSS grew from 7.5 to 12 KiB. JavaScript (125–131 KiB) and fonts (82–97 KiB) are unchanged in kind; the light weight of Newsreader is in the variable font already shipped.

**Simulated LCP gap.** Simulated mobile, with resources blocked one class at a time:

| Condition          | Product | Home                       |
| ------------------ | ------: | -------------------------- |
| Baseline           |   3.0 s | 2.7 s                      |
| No JavaScript      |   2.3 s | 2.1 s                      |
| No web fonts       |   2.8 s | 1.2 s (LCP becomes the h1) |
| No JS and no fonts |   3.1 s | 2.7 s (variance)           |

- **Finding:** the LCP image is already discoverable in the HTML and preloaded at high priority. The 0.6–0.7 s gap is the simulator charging the ~130 KiB JavaScript bundle's download and evaluation against the same simulated connection and CPU.
- **Not changed:** reducing it means code-splitting or deferring hydration, which is an SSR/architecture change outside this phase's scope.
- **Real-throttled LCP** is 1.6–2.2 s on every page.

### Remaining limitations

- Simulated mobile LCP is 2.7–3.1 s on home, shop and product (target 2.5 s). The cause is measured above; field data is still needed.
- The hero is still a textile detail. A commissioned or properly licensed interior photograph is the remaining photography gap.
- The brand name is still a placeholder. The wordmark is typeset, not designed.
- Not tested: screen readers, physical devices, Windows high-contrast mode.

### Next phase

Phase 05 (customer accounts and server-side sessions), or commissioned photography first. Not started; requires approval.

## Phase 05 — Advanced Search, Filtering, Sorting & Product Discovery

**Date:** 15 November 2026
**Status:** COMPLETE WITH LIMITATIONS (no typo tolerance, gateway rate limiting not in place, measured on localhost only; all gates pass)

### Baseline audit

- **Working tree:** still no commits; every file untracked and preserved. Gates at the start: typecheck, lint, format and build pass; 170 frontend and 187 backend tests pass.
- **Catalogue:** one product listing (`/products`, newest first, keyset cursor), with no search, filters or alternative orders. Indexes: the listing index, collection order, media order.
- **Data that exists:** materials, construction, a two-level category tree (Runners under Rugs), collections, and per-variant colour family, shape, exact size in millimetres, price in paise, sales status and stock.
- **Data that does not exist:** style, sales or any popularity signal. There is therefore no Style filter and no Popularity sort, and the default order is Newest (no "featured" flag exists).
- **PostgreSQL:** only `plpgsql` installed; `pg_trgm` and `unaccent` available but not used (see Limitations).
- **Mid-phase brief:** the Phase 05.1 brief arrived during this phase. Its "before" screenshots were taken before any frontend change, and the discovery UI was built once, directly in the 05.1 style (see the next entry).

### Search design

- **The search document:** `product_search`, one weighted `tsvector` per product, kept current by statement-level triggers (migrations 0003 and 0004).
- **Alternatives considered:**
  - **Matching at query time across seven tables:** cross-field multi-word queries ("wool ivory") need per-word OR-across-tables logic.
  - **A generated column on `products`:** it cannot read other tables, and updating it would advance `products.updated_at`.
  - **A materialised view:** stale between refreshes.
- **Triggers:** they refresh only the products a statement touched, once per statement. A 10,000-product bulk load with triggers took 5.5 s in total.
- **What is indexed:** published text only. Draft variants and unpublished collections contribute nothing; tests search for "Indigo" (a draft variant) and "Unreleased" (a draft collection) and find nothing.
- **Matching and ranking:** stemmed English and prefix matching; weights A–D; whole-name and name-prefix boosts. Details in ARCHITECTURE.md, "Product discovery API".
- **Filters:** one `LATERAL` aggregate per product over its matching published variants, so the variant rule holds in SQL. The same aggregate gives the price used for sorting and display, and the SKU the card opens.
- **Facets:** one statement per request, counting each facet under every other filter, on first pages only.
- **Cursors:** each carries an order and a fingerprint of the search, and is rejected if reused elsewhere.

### API and database changes

- **New endpoints:** `GET /api/v1/search` and `GET /api/v1/search/suggestions`.
- **Unchanged contracts:** `/products`, `/collections` and product detail.
- **Migrations:**
  - `0003_product_search` (generated by drizzle-kit): the table and its GIN index.
  - `0004_product_search_maintenance` (hand-written): document function, triggers, backfill, `REVOKE EXECUTE … FROM PUBLIC`, and `GRANT SELECT` to the runtime role.
- **Development database:** migrated with the guarded command. A checksum over every variant's ID, SKU, price, status and stock, every product's identity, status and timestamps, and every media record was identical before and after (`3d8e47ac…`). 8 documents were created for 8 products.
- **Refactor:** catalogue helpers (`SNAPSHOT`, `toPage`, `withSummaryDetails`, `toSummary`, `availabilityOf`, `pageInfo`) are now exported and reused, not duplicated.

### Frontend

- **`/shop` is the discovery page.** It uses the URL state in `lib/catalog/discovery.ts` and server-rendered results with total and counts. Around it:
  - a compact toolbar (count, Filter, Sort);
  - removable chips and Clear all;
  - a filter drawer;
  - the header search panel with suggestions;
  - matched-variant links;
  - Load more that keeps filters;
  - distinct states for no matches, a search with no matches, an empty catalogue, a link with unrecognised parts, an expired cursor (400) and an unavailable API (503).
- **Indexing:** `/shop` alone; every parameterised view is `noindex, follow` with canonical `/shop`.
- **New files:** `lib/catalog/discovery.ts`, `components/catalog/{DiscoveryToolbar,FilterPanel}.tsx`, `components/layout/SearchPanel.tsx`, `routes/search-suggestions.ts`, plus contract schemas and client methods.

### Tests

| Suite                          | Result                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| Backend (unit + PostgreSQL)    | **240 passed** (187 before + 53: 37 search API, 10 search performance, 5 outage, 1 role privilege) |
| Frontend                       | **189 passed** (170 before + 19: URL state, server-rendered discovery states, SEO rules)           |
| Typecheck, lint, format, build | Pass                                                                                               |

**Backend coverage:**

- **Text search:** single and multiple words, case, prefix and stemming, exact-name and relevance order.
- **Filters:** every filter, OR within and AND across, and the variant rule (size + stock, size + price, size + colour + stock).
- **Order and paging:** both price directions on matching prices, name order, and paging one and two rows at a time through every order without repeats or gaps.
- **Rejection:** invalid cursors (garbage, foreign endpoint, other search, other order, float scores), hidden products, injection-shaped input (SQL, tsquery operators, wildcards; the table is still intact afterwards), and 16 kinds of invalid parameter.
- **Facet semantics:** counts per facet under the other filters.
- **Suggestions:** bounded, never hidden.
- **Trigger maintenance:** renamed materials, unpublished collections, newly published variants; no catalogue row changed.
- **Outages:** a controlled 503 when the database is unreachable or not configured.

**Changed existing tests:** each change follows a requested behaviour change, and none weakens an assertion.

- `migrations.test.ts`: the expected table list gains `product_search`.
- `runtime-role.test.ts`: `product_search` is added to the tables the runtime role must be able to read and never write. This adds a check.

### Performance (10,000 varied products, 35,700 variants, localhost)

| Measure                                         | Result                                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Browse, first page (listing index, no sort)     | 0.1 ms statement                                                                                     |
| Text search                                     | GIN index (`product_search_document_idx`) in the plan                                                |
| Facet statement, whole catalogue                | 143 ms → **92 ms** after restructuring (product flags computed once; distinct pairs counted by hash) |
| Mixed load, 8 concurrent, pool of 5 (p50 / p95) | all **79 / 192 ms**: browse 158 / 231, filters 112 / 192, text 53 / 93, suggestions 41 / 56          |

- **Latency target:** p95 below 300 ms on a development machine. When the same test ran while three browsers were testing against the same machine, it exceeded 300 ms once. Repeated alone it passes (see the Phase 05.1 entry for the final run).
- **Not a production claim:** these are localhost numbers.
- **Plans:** the query-plan tests assert the GIN index for text, the listing index (no sequential scans) for browsing, and five statements per search request (page, three summary batches, facets).
- **Indexes not added:** indexes on `category_id` and `material_id` were not needed at this size (see ARCHITECTURE.md, "Indexes").

### Security

- **Bounded input:** every parameter is allowlisted and bounded; free text reaches `to_tsquery` only as letters and digits; values are bound parameters.
- **Read-only access:** the runtime role can read `product_search` and nothing else is new. The trigger function is not executable by `PUBLIC`.
- **Public fields only:** a response scan for internal field names and hidden fixture names finds none.
- **Rate limiting:** documented as a gateway responsibility, since the API sees only the storefront server's address.

### Limitations

- **No typo tolerance:** "wol" finds wool by prefix, "wooll" finds nothing. `pg_trgm` similarity over names and vocabulary is the next step if search logs show the need.
- **No accent folding** (`unaccent`), and **English stemming only:** text in Indian languages is matched as written.
- **Facet cost:** facet counts read every published variant of the matching products, about 90 ms at 35,700 variants. Ten times that catalogue would need cached or pre-aggregated counts.
- **Suggestions ignore the shop's current filters**, by design.
- **Not tested:** relevance on real product copy; search analytics; screen readers; physical devices.

## Phase 05.1 — Ultra-Premium UI/UX Refinement, Navbar Redesign & Customer-First Experience

**Date:** 15 November 2026
**Status:** COMPLETE WITH LIMITATIONS (simulated mobile LCP still above 2.5 s; the hero is still a textile detail; the catalogue is synthetic; all gates pass)

### Audit (before)

The Phase 04.6 production build, screenshots and layout measurements at 320×568, 375×667, 390×844, 768×1024, 1024×768, 1280×720, 1440×900 and 1920×1080. The causes of clutter:

- **Header:** 73px, with a centred wordmark between two split link groups. Below 1024px, a full-screen dark menu with 32px serif links in 64px rows and decorative numbering.
- **Homepage:**
  - **Unclear offer:** the first screen did not say what is sold. The headline was 86px, abstract ("Rugs composed with the restraint of architecture."), and the only solid action was "Read our approach", not shopping.
  - **Height:** the dark hero was 828px tall at 1440 and 1,142px at 390, more than a full phone screen. The page was 3,507px at 1440 and 4,787px at 390.
  - **Decoration:** "N° 01" numbering, oversized numerals and a dark Principles band.
- **Shop:** a full-width page header pushed the first product image to 432px at 1440 and 395px at 390. Three cards per row on desktop.
- **Product page:**
  - On a 390×844 phone, the name was at 827px, the price at 996px and the sizes at 1,178px: none on the first screen.
  - At 1280×720 only 70% of the image was visible, and at 1440×900 83%.
- **Throughout:** uppercase tracked labels, brass rules, image mats and 48px-plus controls.

### What changed

- **Navbar.**
  - **Layout:** brand left; Shop · Collections · Our approach centred; Search right.
  - **Height:** 64px from 768px and 56px on phones, sticky with a fixed height (no scroll listener, no layout shift).
  - **Phones:** menu, centred brand, search icon. The menu is a light 320px drawer with 52px rows in 16px sans and a visible Close button.
  - **Current-page marking:** homepage sections are never marked current.
- **Homepage:**
  - **Hero:** "Rugs and carpets for the modern Indian home.", one sentence ("Browse by size, colour and material, with every price shown in rupees."), one action ("Shop all rugs") and one text link. It sits beside the photograph, captioned exactly as before.
  - **Below the hero:** the four newest pieces (real catalogue data), collections, and one short "Our approach" section.
- **Product cards:** image, serif name, price, one quiet line (material, construction, "One of a kind"). Availability is shown only when a piece cannot be bought now. Four per row from 1280px, three from 768px, two on phones.
- **Product page:**
  - **Order:** image → name → material line → price with availability → colour → size, with specifications and the size guide in disclosures.
  - **Gallery size:** sized from the viewport height, so the whole photograph fits the first screen on every desktop size.
  - **Phones:** the image is square there, so name, price, availability, colour and the start of the size chips are on the first screen at 390×844.
  - **Gallery:** the counter and "Enlarge" overlay are gone; thumbnails show from 768px and dots on phones. Labels and credits are unchanged.
- **Discovery (Phase 05):** one 56px toolbar (count, Filter, Sort). Chips sit on one line that scrolls sideways on phones. The filter drawer and the search sheet are compact native popovers.
- **Controls:** primary 48px, secondary 44px, chips and toolbar controls 40px, icon buttons 44px.
- **Type:** hero 34–60px, headings 24–40px, product name 24–34px, card names 17px, labels 12px in sentence case.
- **Colour:** espresso only in the compact footer and the zoom view.
- **Footer:** compact, with only the groups that have real pages (Shop, Company, Information). Help and legal groups await real pages; no newsletter or social links.
- **Error and empty pages:** compacted to the same scale.

### Measured, before → after

| Measure                                     | 390×844       | 375×667             | 1280×720       | 1440×900       | 1920×1080      |
| ------------------------------------------- | ------------- | ------------------- | -------------- | -------------- | -------------- |
| Header height (px, incl. rule)              | 73 → 57       | 73 → 57             | 73 → 65        | 73 → 65        | 73 → 65        |
| Homepage hero height                        | 1,142 → 579   | 1,123 → 568         | 687 → 554      | 828 → 620      | 896 → 641      |
| Headline size (px)                          | 44 → 34       | 44 → 34             | 79 → 56        | 86 → 60        | 92 → 60        |
| Primary action, bottom edge (px)            | 551 → 295     | 551 → 295           | 616 → 524      | 697 → 563      | 740 → 528      |
| Next section starts at (px)                 | 1,215 → 636   | 1,196 → 625         | 760 → 619      | 901 → 685      | 969 → 706      |
| Homepage height (px)                        | 4,787 → 2,777 | 4,822 → 2,749       | 3,352 → 2,152  | 3,507 → 2,305  | 3,643 → 2,454  |
| Shop: first product image top (px)          | 395 → 244     | 395 → 244           | 422 → 299      | 432 → 301      | 442 → 301      |
| Shop: cards per row / at least half visible | 2/2 → 2/4     | 2/2 → 2/2           | 3/3 → 4/4      | 3/3 → 4/4      | 3/3 → 4/5      |
| Product: name top (px)                      | 827 → 510     | 808 → 495           | 200 → 118      | 200 → 118      | 200 → 118      |
| Product: price top (px)                     | 996 → 581     | 977 → 594           | 404 → 199      | 411 → 201      | 413 → 201      |
| Product: size options top (px)              | 1,178 → 692   | 1,159 → 704         | 594 → 313      | 601 → 315      | 603 → 316      |
| Product: name, price and size on screen     | no → **yes**  | no → name and price | yes → yes      | yes → yes      | yes → yes      |
| Product: share of the image on screen       | 100% → 100%   | 100% → 100%         | 70% → **100%** | 83% → **100%** | 93% → **100%** |
| Product page height (px)                    | 2,951 → 1,615 | 2,933 → 1,628       | 1,928 → 1,092  | 1,929 → 1,280  | 1,957 → 1,484  |

- **Solid actions in the homepage's first view:** one at every size, before and after; it is now "Shop all rugs" instead of "Read our approach".
- **Homepage sections:** four (hero, new pieces, collections, approach), as before four, but each with a customer purpose.
- **Mobile menu:** four destinations in 52px rows at 16px, against 64px rows at 32px serif before; it covers 320px rather than the full screen.
- **320×568:** name and price are on the first screen; the size chips start just below it.
- **Measurement scripts:** the full table at all eight widths is produced by `fold.mjs` and `compare05.py` (scratch tooling, not committed).

### The two customer journeys

**First-time visitor (1440×900, 390×844).** Within the first screen, the headline answers what is sold ("Rugs and carpets for the modern Indian home."). "Shop" is first in the navigation and "Shop all rugs" is the single solid action. The textile photograph and the start of "New in" (real pieces with prices) show the products are real and shoppable without any reading. The page reads calm: one headline, one sentence, one action.

**Opening a carpet (Plain Weave at 1440×900, 1280×720, 390×844).** Without scrolling:

- the whole photograph, with its "Demonstration image" label;
- the name and price (₹48,000), with availability ("In stock");
- the colour, and the size choices as chips (120 × 180, 160 × 230 · Sold out, 200 × 300).

Choosing a size changes the price and availability in place. Specifications and the size guide are one tap away and never in the way. There is no purchase button, because purchasing does not exist yet.

### Accessibility

- **axe-core 4 (WCAG 2.0, 2.1 and 2.2, A and AA): 38 audits, 0 violations.**
  - Pages: home, shop, filtered shop, search, no-match search, no-match filters, unrecognised-link notice, collections, collection, three product pages, image credits, 404, empty catalogue and API-down page, at 1440 and 390.
  - Open states: search with suggestions (both widths), filter drawer (both widths), mobile menu, zoom view.
- **Defect found and fixed:** the suggestion options sat inside `<ul>` lists, breaking listbox → group → option ownership (`aria-required-children`, `aria-required-parent`, `list`). The lists are now `role="none"`.
- **Keyboard and focus:** checked in the browser suites. Tab order: skip link, brand, Shop, Collections, Our approach, Search. Arrow keys and Enter in suggestions; Escape closes the list, then the panel. Focus moves into the drawers and menu and returns afterwards. The focus ring is oxblood on light surfaces.
- **Reduced motion:** honoured.
- **Targets:** all at least 24px, most 40–48px; the menu's Image credits link was raised to 44px.

### Performance

Lighthouse 13, production build, against the development API. Scores are performance / accessibility / best practices / SEO.

| Page    | Mobile, real throttling    | Mobile, simulated | Desktop         |
| ------- | -------------------------- | ----------------- | --------------- |
| Home    | 98 · LCP 2.0 s · CLS 0.001 | 93 · LCP 3.2 s    | 100 · LCP 0.7 s |
| Shop    | 99 · LCP 1.6 s · CLS 0     | 93 · LCP 3.2 s    | 100 · LCP 0.7 s |
| Product | 97 · LCP 2.3 s · CLS 0     | 95 · LCP 3.0 s    | 100 · LCP 0.6 s |
| Search  | 99 · LCP 1.7 s · CLS 0     | 93 · LCP 3.2 s    | 100 · LCP 0.7 s |

- **Other scores:** accessibility and best practices are 100 everywhere. SEO is 100 everywhere except search results (66), which are deliberately `noindex`. TBT is 0 ms everywhere.
- **Targets met:** mobile ≥ 90, desktop ≥ 95, CLS ≤ 0.1, and LCP ≤ 2.5 s under real throttling.
- **Target not met:** LCP under the default simulation (3.0–3.2 s).
- **Cause:** the LCP element is now a photograph (the hero on home, the main image on product pages). Lighthouse's trace shows it is discovered at once (load delay about 6 ms). The simulated figure comes from Lighthouse charging about 132 KiB of JavaScript against the same simulated connection; Phase 04.6 measured that blocking it saves 0.6–0.7 s. Of that JavaScript, 108 KiB is the framework (React DOM and React Router), unchanged by this phase.
- **JavaScript changes (gzip):**
  - root +1.6 KiB (search panel);
  - shop +3.6 KiB plus a 1 KiB shared chunk (filters, toolbar);
  - home −0.8 KiB;
  - product −0.3 KiB;
  - total 135 KiB.
- **Not done:** lazy-loading the filter drawer would save about 3 KiB on the shop only. That is too little to change the simulation and would complicate hydration of the no-JavaScript form.
- **INP:** not measured; interactions are client navigations without long tasks (TBT 0 ms).

### Regression

| Check                          | Result                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| Frontend tests                 | 189 passed                                                                           |
| Backend tests                  | 240 passed (performance test re-run alone: p95 202 ms)                               |
| Typecheck, lint, format, build | Pass                                                                                 |
| Chromium (installed Chrome)    | 62/62                                                                                |
| Firefox                        | 62/62                                                                                |
| WebKit                         | 60/60 (2 keyboard tab-order checks skipped: Safari does not Tab to links by default) |

The browser suite runs against four production servers: development data, a disposable 10,000-product catalogue, an empty catalogue and an unreachable API. It covers:

- every page at all eight widths, with no console errors, horizontal overflow or broken images, and the header height;
- the five-second rule at eight viewport sizes;
- name, price and sizes on the first screen of the product page;
- variant selection, the gallery and zoom;
- search, suggestions and their keyboard model;
- filters, chips, sort, Back/Forward and Clear all;
- the variant rule in results and links;
- the mobile drawer;
- forms without JavaScript;
- every empty, invalid and error state;
- Load more keeping filters at 10,000 products;
- menu, focus and reduced motion.

**Defects found by the suites and fixed:**

- **Toolbar overflow:** the toolbar overflowed at 320px. The count moved under the title on phones, and sort labels were shortened to "Lowest price" and "Highest price".
- **Escape in search:** Chromium's own Escape behaviour in search fields consumed the second Escape. Escape is now handled explicitly.
- **Single-image gallery width:** single-image galleries reserved room for a thumbnail rail and ran below the fold.

**Changed existing tests:** each change follows a requested behaviour change, and none weakens an assertion.

- `home.test.tsx`: the hero headline is the new, product-explicit copy. The loader became async (it now reads the newest pieces and collections), so the test builds its data from the extracted `homeHero()`.
- `pages.test.tsx`: the shop's test data includes the new `discovery` field. "Offers no purchase control" now forbids purchase-like buttons rather than every button, since Filter and Sort are buttons.

### Files changed (frontend)

`app/styles/tokens.css`, `app/root.tsx`, `app/routes.ts`, `app/lib/site.ts`, `app/lib/catalog/{client.server,schemas.server,loaders.server,types,discovery}.ts`, `app/lib/media/hero.server.ts`, `app/components/icons/Icons.tsx`, `app/components/layout/{SiteHeader,SearchPanel,SiteFooter}.tsx`, `app/components/ui/{ActionLink,Breadcrumbs}.tsx` (`Eyebrow.tsx` removed), `app/components/catalog/{PageHeader,EmptyState,ProductCard,ProductList,CollectionCard,CatalogImage,DiscoveryToolbar,FilterPanel}.tsx`, `app/components/product/{ProductGallery,VariantSelector,ProductSpecifications}.tsx`, and the routes `home`, `shop`, `collections`, `collection`, `product`, `image-credits`, `search-suggestions`. Tests: `discovery.test.ts`, `shop-discovery.test.tsx` (new), `home.test.tsx`, `pages.test.tsx`. Documentation: `Frontend/DESIGN.md`, `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, `README.md`, this log.

### Remaining limitations

- **Simulated LCP:** mobile LCP under Lighthouse's default simulation is 3.0–3.2 s (target 2.5 s). Under real throttling it is 1.6–2.3 s. Field data is still needed.
- **Hero:** still a woven-textile detail, not a rug in a room; a commissioned or licensed interior photograph is the remaining gap.
- **Synthetic catalogue:** all products are synthetic fixtures with demonstration images, so their names say "(test fixture)". The layouts are verified, but not with real copy.
- **Swatches:** colour swatches appear only when the catalogue records a colour value; none does yet, so colours are text chips.
- **Footer:** help and legal pages do not exist yet, so the footer has no Help or Legal group.
- **Not tested:** screen readers, physical devices, Windows high-contrast mode, INP in the field.

### Next phase

Customer accounts with server-side sessions, the prerequisite for a cart and checkout; or commissioned photography and real product data first. Not started; requires approval.

## Phase 06 — Secure Customer Identity, Server-Side Sessions & Account Foundation

**Date:** 15 November 2026
**Status:** COMPLETE WITH LIMITATIONS. Everything is implemented and verified, but there is no email delivery provider, so verification and password-reset emails cannot be sent in production. That, and the items under "Production blockers", must be resolved before launch.

### Baseline audit

- **Working tree:** still no commits; all work preserved.
- **Gates:** pass, with 189 frontend and 240 backend tests.
- **No identity code existed.** Recorded decisions: "Customer authentication will use revocable server-side sessions" (PROJECT_CONTEXT) and "not tokens stored in the browser" (ARCHITECTURE).
- **Authentication method:** none was approved, so the initial method is email and password, with the schema ready for verified email links, mobile OTP or passkeys. SMS OTP was not attempted (no provider, no agreed requirements).
- **Node 24.19:** includes `crypto.argon2` (OpenSSL 3.5.7), which runs Argon2id without an experimental warning in 15 ms at OWASP parameters. No password-hashing dependency was added; the engine floor is now Node 24.7.

### Design decisions

- **Separate tables:** profile, credentials, sessions, one-time tokens, attempt counters and security events are each their own table. Secrets are never stored: passwords as Argon2id PHC strings, session and link tokens as SHA-256 digests of 256-bit random values.
- **Sessions:**
  - stored in PostgreSQL, with an opaque HttpOnly SameSite=Lax cookie (`__Host-` and Secure in production);
  - 7-day idle and 30-day absolute limits;
  - up to 10 concurrent sessions;
  - a new token on every sign-in (no fixation);
  - rotation on password change, which ends every other session; a reset ends all of them.
- **The storefront relays the API.** Browsers never call the account API. Account pages are server-rendered, and forms are plain POSTs that work without JavaScript. The storefront forwards only the session cookie and the checked `Origin`, and passes `Set-Cookie` back.
- **Public pages do no session lookup.** The header's account icon is a plain link.
- **Email:** a local outbox (files, mode 0600, git-ignored) in development and tests; production refuses it.
- **Emailed tokens** travel in the URL fragment, so they can never reach server access logs. React Router's server logs full query strings, which is why the query string was not used.
- **Registration says when an address is taken** (409), accepted for usability and throttled. Sign-in and password reset reveal nothing.

### Database and migrations

- **`0005_customer_identity`** (generated): the six tables, constraints (normalised unique email, Argon2id format, SHA-256 formats, consistent revocation) and indexes.
- **`0006_customer_identity_rules`** (hand-written):
  - `updated_at` triggers;
  - a trigger that keeps `closed` accounts closed;
  - column-limited grants: the runtime role may update only the columns the API changes, and may insert but not read security events. The catalogue stays read-only.
- **Testing:** both were tested only on disposable `carpet_commerce_test_*` databases.
- **The development database was not migrated**, as instructed. `npm run db:migrate:status` lists 0005 and 0006 as pending; run `npm run db:migrate` to enable accounts locally. Until then, account pages answer "temporarily unavailable" and the catalogue is unaffected.

### API and storefront

- **API:** 12 endpoints under `/api/v1/auth` and `/api/v1/account`; contract, errors, rate limits and authorisation are in ARCHITECTURE.md, "Customer identity".
- **Pages:** `/account` (details, password, devices, sign out), sign-in, register, forgot and reset password, and verify email. Signed-out, session-ended, signed-out-elsewhere and every error state each have their own message.
- **Scripts:** `npm run mail:latest` (development) and `npm run auth:cleanup` (scheduled, migration role).

### Security verification

| Attempt                                                                                                                | Result                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session fixation: sign in while holding a planted valid token, or an invented one                                      | A new token is issued; the planted session is revoked; the invented value is ignored                                                                                                              |
| Reusing a cookie after sign-out, password change, reset, "sign out of other devices", disabling the account            | 401, and the cookie is cleared                                                                                                                                                                    |
| Idle (7 days) and absolute (30 days) expiry, set directly in the database                                              | 401 with the cookie cleared; the storefront says the session ended                                                                                                                                |
| CSRF: no Origin, a foreign Origin, a look-alike Origin, `Sec-Fetch-Site: cross-site`, a form-encoded body              | API 403 or 415. Storefront: React Router's built-in check refuses (400), then the action's own check (403)                                                                                        |
| Enumeration: wrong password vs. unknown address; reset for registered vs. unknown address                              | Identical status and body (only the request ID differs); unknown addresses do the same Argon2id work; reset emails happen after the response                                                      |
| Brute force: 5 wrong passwords                                                                                         | 429 with Retry-After for 15 minutes, for existing and unknown addresses alike. Per client (only with `TRUST_PROXY`): 50 failures, then 429. Without a trusted proxy, `X-Forwarded-For` is ignored |
| Cross-account access: `PATCH /account/profile` with `id` or `email`                                                    | 400 (strict bodies); no route accepts a customer ID                                                                                                                                               |
| Malformed identifiers and tokens: short, invalid characters, expired, used, a verification token used as a reset token | 400 `INVALID_TOKEN`                                                                                                                                                                               |
| Oversized body (9 KB)                                                                                                  | 413 before parsing                                                                                                                                                                                |
| Unsafe redirects after sign-in (`//evil`, `https://…`, `/\evil`, `javascript:`)                                        | Fall back to `/account`                                                                                                                                                                           |
| Secrets at rest and in logs                                                                                            | Hashes only in the database; no passwords, tokens or email addresses in events; tokens never in URLs that reach servers                                                                           |
| Database unavailable                                                                                                   | Controlled 503; no cookie set or cleared; no internals in the response                                                                                                                            |
| Runtime role privileges                                                                                                | Exactly the intended table and column privileges; cannot read events; cannot change account status or email                                                                                       |

### Accessibility

**axe-core 4 (WCAG 2.0, 2.1 and 2.2, A and AA): 24 audits, 0 violations.** It covered:

- every account page;
- sign-in error, register field errors, password-change error;
- signed-in overview;
- home and shop with the new header icon;

at 1440 and 390. Also:

- **Field help:** labels on every field; errors and hints linked with `aria-describedby` and `aria-invalid`; errors announced (`role="alert"`).
- **Password reveal:** a Show/Hide control with `aria-pressed`.
- **Keyboard:** sign-in works by keyboard (email, Tab, password, Enter).

### Performance

Lighthouse 13, production build, before (Phase 05.1) → after:

| Page          | Mobile, real throttling | Mobile, simulated         | Desktop           |
| ------------- | ----------------------- | ------------------------- | ----------------- |
| Home          | 98 · LCP 2.0 → 2.0 s    | 93 → 95 · LCP 3.2 → 3.0 s | 100 · 0.7 → 0.6 s |
| Shop          | 99 · 1.6 → 1.6 s        | 93 → 93 · 3.2 → 3.2 s     | 100 · 0.7 s       |
| Product       | 97 · 2.3 → 2.3 s        | 95 → 95 · 3.0 → 3.0 s     | 100 · 0.6 s       |
| Sign in (new) |                         | 100 · LCP 0.8 s           | 100 · 0.2 s       |

- **Other scores:** CLS ≤ 0.001 and TBT 0 ms everywhere; accessibility and best practices 100. SEO is lower only on `noindex` pages, by design: search 66, sign-in 50.
- **JavaScript:** shared root +176 B gzip (the icon link and drawer row); route manifest +230 B. Account code (2.9 KB gzip) loads only on account pages.
- **Simulated LCP:** still 3.0–3.2 s on catalogue pages (unchanged cause, see Phase 05.1). Under real throttling it is 1.6–2.3 s.

### Tests

| Suite                                  | Result                    |
| -------------------------------------- | ------------------------- |
| Backend                                | **289 passed** (240 + 49) |
| Frontend                               | **199 passed** (189 + 10) |
| Typecheck, lint, format, build         | Pass                      |
| `media:verify`, `npm audit --omit=dev` | Pass, 0 vulnerabilities   |

**Backend additions:**

- identity API integration, 29 tests;
- client-address throttling, 2;
- database outage, 5;
- unit tests: hashing, policy, tokens, cookies, configuration;
- exact runtime privileges;
- the full account flow under the runtime role.

**Frontend additions:** safe redirects, cookie forwarding, same-origin checks, error wording, private headers, and server-rendered account pages.

**Browser suites:**

| Browser  | Account flows                  | Storefront regression |
| -------- | ------------------------------ | --------------------- |
| Chromium | 26/26                          | 62/62                 |
| Firefox  | 26/26                          | 62/62                 |
| WebKit   | 25/25 (keyboard check skipped) | 60/60                 |

The account flows cover:

- signed-out redirect;
- register, profile save, sign out, and Back afterwards;
- sign-in errors and field errors;
- keyboard sign-in;
- concurrent sessions and signing out other devices;
- idle expiry;
- password change;
- verification and reset through the outbox, including a used link;
- no-JavaScript register and sign-out;
- layouts at 320–1440 with no overflow and the action on the first screen.

**Changed existing tests, each following a requested behaviour change:**

- `migrations.test.ts`: the table list includes the six identity tables.
- `runtime-role.test.ts`: two tests added (identity privileges, account flow); nothing removed.

**Defects found and fixed:**

- **Referrer policy:** a `no-referrer` policy on account pages made browsers send `Origin: null` on form posts, which the same-origin checks refused. It is now `same-origin`.
- **Form width:** account forms spanned the full width because the design tokens clear Tailwind's container scale; they now use explicit widths.
- **Rejected passwords:** with JavaScript, a rejected password stayed in its field; it is now cleared.

**Noted, not changed:** a few Phase 05.1 classes (`max-w-xl`, `max-w-md`, `max-w-2xl` on the homepage and page headers) are no-ops for the same reason, with no visible effect because grids constrain those layouts. They were left as is to avoid changing approved pages.

### Production blockers and limitations

- **Email:** no delivery provider is configured. Production uses the disabled transport, so verification and reset emails cannot be sent. A provider (and its domain authentication: SPF, DKIM, DMARC) must be added before launch.
- **Gateway rate limiting:** per-client limits need `TRUST_PROXY` set to the real proxy depth, plus gateway rate limiting. Without them only per-address limits apply, which do not stop credential stuffing across many addresses.
- **Host header:** React Router's CSRF check compares `Origin` with `Host`, so the gateway must preserve `Host` or `allowedActionOrigins` must be set.
- **Not yet built:** multi-factor authentication, account deletion, email change, a view of sessions per device, an administrator path to disable accounts.
- **Registration** reveals whether an address is registered (throttled).
- **JavaScript requirement:** reset and verification pages need JavaScript to read the token from the link's fragment.
- **Development database:** needs `npm run db:migrate` (0005, 0006) before accounts work locally.
- **Not tested:** screen readers, physical devices, INP in the field.

### Next phase

A persistent cart (and optionally a wishlist) built on the session foundation: anonymous carts merged on sign-in, server-side prices, and inventory checks without reservations. Alternatively, first an email provider and production hardening of identity (gateway limits, MFA). Not started; requires approval.

## Phase 08 — Strategic pivot: interior architecture and design studio ("Spatial Cinema")

**Date:** 17 November 2026
**Status:** COMPLETE WITH LIMITATIONS. Everything is implemented and verified except the studio photography: the 23 licensed photographs are researched, verified and recorded, but could not be downloaded because Wikimedia rate-limits this network (HTTP 429, "Too many requests"). Until they are added, the studio pages show plain stone panels where the photographs go. See "Photographs: status".

### Summary

The site is now the website of an interior architecture and design studio. The carpet store remains, unchanged in function, as a secondary shop.

- **Design system:** "Spatial Cinema".
- **Header and footer:** a new slim header and a quiet footer.
- **Studio pages:** homepage, projects index, project pages, Expertise, Studio, Contact.
- **Portfolio:** a validated content model with five clearly labelled concept studies.
- **Enquiries:** a project-enquiry workflow stored in PostgreSQL, insert-only for the API.
- **Motion:** CSS and View Transitions.

No business claim is invented anywhere: no clients, awards, team, address or completed projects.

### Audit (before)

- **Repository:** no commits; every file untracked. `Backend/.env` was read, never edited.
- **Baseline gates:** typecheck, lint, format and build passed; 236 frontend and 353 backend tests passed.
- **Phase 07 (the bag) is implemented** in code, despite having no entry in this log. It includes migrations 0007–0008, the cart module, the drawer and `/cart`, and its tests. It was verified again in this phase in three browsers, against a migrated disposable database.
- **Development database:** still at migration `0004`. Migrations 0005–0008 (accounts, bag) are pending, so accounts and the bag do not work in local development until `npm run db:migrate` is run. It was not run (no approval).
- **Before:** the homepage sold rugs: "Rugs and carpets for the modern Indian home." The navigation was Shop · Collections · Our approach, plus Search, Account and Bag; the hero was a woven-textile photograph; the palette was porcelain, espresso and oxblood. Lighthouse (earlier phases): simulated mobile LCP 2.7–3.2 s.
- **Before screenshots:** taken at 1440×900 and 390×844 of home, shop, collections, product, cart, sign-in and credits, plus full-page homepage captures. They are kept outside the repository, with the working files of this phase.

### Reference research

Each official homepage (and, where linked, its projects index) was opened once per device class with an ordinary browser engine (Playwright), and measured from the DOM. Nothing was downloaded for reuse; their photographs were studied, never copied. **Confirmed** = measured or seen; **inferred** = a judgement.

| Studio             | Confirmed                                                                                                                                              | Worth learning                         | To avoid                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------- |
| Pierre Yovanovitch | Desktop request refused (403); phone: 40px fixed header with "Menu", full-bleed project images with small captions                                     | One photograph, one caption            | (desktop not inspectable)                   |
| Joseph Dirand      | Single centred photograph on grey; four-word left navigation; 12px type; no headings, no `alt` text, no `main`                                         | Restraint: space around one image      | Inaccessible structure                      |
| India Mahdavi      | Next.js with Lenis smooth scrolling; shop icons beside the studio's; ~15 MB page                                                                       | Colour as identity (inferred)          | Smooth-scroll engine; studio and shop mixed |
| Dimorestudio       | Fixed left vertical menu in 11px capitals; full-bleed atmospheric photography; newsletter pop-up; no `main`                                            | Photography carrying the brand         | Pop-ups, missing landmarks                  |
| Studiopepe         | Blurred fixed 90px header; one centred editorial paragraph; page scrolls in a custom container                                                         | The editorial intro statement          | Custom scrolling                            |
| Lissoni & Partners | Large typographic menu over photography; projects filterable by category, location, status                                                             | Clear project filtering                | Cookie modal blocking content               |
| Patricia Urquiola  | Collage over a giant outlined wordmark; autoplay video; no landmarks                                                                                   | (a different, maximal direction)       | Autoplay, collage clutter                   |
| Masquespacio       | Full-screen preloader; 90px display headline "AWARD-WINNING…"; projects page of 93 images                                                              | Confident display type                 | Blocking loader; unverifiable claims        |
| Casa Josephine     | Centred logo header (185px); studio, shop and B&B side by side; 0 of 46 images with `alt`                                                              | Shop as one destination among several  | Missing `alt`                               |
| Lázaro Rosa-Violán | Squarespace with animated page transitions; fixed 56px header; captioned horizontal project strip                                                      | Page-to-page continuity                | —                                           |
| Norm Architects    | Transparent header over a full-bleed photograph; tracked serif capitals; grid with "ARCHITECTURE \| COMMERCIAL \| 2024" metadata; filters; ~56 MB page | Quiet metadata, header over photograph | Page weight                                 |
| Space Copenhagen   | Serif wordmark; grid of small images with tiny capitals and location; 93 of 102 images lazy, none with `alt`                                           | Small, precise captions                | Missing `alt`                               |
| Studioilse         | Timed out twice (45 s); **not inspected**                                                                                                              | —                                      | —                                           |
| MAWD               | 90px header with centred wordmark; statement `h1`; autoplay video; filter as a breadcrumb row; every image has `alt`; ~22 MB                           | Statement heading; complete `alt` text | Weight; video                               |
| MBDS               | Huge wordmark over full-bleed photography; statement over the image; project list as text; skip link                                                   | Typographic project index              | —                                           |
| Kelly Wearstler    | Shopify; floating pill navigation; video hero; projects filtered (Residential, Hotel, Restaurant & Bar, Retail)                                        | Category names in plain words          | Commerce first                              |
| Neri&Hu            | Fixed 250px left column; scattered asymmetric grid of works with filters                                                                               | Asymmetric grids                       | —                                           |
| Roar               | Bold display type on saturated blue; "350+ projects, 65+ awards, 12+ countries"                                                                        | —                                      | Unverifiable statistics                     |

**Conclusions:**

- The strongest sites let one photograph, generous space and small precise captions carry the identity.
- Asymmetric grids, plain category filters and continuity between pages are what make them memorable.
- Most are heavy (2–56 MB), many lack basic accessibility (`alt`, landmarks, skip links), and several block content (preloaders, pop-ups, cookie modals, smooth-scroll engines).
- Spatial Cinema takes the restraint and continuity, and refuses the weight, the blocking and the unverifiable claims.

### Creative direction and identity

**Spatial Cinema:** the site as an architectural exhibition. Full rationale and rules are in `Frontend/DESIGN.md`.

- **Palette:** Architectural Ivory, Gallery White, Natural Stone, Graphite, Smoked Olive (the only accent), Muted Bronze (ornament), and an Alert colour for errors. Every text pair passes WCAG AA; the ratios are listed in DESIGN.md.
- **Type:** the existing Newsreader (light, up to 120px) and Manrope. No new font, so no added weight.
- **Layout:** a 1760px studio frame; asymmetric 12-column editorial grids; 80–176px between chapters.
- **Shop:** its components keep working through aliases of the old colour names. The error text that used the old accent now uses Alert.

### Information architecture

| Path                                                                                | Purpose                                              |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `/`                                                                                 | Studio homepage                                      |
| `/projects`                                                                         | Portfolio index with category filters (`?category=`) |
| `/projects/:slug`                                                                   | A project (concept study) with spreads and "Next"    |
| `/expertise`                                                                        | Four disciplines with enquiry paths                  |
| `/studio`                                                                           | Introduction, principles, process                    |
| `/contact`                                                                          | Project enquiry                                      |
| `/shop`, `/collections`, `/products/:slug`, `/cart`, `/account/*`, `/image-credits` | Unchanged URLs and behaviour                         |

The only old URL that disappeared is the homepage anchor `/#approach`; the shop's link to it now points to `/studio`. No redirect sends a product to studio content.

### Header and footer

- **Desktop:** a 64px row. The wordmark sits on the left. On the right: Projects · Expertise · Studio · Contact, a hairline, then "Shop" in a lighter weight. The current page is underlined.
- **Shop pages:** Search, Account and Bag follow, and the header aligns to the shop's 1440px frame. On studio pages the bag appears only when it holds something.
- **Homepage:** the header lies transparently over the photograph in ivory and turns solid once the photograph passes beneath it (IntersectionObserver). The overlay rules are unlayered CSS, so they outrank Tailwind's utilities. Without JavaScript the header is solid throughout.
- **Phones:** a 56px row with the wordmark and "Menu". The menu is a right-hand drawer (native popover): the four destinations in serif, then Shop, Collections, Account, a "Discuss a project" button and Image credits. It slides and fades in both directions, closes on Escape, an outside tap or a followed link, and returns focus.
- **Footer:** quiet and dark. It holds the wordmark and description, three link groups (only existing pages) and a legal line that says the name is a placeholder and that all photographs are other photographers' work.

### Homepage

1. A full-height photograph with the label "Interior Architecture & Design", the headline "Spaces shaped around life.", "Explore projects" and the photograph's credit.
2. The studio in one statement.
3. "Selected studies": four concept studies in the asymmetric grid, under the concept-study notice.
4. A dark Expertise band with a hover preview (CSS `:has()`).
5. A material story, "Light is the first material.", linking to a study.
6. The enquiry band.

The page makes no API request, so it renders even when the API is down.

### Portfolio and project pages

- **Content model:** `lib/portfolio/` (schema, content, queries), validated at start-up and in tests, shaped as four future tables (ARCHITECTURE.md, "Portfolio").
- **Kinds:** `commission` or `concept_study`. A concept study cannot carry a year or location; the schema refuses it.
- **Five concept studies:** The Morning Apartment, A Room for Long Dinners, Concrete and Wool, Thresholds, Light on Concrete. Each has a premise ("Question"), introduction, materials and 3–4 spreads.
- **Notice:** the index, the homepage and every project page say plainly that these are concept studies illustrated with reference photography of other spaces, not completed projects.
- **Project page:** breadcrumb, `meta` line, `h1`, cover (art-directed for phones), facts, introduction, editorial spreads with captions and credits, and "Next".
- **Structured data:** `BreadcrumbList` and a `CreativeWork` with genre "Concept study".
- **Errors:** unknown or malformed slugs answer 404.

### Expertise and Studio

- **Expertise:** Interior architecture, Interior design, Space planning, and Furniture, lighting and styling. Each has a description, "typically includes", an image and "Discuss a project".
- **Studio:** an introduction, two reference prints, three principles and a five-step process.
- **No invented facts:** no founders, team, awards, clients, years of practice or address.
- **Draft notice:** both pages carry a "Draft" note while `site.draftContent` is true, because the services and process are not yet confirmed by the studio.

### Contact and enquiries

- **Form:**
  - name, email, kind of space, location (optional), timing (optional), message and consent;
  - a hidden field that only automated form fillers complete;
  - native validation, plus server field errors linked to their fields;
  - a focused error summary, typed values kept, and a focused confirmation.
- **Backend:** `modules/enquiry` (strict Zod schema, service, router), `enquiries` table (migration 0009, generated) and 0010 (trigger, and an `INSERT` grant on seven columns only).
- **Spam and abuse:**
  - the hidden field;
  - at most three links per message;
  - 3 enquiries an hour per email address, case-insensitive, with hashed keys;
  - 10 an hour per client, behind a trusted proxy only;
  - a 16 KB body limit;
  - the same origin and JSON checks as accounts.
- **Honesty:**
  - "Received" is shown only after the API's 201.
  - Failures say that nothing was stored.
  - No email is sent or claimed: there is no provider.
  - The privacy statement describes exactly this behaviour.
- **Privacy:** no IP address or device data is stored; no enquiry content is logged.
- **Development database:** not migrated (no approval). Until `npm run db:migrate`, the form says it could not be sent.

### Motion

- **Hero:** the aperture widens and the photograph settles; the headline lines rise. CSS only, never blocking.
- **Scroll reveals:** IntersectionObserver; only below the first screen; hidden instantly, revealed smoothly. Nothing is hidden without JavaScript, and printing shows everything.
- **Project hover:** a 3.5% approach and an underline draw, on pointer devices only.
- **Project navigation:** the card's photograph morphs into the cover (View Transitions). There is a root crossfade for studio navigation, and normal navigation where unsupported.
- **Other:** the header state and the menu slide.
- **Reduced motion:** all of it off.
- **No libraries:** no GSAP, smooth-scroll engine, WebGL, cursor effects or loaders.
- **View-transition API:** React Router 8.5 deprecates `viewTransition` in favour of React 19.3's `<ViewTransition>`. That needs the router's `useTransitions` mode, which changes every navigation in the shop too. The deprecated API is therefore confined to `components/studio/transitions.ts`, and the switch is left for a phase that can regression-test it.

### Media

- **Research:** 57 Commons API searches across two rounds yielded 1,258 candidates (JPEG, at least 2,600px, CC0/PD/CC BY/BY-SA, no restrictions). All were reviewed on contact sheets; 80 were shortlisted with metadata, 35 viewed at 1,280px, and 23 chosen.
- **Exclusions:** identifiable people (even partial); brand marks (a laptop logo, a bottled-water label); named hotels and businesses (an Aman hotel, Ace Hotel, Breather spaces, cafés); museums, landmarks and religious buildings (MoMA, Kiasma, Rundetårn, AGO, Saint-Germain-l'Auxerrois); and a probably AI-generated upload.
- **Licence:** all 23 are Unsplash photographs imported to Commons, CC0 only if published before 5 June 2017.
  - **Evidence for 21:** each has an Internet Archive capture of its Unsplash page from before that date.
  - **Evidence for the other 2:** the hero (uploaded 12 March 2017) and a shadow study (25 March 2017) rest on the upload time encoded in Unsplash's image id.
  - **Recorded with each file:** the evidence, plus a note that the later Unsplash License would also permit this use.
  - **Rejected:** five photographs uploaded too close to the change, or without evidence.
- **Recorded per image** in `media/manifest.json`:
  - source page and file, Commons SHA-1, creator, licence, evidence, retrieval date, original dimensions and bytes;
  - crop, widths, use and placement (generated files and SHA-256s are written by the build).
- **Pipeline changes:**
  - native-proportion editorial images (`crop.aspect: null`) and named alternate crops (`portrait` 4:5, `tall` 3:4);
  - per-asset AVIF and JPEG limits;
  - credits follow a crop to its photograph;
  - `fetch` now waits 10 s between downloads, honours `Retry-After` once, then stops;
  - an optional `MEDIA_CONTACT` for the User-Agent, supplied per run and never stored.
- **Studio pages:** `lib/studio/photos.server.ts` accepts only `editorial` images, so shop demonstration images can never appear there.
- **Existing media:** the woven-textile photograph keeps its files and record, marked "not currently placed". The demonstration images are untouched.

### Photographs: status

- **What happened:** the original downloads were refused with HTTP 429. Wikimedia's error page reads "Too many requests. Please contact the Wikimedia SRE team".
- **Retries:** about 1h 10m, 2h 10m and 2h 50m after the block began, all refused.
- **Likely cause:** this phase's own research downloaded about 1,300 preview thumbnails at roughly four per second, faster than it should have. The pipeline's User-Agent carries no contact details (none were authorised).
- **Not done:** the block was not circumvented. Fetching the byte-identical files from the Internet Archive, found by a SHA-1 check against one file, was refused by this session's permission policy and was not pursued.
- **Prepared instead:** a list of the 23 files with links, target names and SHA-1s, for a person to download in a browser.
- **After download:** `media:fetch` (verifies each file and downloads nothing when all are present), then `media:build -- studio/`, then `media:verify`.
- **What waits on it:**
  - the photographs on the studio pages;
  - 5 frontend tests (hero, three manifest checks, project credits);
  - `media:verify`;
  - the final visual review with real photography;
  - a meaningful LCP measurement.

### Database and API changes

- **New:** `enquiries` and three enum types (migrations 0009–0010, additive only, reviewed); module `modules/enquiry`; endpoint `POST /api/v1/enquiries`.
- **Unchanged:** every catalogue, account and cart table and row.
- **Disposable database:** browser testing used `carpet_commerce_test_<timestamp>_<random>_browser`, created, migrated (0000–0010) and seeded with the guarded commands, then removed. A first database with a name the cleanup does not recognise was created by mistake and dropped at once.
- **Development database:** untouched, still at `0004`.

### Tests and verification

| Check                                            | Result                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Typecheck, lint, format, build                   | Pass                                                                                                                                                                                                                                                                                                                                                         |
| `npm audit --omit=dev`                           | 0 vulnerabilities                                                                                                                                                                                                                                                                                                                                            |
| Backend                                          | **380 passed** (353 + 27: 16 enquiry unit, 10 enquiry API, 1 runtime role). Under heavy external CPU load, three timing-sensitive existing tests (latency budget, a 30 s timeout, a cookie `Max-Age` window) failed once; each passes alone and the full suite passes when the machine is quiet                                                              |
| Frontend                                         | **259 passed, 5 failing**, all because the 23 photographs are not yet built (hero, three manifest checks, project-page credits). New: `studio.test.tsx` (22) and a rewritten `home.test.tsx` (13)                                                                                                                                                            |
| Studio interactions (Chromium, Firefox, WebKit)  | **15/15 in each.** Covered: header over hero and solid after; focus to `main`; filters with Back/Forward; card to project and Back with scroll restored; next project; 404; Tab order; shop utilities; enquiries stored and confirmed with and without JavaScript; refused enquiry kept and stored nothing; reveals; reduced motion; phone menu; no overflow |
| Shop regression (Chromium, Firefox, WebKit)      | **8/8 in each.** Covered: shop and demonstration labels; search suggestions; size changes price; Add to bag and header count; drawer; `/cart` without checkout; register, sign out, sign in                                                                                                                                                                  |
| Layout                                           | 9 pages × 8 viewports (320×568 to 1920×1080): no horizontal overflow, no console errors. One defect found and fixed: the shop header overflowed by 11px at 320px                                                                                                                                                                                             |
| Accessibility (axe-core 4.11, WCAG 2.0–2.2 A/AA) | **0 violations** in 25 audits: 11 pages at 1440 and 390, the open menu, and the form with errors at both widths                                                                                                                                                                                                                                              |

Exceptions recorded in the suites:

- WebKit does not focus a button on click, so focus return after Escape is not asserted there.
- WebKit reports a cancelled route-manifest request when a test navigates away mid-request; none occurs while idle or when navigating by links.

**Defects found by verification and fixed:**

1. **Header never overlaid the photograph.** The overlay rules sat in Tailwind's `base` layer and lost to the `bg-ivory` utility. Moved to unlayered CSS.
2. **Below-the-fold content faded out after load.** It now hides instantly (`reveal-instant` for one frame), so only the reveal is animated.
3. **Phone menu lingered on close.** It stayed fully visible for 0.5 s; it now slides and fades out.
4. **Hint and error ids mismatched.** `aria-describedby` on the contact fields pointed at ids that did not exist.
5. **Accessible name ran together.** The homepage headline's lines read "shapedaround"; a space was added.
6. **Duplicate transition name.** The cover and the "Next" preview would both carry `project-cover` while leaving, which cancels the transition.
7. **Shop header too wide.** It overflowed at 320px.
8. **Header misaligned with shop content** at wide screens.
9. **Image credits test.** It expected exactly 7 images; it now counts the manifest (Phase 08 added 23).

### Performance (preliminary)

Lighthouse 13, production build on this machine, **without the photographs**:

| Preset             | Pages                        | Score | LCP                        | TBT  | CLS | Transfer                              |
| ------------------ | ---------------------------- | ----- | -------------------------- | ---- | --- | ------------------------------------- |
| Mobile (simulated) | `/`, `/projects`, `/contact` | 94–95 | 2.6–2.7 s (a text element) | 0 ms | 0   | ~240 KiB, of which 136 KiB JavaScript |
| Desktop            | same                         | 100   | 0.6 s                      | 0 ms | 0   | same                                  |

- **Other categories:** accessibility, best practices and SEO scored 100.
- **Mobile LCP:** above the 2.5 s target under the default simulation, for the cause measured in Phase 04.6: the simulation charges React and React Router's JavaScript against the first paint.
- **To re-measure** once the photographs exist; the hero photograph will become the LCP element. The hero is preloaded per screen width, AVIF first, and phones get a 3:4 crop of at most 1,280px.
- **Not measured:** INP, and anything in production.

### Files

- **Added (frontend):**
  - `app/routes/{projects,project,expertise,studio,contact}.tsx`;
  - `app/components/studio/{Picture,ProjectCard,Editorial}.tsx`, `grid.ts`, `transitions.ts`;
  - `app/lib/portfolio/{schema,content,portfolio}.server.ts`;
  - `app/lib/studio/{types.ts,photos.server.ts,content.server.ts}`;
  - `app/lib/enquiry/api.server.ts`;
  - `tests/studio.test.tsx`.
- **Added (backend):**
  - `src/db/schema/enquiry.ts`;
  - `src/db/repositories/enquiry.repository.ts`;
  - `src/modules/enquiry/{enquiry.schemas,enquiry.service,enquiry.router}.ts`;
  - `migrations/0009_studio_enquiries.sql`, `0010_enquiry_rules.sql` and their snapshots;
  - `tests/enquiry.unit.test.ts`, `tests/integration/enquiry.api.test.ts`.
- **Changed (frontend):**
  - `app/styles/{tokens,app}.css`;
  - `app/root.tsx`, `app/routes.ts`, `app/routes/home.tsx` (rewritten), `app/routes/image-credits.tsx`, `app/routes/shop.tsx` (one link);
  - `app/lib/site.ts`, `app/lib/seo.ts`, `app/lib/media/{resolve,manifest}.server.ts`;
  - `app/components/layout/{SiteHeader,SiteFooter}.tsx`;
  - `app/components/{product/AddToBag,cart/BagLines,account/AccountForm}.tsx` (error colour only);
  - `scripts/media.ts`, `media/manifest.json` (23 entries added; the textile's placement noted), `media/README.md`;
  - `tests/{home.test.tsx,seo.test.ts,pages.test.tsx}`.
- **Changed (backend):**
  - `src/app.ts`, `src/routes/v1.ts`, `src/server.ts`, `src/db/schema/index.ts`;
  - `tests/support/integration.ts`, `tests/integration/{migrations,runtime-role}.test.ts`.
- **Removed:** `app/components/home/HeroStudy.tsx` and `app/lib/media/hero.server.ts` (the old homepage's placeholder and hero loader).
- **Documentation:** README.md, ARCHITECTURE.md, PROJECT_CONTEXT.md, Frontend/DESIGN.md, this entry.
- **Not changed:** `Backend/.env`, CI/CD (none exists), deployment configuration, the development database.

### Remaining limitations and missing authentic assets

- **Studio photography is not yet on disk** (see "Photographs: status").
- **No authentic studio material:** no completed projects, studio photography, team, credentials, address, phone or confirmed services. The portfolio shows concept studies; Expertise and Studio are drafts.
- **The brand name is a placeholder** ("Working Title").
- **No email delivery:** enquiries are read from the database (README, "Reading enquiries").
- **Privacy notice:** the form's statement describes the system accurately, but a full privacy notice, retention period and lawful-basis review are for the studio and its adviser.
- **Development database** needs `npm run db:migrate` (0005–0010) for accounts, the bag and enquiries to work locally.
- **Simulated mobile LCP** is above target, and must be measured again with photographs and in production.
- **View transitions** use React Router's deprecated API until the move to React's `<ViewTransition>`.
- **Not tested:** screen readers, physical devices, Safari itself (WebKit via Playwright only), Windows high-contrast mode, INP.

### Next phase (recommended, not started)

1. Add the 23 photographs (manual download or a later automated fetch with a contact), rebuild, and repeat the visual review and Lighthouse with real photography.
2. Replace the drafts with the studio's confirmed content: services, process, name and identity.
3. Add the first completed commission with owned photography, which the content model supports.
4. Choose an email provider so new enquiries notify the studio.
5. Write privacy and legal pages.
6. Migrate the development database.

## Phase 08.1 — Studio photography, cinematic finishing and acceptance

**Date:** 17–18 November 2026
**Status:** COMPLETE WITH LIMITATIONS. All 23 photographs are in place and verified, and every test passes, including the five previously blocked. One performance target is not met under Lighthouse's default simulated mobile throttling: LCP is 2.6–3.2 s against a 2.5 s target, while scores stay 92–95. With applied (devtools) throttling, LCP is 2.0–2.4 s. See "Performance".

### Summary

- **All 23 approved photographs are in place.** Each is byte-identical to the file reviewed on Wikimedia Commons (SHA-1 and size), imported through the pipeline, built and verified. No studio page shows a placeholder.
- **Sources:** 22 from the Internet Archive, which the project owner authorised for these 23 assets only, and 1 from Wikimedia Commons. Commons remains the licence source for all 23.
- **New import path:** `media:import` and `media:checklist`. Where a file came from is recorded separately from where its licence comes from.
- **Hero refined:**
  - the crop for phones and upright tablets;
  - the scrim and the header's shade;
  - the credit tone;
  - text contrast measured at nine sizes, all passing WCAG AA.
- **Portfolio refined:**
  - paired photographs use 4:5 crops, three of them new;
  - wider files for full-width photographs;
  - the homepage never shows the same photograph twice at rest.
- **Tests:** the five previously blocked tests pass. The full suites, the browser suites in three engines, accessibility and layout all pass. Lighthouse was measured with real photography.

### Acquisition

- **Authorisation:** Wikimedia rate-limited this network during Phase 08 (HTTP 429). The first Phase 08.1 brief asked for browser downloads; the second authorised the Internet Archive for these 23 photographs, publicly downloadable files only, with no bypassing of rate limits or access controls.
- **Method, per photograph:**
  - find the Unsplash image id (`photo-<ms>-<hash>`), from the Commons description or from the photo page as archived before June 2017;
  - look up exact captures of the original image URL in the archive's index;
  - download the archived bytes unmodified (`id_` URLs) into a new, empty folder;
  - keep the file only if its SHA-1 and size equal the Commons record.

  Requests were spaced 3 s apart, and the run would stop on a persistent rate limit; none occurred. Files reached the project only through `media:import`, which checks them again.

- **Exceptions:**
  - `chairs-against-glass`: one download was cut off mid-transfer ("terminated") and succeeded on a single retry.
  - `wall-light-blue-plaster`: the plain image URL was never archived. A 2023 capture whose only parameter is an analytics tag (`?ixlib=rb-4.0.3`) returned the original bytes unprocessed, and its SHA-1 matched.
  - `chairs-in-striped-light`: the archive held only four resized copies (64 KB at most, against a 12 MB original). On 18 November one request to Commons returned HTTP 200, so the rate limit had lifted, and the file matched. That was the only Wikimedia request in this phase's acquisition.
- **Capture dates** (below) say when the archive saved those bytes. They do not affect the licence: the files are identical to the Commons files, whose CC0 evidence (Phase 08) is unchanged.
- **Where it is recorded:** in `media/manifest.json`, `source.acquired` holds the download URL, capture and date, while `source.page` stays the Commons licence page. `media/CREDITS.md` shows both, and `media/import/sources.json` keeps the per-file record (that folder is git-ignored).

### Photographs and checksums

Every row was verified twice: by the download script (SHA-1 and size) and by `media:import`, which checks the JPEG signature, full decode, SHA-1, dimensions and licence record. `media:import` then recorded the SHA-256.

|   # | Photograph                | Source            | Capture    |      Bytes | SHA-1 (Commons)                            | SHA-256 (recorded at import)                                       |
| --: | ------------------------- | ----------------- | ---------- | ---------: | ------------------------------------------ | ------------------------------------------------------------------ |
|   1 | dark-window-dining        | Internet Archive  | 2017-07-08 |  1,242,544 | `0f6aa174497d76e1b33331a6b07259cc1c3e976b` | `d706ef921583dc0dc8791c421ba2b754567672764dc488d5c43bb5393fcb277e` |
|   2 | sunlit-timber-table       | Internet Archive  | 2017-05-10 | 19,498,997 | `94d0b815bf9c66c8e21eca886aec3dc65e4abb20` | `ccd9b17399872c289a8d15f999f1577713d025254e0c14f24898d6f4ac83a8ae` |
|   3 | armchair-by-window        | Internet Archive  | 2017-07-07 |  4,850,683 | `c22263f4df6f0d70f3a2ebdac18b41f150972993` | `cdb40c23ca506df04ad3fd84a4071f3ef6ccffa131c6a2176689da306abb76c4` |
|   4 | curtain-shadow            | Internet Archive  | 2017-07-11 | 13,298,293 | `2dfd000a486e9381557c54dd4ca2e64a4046bc27` | `9ff22a1dc59b4baa3dbb5ed59c1c7fed5bd4255182e58a65fa27f9ee43a656d4` |
|   5 | wall-lamp-side-table      | Internet Archive  | 2017-05-09 |  5,034,979 | `dafd7ffbe4ce002963846e0fceccc9999ff7f48a` | `86b9ac7f3cdbb7ab3fcc8eccdf945da537dd00bec04f204c81643dc810a4acff` |
|   6 | bed-and-plant             | Internet Archive  | 2017-05-09 |  9,715,856 | `a0275750524336a13dbdb8169c810eaa20790689` | `7f1e830e8d5f85cd00c675da1c12766a0610e6e2f40c5f1034bb68c94b9a1bb1` |
|   7 | lit-corridor              | Internet Archive  | 2022-07-07 |  3,319,773 | `a2dc17d1d64760a82ff90c7e1182977a84652187` | `d2c6124585751499b915707536a4db8e64fdb14055d5ed70db53636a868fbb79` |
|   8 | chair-and-round-table     | Internet Archive  | 2017-07-20 |  2,913,910 | `74fe0180b12fdcc02b2d1de657882b7e07b7faf4` | `bc99dd6e1abec790d07b62db3044090ab60db67fc2d075a0570aea653ae0b64e` |
|   9 | vase-in-sunlight          | Internet Archive  | 2017-04-24 |  6,778,503 | `c18b5df8a005e8a47e33fcb3a22e7df946ccc9a3` | `693e05b1b334401ab83d9d66d3869233968ab025c864692e7c513b1ab42424be` |
|  10 | chairs-against-glass      | Internet Archive  | 2017-04-25 |  9,381,776 | `c796e41e7c3a9aa781ba4ec7a712e074033296d7` | `c32e008f6151b80089f1aa60e3c9c7e05a8280f2eef0a4be50ae119269d9d967` |
|  11 | concrete-apartment-corner | Internet Archive  | 2017-07-28 |  3,772,729 | `d713425f99ed1357771585f00630b5ba27b00c45` | `eea5789373d13a98163c9487d86c94de33d20ceb5e0421291648797cd88fa143` |
|  12 | lamp-on-sage-wall         | Internet Archive  | 2017-05-22 |  3,924,435 | `12ba39cef242a4dccb59d3e965a4e6fe4733501f` | `d68a9f3e936e6b181d3e6830bb0c1d916d62a5622e4ad4671cf7246d904e2de2` |
|  13 | wall-light-blue-plaster   | Internet Archive  | 2023-01-18 |    528,317 | `42e290a405b56a5e6149dd7151b8f540692e2938` | `877ce3064969f87edcd7808439b8fa6553834a5b6040118f6bf811c34f585365` |
|  14 | side-table-and-sofa       | Internet Archive  | 2021-03-08 |  7,449,932 | `3a946f17d9e5812f6a232c0c41a33f6b6c82ebba` | `0dc54d916c22aca81b3276846b504d09e3a7fae25ab6338ccde3417cc0cf8893` |
|  15 | spiral-stair              | Internet Archive  | 2017-07-09 |    982,882 | `8e2357481807d98434c752ed3590f52670701578` | `9a80a3839bda765b732b3758616b49b1cf5852f26f4bc748fa591aef67d00dfb` |
|  16 | double-doors-white-room   | Internet Archive  | 2017-07-03 |  4,106,199 | `4f2637d01003c592eb5727c179c6a1bb2eba0e7d` | `2e25eaa8c5fb64fe6354f2b55f5e7210b70d7bc5e182e6c164d4c239713e7228` |
|  17 | arched-window             | Internet Archive  | 2022-01-16 |  4,962,248 | `db52102ad02f7364ce3684ceff3e6865db3f0914` | `b4f1db6c7abd09d7db7124f06085dc644fc0fa85d8b1bcfdcae5f529e3fa0502` |
|  18 | open-window-bedroom       | Internet Archive  | 2017-07-06 |  5,560,385 | `c7e3dcd84e51b59d60bd897a3427fb57499a0aef` | `b95751194b35c5c09ebe9db0c28dcb34b9212435786e2e0d1dd72ae513335f29` |
|  19 | chairs-in-striped-light   | Wikimedia Commons | —          | 12,050,417 | `62252f9f455472c47f80deeb0f28c8a170b15660` | `ec5382a3eb36950b2a177a510fac0f0df2fc38134464487b3993527e72f0b678` |
|  20 | light-on-concrete         | Internet Archive  | 2017-07-14 |  7,272,327 | `8341dbe8e95455d26f059b1ccdf05ad7c6728899` | `102a84b9f108c4713c41f3b1e5da0843eb6af43014830f444098724274b1f8b1` |
|  21 | concrete-shadows          | Internet Archive  | 2022-07-09 |  3,914,315 | `7b0b3dacf634412c116944dafe2cb3191295188b` | `0a41ebd82a90ff3f4b2e6f0be7b4551f9f642ab8179acd943bf863e96a4af32c` |
|  22 | window-shadows-wall       | Internet Archive  | 2017-07-04 | 13,734,577 | `604defd18b48e9bae2900851c172b96e77a15e0f` | `54af311abbc71bc75a91f910bf5c1199bbd00547cd879fb2d4bb7699a323a796` |
|  23 | sunlit-room-with-tree     | Internet Archive  | 2017-07-06 | 10,964,588 | `a1f4a53bd905640980f30bad98c8916bd77c89fb` | `93be3b505d47a87febe0166aa675fd55f48eaa982f3e1810ae9eef5da1ef1d91` |

**Missing:** none. **Rejected by `media:import`:** none. No checksum was edited or written in advance. The download logs were kept in the session's scratch folder, which the machine cleared overnight; the per-file outcome survives in `sources.json`, the manifest and the table above.

### Hero

- **Phone crop:** the 3:4 crop's focus moved from 0.72 to 0.64, so the lamp and window stay in frame on phones.
- **Upright tablets:** the 3:4 crop now also applies when the screen is taller than it is wide (`Picture` `narrowWhen="narrow-or-portrait"`). Before, a 768×1024 tablet was given the landscape file cut to a third of its width and enlarged about 3× at 2×. The crop gained a 1,600px size. The two media queries are complementary, so each screen preloads exactly one file.
- **Scrim:** on phones it is a vertical shade; from 768px it is a shade from the left over a vertical one (values in DESIGN.md).
- **Header over the photograph:** its own shade and a soft text shadow, drawn inside the border box, so no line shows beneath it.
- **Text:**
  - the label is solid ivory;
  - the credit uses `Credit tone="photo"` (ivory);
  - `dim` is no longer used over the photograph, where it fell below 4.5:1.
- **Measured contrast**, with the text hidden and the 95th-percentile background behind each line, at the eight viewports plus 834×1194 (all pass AA):

  | Text               | Worst case | Required |
  | ------------------ | ---------- | -------- |
  | Label              | 6.0:1      | 4.5:1    |
  | Headline           | 10.3:1     | 3:1      |
  | "Explore projects" | 14.7:1     | 4.5:1    |
  | Credit             | 7.0:1      | 4.5:1    |
  | Navigation links   | 5.8:1      | 4.5:1    |
  | "Menu"             | 14.5:1     | 4.5:1    |

### Portfolio and pages

- **Sharpness audit:** for each photograph at each viewport, the file the browser chose was compared with its displayed size. Fixes:
  - **Paired photographs** (4:5 frames) now use the photograph's `portrait` crop where one exists (`portfolio.server.ts`, `portraitPhoto`). New crops were added for `wall-light-blue-plaster` (focus 0.68), `side-table-and-sofa` (0.40) and `window-shadows-wall` (0.74), and `curtain-shadow`'s crop gained 1,600px. These had been landscapes cut to half their width and enlarged 1.3–1.7×.
  - **Covers and full-width spreads** gained a 2,560px size. At 1440×900 @2× they had been enlarged 1.3×.
  - `open-window-bedroom` gained 2,048px.
- **Softness accepted by choice:**
  - the phone hero, about 1.3×, which keeps the LCP image small;
  - full-width photographs at 1920×1080 @2×, 1.4×, since a sharp file would be 3,520px wide.
- **A person behind glass:** in `window-shadows-wall`, a blurred figure, not identifiable, stands behind the window panes. The new crop shows only the shadowed wall, and the site shows that photograph nowhere else, so the figure no longer appears. Phase 08's rule was no people, even partly.
- **Homepage repetition:** the Expertise band's preview used to rest on "Interior architecture" (spiral-stair), directly below the "Thresholds" card with the same photograph. It now rests on the first discipline whose photograph is not already on the page ("Interior design", armchair-by-window). Hovering a row still shows its own photograph. A test checks the rule.
- **Visual review:** full-page screenshots of all ten studio pages at 1440×900 and 390×844; the image audit, layout check and contrast measurements cover all eight sizes. Credits and the concept-study labels are present on every page; nothing is presented as the studio's work.
- **Weight:** 311 derivative files, 21.9 MB in `public/images/studio` (144 AVIF, 144 WebP, 23 JPEG). A browser downloads only the one size and format it needs.

### Motion and mobile

- **Motion:** unchanged from Phase 08 (aperture, settle, rise, reveals, view transitions). It runs over the real photograph without blocking the first paint.
- **Reduced motion:** verified in all three engines. Nothing is hidden for revealing and the hero does not animate.
- **Phone menu:** verified in all three engines. It opens, reaches Projects and Contact, and closes on Escape and on a followed link.
- **Overflow:** no horizontal overflow on 14 pages at any of the eight viewports, in any engine.

### Tests and verification

| Check                                                | Result                                                                                                                                                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `media:import`                                       | 23 of 23 imported; 0 rejected; 0 missing                                                                                                                                                              |
| `media:verify`                                       | 30 assets, 389 files (311 of them the studio photographs): all present, decodable and matching the manifest                                                                                           |
| The 5 previously blocked tests                       | **All pass:** homepage hero ("opens with the licensed photograph…"); three manifest checks (served images match, licence evidence and SHA-256 for every asset, credits in step); project-page credits |
| Frontend (Vitest)                                    | **276 passed** (264 at the end of Phase 08, plus 11 import tests and 1 homepage-preview test; the hero test now also checks the upright-tablet crop and its preloads)                                 |
| Backend (Vitest)                                     | **380 passed** (no backend change)                                                                                                                                                                    |
| Typecheck, lint, format, build                       | Pass                                                                                                                                                                                                  |
| Studio interactions (Chromium, Firefox, WebKit)      | **15/15 in each** (final run)                                                                                                                                                                         |
| Shop regression (Chromium, Firefox, WebKit)          | **8/8 in each**                                                                                                                                                                                       |
| Layout: 14 pages × 8 viewports × 3 engines           | **336 page views, 0 problems** (no horizontal overflow, no broken image, no console error)                                                                                                            |
| Accessibility (axe-core 4.11, WCAG 2.0–2.2 A/AA)     | **0 violations in 46 audits:** 14 pages at 1440, 768 and 390, the open menu, and the form with errors at each width                                                                                   |
| Hero and header contrast                             | All text passes AA at nine sizes (see "Hero")                                                                                                                                                         |
| Image sharpness and loading (10 pages × 8 viewports) | No broken image, missing `alt` or placeholder; remaining softness is the deliberate cases above                                                                                                       |

**Test-script corrections.** The browser scripts were rebuilt after the session's scratch folder was cleared overnight, and they needed corrections to match pages that are correct:

- Selectors were scoped: the always-rendered menu drawer and the hidden search form sit inside the header, ahead of `main`.
- The tests now wait for the bag drawer's lines (it opens with "Loading your bag…"), and for the account page to render after its URL changes (Firefox, WebKit). The account URL may carry `?welcome=1`.
- The "Back restores the scroll" check now measures after the card is scrolled into view, as a person would see it.
- The deliberate 404 (unknown study) and 400 (refused enquiry) responses are accepted by name; any other error response fails.
- The 404 check waits for the page to settle. WebKit had reported the router's cancelled manifest request as an error when the next test navigated away mid-request. With the wait, it disappears.

**Intermittent WebKit stall.** In 2 of about 8 WebKit runs, one form step (ticking the consent box, once with and once without JavaScript) waited out its 30 s timeout late in a long session. It did not happen in 40 isolated repetitions or in the final run. It is recorded as a harness stall, not a site defect.

**Disposable database.** The backend suite removes disposable test databases more than an hour old, by design, so running it removed the browser database made in Phase 08. A new one (`carpet_commerce_test_<timestamp>_<random>_browser`) was created, migrated to 0010 and seeded with the guarded scripts. `DATABASE_URL` and `MIGRATION_DATABASE_URL` both pointed at it, so the development database could not be reached. It was dropped at the end.

### Performance (with photography)

Lighthouse 13.0.1, production build on this machine, with the real photographs:

| Preset                      | Page                                       | Performance |       LCP |       FCP |  TBT |   CLS |    Transfer |
| --------------------------- | ------------------------------------------ | ----------: | --------: | --------: | ---: | ----: | ----------: |
| Mobile, simulated           | `/` (4 runs)                               |          92 |     3.2 s |     2.1 s | 0 ms |     0 |     400 KiB |
| Mobile, simulated           | `/projects`                                |          93 |     3.0 s |     2.1 s | 0 ms |     0 |     402 KiB |
| Mobile, simulated           | `/projects/the-morning-apartment`          |          93 |     2.9 s |     2.1 s | 0 ms |     0 |     391 KiB |
| Mobile, simulated           | `/expertise`                               |          94 |     2.9 s |     2.0 s | 0 ms |     0 |     301 KiB |
| Mobile, simulated           | `/contact`                                 |          95 |     2.6 s |     2.1 s | 0 ms |     0 |     241 KiB |
| Mobile, devtools throttling | `/` (2 runs)                               |          97 | 2.3–2.4 s | 1.7–1.8 s | 0 ms | 0.001 |     400 KiB |
| Mobile, devtools throttling | `/projects/the-morning-apartment` (2 runs) |          98 | 2.0–2.1 s |     1.7 s | 0 ms | 0.001 |     376 KiB |
| Desktop                     | all five pages                             |         100 |     0.6 s |     0.5 s | 0 ms |     0 | 254–419 KiB |

- **Other categories:** accessibility, best practices and SEO scored 100 on every page and preset.
- **The LCP element:** the hero photograph, the 45 KiB 3:4 AVIF on phones. It is discoverable in the HTML, high priority, not lazy, and preloaded with mutually exclusive media queries.
- **Why simulated mobile LCP is above 2.5 s**, measured by removal on the homepage:
  - without JavaScript, LCP falls to 2.5 s and FCP to 1.1 s. The framework JavaScript (React and React Router, about 140 KiB) competes for bandwidth with the photograph under the simulation, as measured in Phase 04.6 and Phase 08.
  - without the four study photographs Chrome's lazy-loading window fetches early on a phone (about 109 KiB), LCP is 3.0 s.
  - Reducing the JavaScript would mean changing the framework architecture, which this phase excludes.
- **Not measured:** INP in the field, real devices, and anything in production. TBT is 0 ms throughout.

### Files

- **Added:**
  - `Frontend/tests/media-import.test.ts` (11 tests);
  - `Frontend/media/import/README.md` (the generated checklist; the downloads in that folder are git-ignored).
- **Changed (frontend):**
  - `scripts/media.ts` (import, checklist, `sources.json`, `source.acquired`, credits);
  - `package.json` (`media:import`, `media:checklist`);
  - `media/manifest.json` (SHA-256 and acquisition records for 23 photographs, crop focus, new crops and sizes);
  - `media/CREDITS.md` (generated);
  - `media/README.md`;
  - `public/images/studio/*` (the built photographs);
  - `app/styles/app.css` (header shade, preview resting state);
  - `app/routes/home.tsx`;
  - `app/components/studio/{Picture,Editorial}.tsx`;
  - `app/lib/portfolio/portfolio.server.ts`;
  - `tests/home.test.tsx`;
  - `DESIGN.md`.
- **Changed (root):** `.gitignore`, `.prettierignore`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, this entry.
- **Not changed:**
  - `Backend/` (no code, no migrations) and `Backend/.env`;
  - the development database, still at migration 0004 with its own data;
  - customer accounts, carts and catalogue;
  - CI/CD and deployment.

Nothing was committed, pushed or deployed.

### Remaining limitations

- **Simulated mobile LCP** (Lighthouse's default throttling) is 2.6–3.2 s against the 2.5 s target, for the reasons in "Performance". With applied throttling it is 2.0–2.4 s. It needs measuring again in production, with field data.
- **No authentic studio material** (unchanged from Phase 08):
  - no completed projects, studio photography, team, credentials, address or confirmed services;
  - the portfolio shows labelled concept studies;
  - Expertise and Studio are marked drafts;
  - the name is a placeholder.
- **Reference photography:** all 23 photographs show other spaces, are credited on every page, and are never presented as the studio's work. Commons marks these Unsplash imports "review needed"; the project's own pre-June-2017 evidence is recorded per file (Phase 08).
- **Accepted image softness:** the phone hero, and full-width photographs on 2× screens wider than 1440px (see "Portfolio and pages").
- **Repository weight:** the studio derivatives add 21.9 MB to `public/images`. A CDN or image service would remove them from the repository; that is a deployment decision.
- **Unchanged from Phase 08:**
  - no email delivery for enquiries;
  - the development database still needs `npm run db:migrate` (0005–0010), not run without approval;
  - view transitions use React Router's deprecated API;
  - not tested: screen readers, physical devices, Safari itself (WebKit via Playwright only), Windows high-contrast mode.
- **Tooling:** the acquisition and browser-test scripts were one-off tools in the session's scratch folder, which is not kept. They are not part of the repository. The repository's own checks are `media:import`, `media:verify` and the test suites.

## Phase 09 — Business foundation, client journey and content system

**Date:** 18 November 2026
**Status:** COMPLETE WITH LIMITATIONS. Everything in scope is implemented and verified. What remains is outside the code's control:

- **Owner content:** the studio's name, contact details, legal facts, approval of the draft copy and legal pages, and any completed project with its photographs. 17 facts to supply and 9 drafts to approve; see "Remaining blockers".
- **Live email delivery:** blocked until a provider is chosen. Notifications wait in the outbox.
- **Development database:** not migrated, by instruction. The activation was rehearsed on a copy.
- **Simulated mobile LCP:** stays above 2.5 s (2.6–3.2 s) for framework JavaScript. With applied throttling it is 2.0–2.4 s.

### Summary

Phase 09 turns the studio website into a business-ready foundation without a redesign. Spatial Cinema, its photography and its motion are unchanged.

- **Business profile:** one validated file holds every fact the site states about the studio, each `confirmed`, `draft` or `missing`. Nothing missing is shown or invented, and `npm run business:checklist` lists what the owner must supply.
- **Homepage:** five focused sections (hero, selected work, philosophy, expertise, enquiry); the separate "material story" section was removed.
- **Enquiries:**
  - location is required; budget, preferred contact and phone are optional;
  - a repeated form is stored once, and every enquiry gets a reference;
  - a notification outbox is filled in the same transaction;
  - an operator command lists, shows, marks, exports and notifies;
  - no public route reads enquiries, and the API role remains insert-only.
- **Portfolio:** completed commissions can be added as content (publication record, services, related projects, the studio's own `project` photography), with rules that keep them apart from concept studies.
- **Legal pages:** `/privacy`, `/terms` and `/cookies`, written against the code, marked Draft and `noindex` until approved.
- **Database:** the eight pending migrations (0005–0012) were rehearsed on a copy of the development database. The database itself was not migrated.

### Baseline (before)

- **Repository:** no commits; every file untracked. `Backend/.env` read, never edited.
- **Gates:** typecheck, lint, format and build passed; 276 frontend and 380 backend tests passed.
- **Development database:** at `0004` (5 migration rows, 10 tables, 81 rows). Migrations 0005–0010 were pending.
- **Enquiries:** stored; the API role insert-only; no email; read with raw SQL.
- **Business facts:** the placeholder name in `site.ts`, and draft copy in `content.server.ts`. No legal pages.

### Business content foundation

- **The profile:** `Frontend/app/lib/business/profile.ts`. Its fields:
  - **identity:** name, short name, wordmark, discipline, description, tagline, logo;
  - **legal:** entity, registration, privacy contact, enquiry retention, jurisdiction, document approval, email provider, hosting;
  - **contact:** email, phone, address, service areas, social profiles, reply-time promise;
  - **people:** founders and team;
  - **editorial:** the approval state of the services, philosophy, process and introduction.
- **Each fact** is `confirmed` (with its source), `draft` (with a note) or `missing` (with what is needed).
- **Validation:** `profile.server.ts` (Zod), in the root loader: a confirmed fact must have a source and a well-formed value.
- **Use:** `site.ts` derives the name, wordmark, discipline, description and tagline from the profile; no component hard-codes them. The footer shows contact details, and the Studio page shows people, only when confirmed.
- **Status today:** 1 fact confirmed (the discipline, from the owner's brief), 9 drafts, and 17 missing.

  To supply: logo, legal entity, registration, privacy contact, enquiry retention, jurisdiction, legal approval, email provider, hosting, email, phone, address, service areas, social profiles, reply-time promise, founders and team.

### Homepage and positioning

1. **Hero:** the discipline label, the tagline (from the profile, in two balanced lines) and one action, "Explore projects", with the credit. Enquiring is reached from the header and the enquiry band.
2. **Selected studies:** moved up, directly after the hero.
3. **The studio:** one philosophy statement.
4. **Expertise.**
5. **Enquiry band.**

The material-story section was removed, which reduced duplication (its photograph is a study cover). A test checks the order.

### Portfolio architecture

- **New project fields:** `services`, `related` and `publication` (who approved publishing, when, and the photography rights).
- **Validation** (schema, and `validatePortfolioReferences` against the manifest):
  - a published commission needs its publication record;
  - a concept study may carry no year, location or publication record;
  - a concept study shows only `editorial` reference photography;
  - a commission shows only `project` photography;
  - services must exist, and related projects must be published.
- **Media:** a new `project` category, credited "Photograph by …", accepted by `media:verify` with an https rights record instead of a Commons page. The workflow is in `Frontend/media/README.md`.
- **Proof:** a test publishes a fictional commission as fixture data through the existing project page. Its verified facts, services, related project and own-photographer credit appear, with no concept-study notice and no component changed.
- **Concept studies:** the five keep their labels, and now list the disciplines they explore.

### Expertise and Studio

- **Content:** both keep their draft copy (`lib/studio/content.server.ts`), with the Draft note while `editorial.*` is not confirmed. Each service still has a name, summary, description, inclusions, a photograph and "Discuss a project".
- **Studio people:** the page gained a People section that renders only confirmed founders and team. Today it renders nothing.

### Client enquiry journey

- **Fields:**
  - **required:** name, email, kind of space, location, message, consent;
  - **optional:** timing, an approximate budget in the sender's own words and currency, and the preferred reply (email or phone);
  - **phone:** required only when a call is preferred, checked by the API and the database.
- **Duplicates:**
  - the page's loader issues a random submission ID (UUIDv4) in a hidden field, and the page is `no-store`;
  - the API answers 201 when it stores the enquiry, and 200 with the same reference when that form was already stored;
  - a repeat does not count against the rate limit;
  - a retry after a failure re-sends the same ID.
- **Reference:** `E-` and ten hex digits, generated by the database and shown in the confirmation.
- **Confirmation:** "Your enquiry has been received.", with how the studio will reply. It shows no reply time (none is promised in the profile) and claims no email.
- **Data-use statement:** links to `/privacy#enquiries`.
- **Unchanged:** the hidden spam field, the three-link limit, the hashed rate limits (3 an hour per address, 10 per client behind a trusted proxy), the 16 KB limit, the origin and JSON checks, the 503 when the database is down, and no enquiry content in logs.

### Enquiry management and notifications

- **Outbox:** the `enquiry_notifications` table, filled by an `AFTER INSERT` trigger on `enquiries`.
  - The trigger function is `SECURITY DEFINER` with a fixed `search_path`, and the runtime role cannot execute it directly.
  - The runtime role has no privilege on the outbox.
  - Rows hold no enquiry content.
- **Delivery:** `npm run enquiries:notify`, once or with `--watch`.
  - Each notification is claimed with `FOR UPDATE SKIP LOCKED` and settled in its own transaction, so two dispatchers never send it twice.
  - Delivery is at least once, with the notification ID as the idempotency key.
  - Backoff runs from 1 minute to 1 day over 8 attempts, then `failed` until `retry-failed`.
  - Only the error class is recorded.
  - Missing recipient or provider: nothing is attempted, and the command says so.
- **Operator command:** `npm run enquiries -- list|show|mark|export|notify|retry-failed`, with the migration role.
  - It refuses production without `--production`.
  - Exports are mode 0600, never overwrite and never land inside the repository, with spreadsheet formulas neutralised.
  - There is no browser admin and no public read route; customer accounts grant no access.
- **Local flow, verified:** 9 browser-submitted enquiries waited without an address, were all delivered to the local outbox once an address was set, and a re-run sent nothing.
- **Email boundary:** `Mailer` gained `replyTo` and `idempotencyKey`. No provider is implemented: none has been chosen, and no credentials or sender exist. Live notifications are **blocked**. Account emails use the same boundary.

### Privacy and legal

- **Documents:** `/privacy`, `/terms` and `/cookies` (`lib/legal/documents.ts`, `routes/legal.tsx`).
- **What they describe, as built:**
  - the enquiry fields;
  - the insert-only storage and the restricted reading tool;
  - the hashed rate-limit counters;
  - account data (Argon2id password hashes, hashed session tokens, security events without addresses, link lifetimes);
  - the bag;
  - three first-party HttpOnly cookies (`cc_session`, `cc_cart`, `cc_bag`), with no analytics or third-party cookies;
  - server records (path, status and timing; no form contents or addresses; reset tokens are in the URL fragment, which never reaches a server);
  - retention as the clean-up job enforces it.
- **Placeholders:** the legal entity, privacy contact, enquiry retention, email service, hosting and governing law are bracketed and "to be confirmed by the studio".
- **Draft state:** each page carries a Draft notice and `noindex` until `legal.documentsApproved` is confirmed.
- **Tests:** they check the cookie names and enquiry columns against the backend source.
- **Footer:** an Information group links Privacy, Terms of use, Cookies and Image credits.

### Database migration readiness

|                                                | Result                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pending on the development database            | 8: `0005`–`0010` (accounts, bag, enquiries) and `0011`–`0012` (Phase 09)                                                                                                                                                                                                                                                                                                                    |
| New in Phase 09                                | `0011_studio_enquiry_lifecycle` (generated, additive: four columns with defaults, the generated reference, the outbox table) and `0012_enquiry_outbox_rules` (hand-written: the trigger, the function and the column grants)                                                                                                                                                                |
| Verified on disposable databases               | Test template and integration suites (every migration from empty); a fresh migrated database for the browsers; **a `pg_dump` copy of the development database**: 8 applied in under a second, the second run applied 0, every existing table kept its row count (10 tables, 81 rows), the new tables were empty, and the schema matched a fresh build except one equivalent CHECK rendering |
| Applied to the persistent development database | **No.** Still `0004`, with 5 migration rows and unchanged row counts, checked after the rehearsal                                                                                                                                                                                                                                                                                           |
| Activation                                     | Owner's decision; exact commands, expected results and recovery are in README.md, "Activating the development database"                                                                                                                                                                                                                                                                     |
| Production                                     | No production database exists here; blocked on hosting and the email provider                                                                                                                                                                                                                                                                                                               |

**During the redesign of 0011:** a unique `reference`, combined with a conflict target, would have needed `SELECT` for the API role. The runtime-role test caught this (a 500). The reference became non-unique (indexed), and the insert uses a target-less `ON CONFLICT DO NOTHING`, which needs only `INSERT`. The unapplied migration was regenerated.

### UI/UX changes

Screenshots of the changed pages (homepage, contact, privacy, cookies, studio, expertise, a project page) were taken at 1440×900 and 390×844, and kept outside the repository. Changes:

- the homepage sequence and the tagline from the profile;
- the contact form's compact paired fields, reply-method radios, reference and privacy link;
- the legal reading page;
- the footer's Information links;
- the project facts ("Disciplines", "Services", "Related").

One defect was found and fixed: the cookie table widened the page on phones by 140px (a grid item's automatic minimum width).

### Accessibility

- **axe-core 4.11 (WCAG 2.0–2.2 A/AA):** **0 violations in 55 audits**: 17 pages (including the three legal pages) at 1440, 768 and 390; the open phone menu; and the contact form showing errors at each width.
- **Contact form:**
  - every field is labelled, and "(optional)" is marked;
  - the reply method is a `fieldset` with a `legend`;
  - hints and errors are linked by `aria-describedby`;
  - the error summary has `role="alert"`, takes focus, and links to each field (the radio group and the submission ID included);
  - the confirmation heading takes focus;
  - controls are at least 44px.
- **Keyboard and reduced motion:** the keyboard order, focus on navigation, the phone menu (Escape, an outside tap, a followed link) and reduced motion pass in Chromium, Firefox and WebKit (studio flows).
- **Contrast:** the hero is unchanged from Phase 08.1 (all text AA at nine sizes). The new text uses existing token pairs (`mist` and `graphite` on ivory, 5.7:1 and above).
- **Not tested:** screen readers, physical devices, Safari itself, Windows high-contrast mode.

### Performance

Lighthouse 13.0.1, production build, this machine:

| Preset                      | Page                                 | Phase 08.1           | Phase 09                        |
| --------------------------- | ------------------------------------ | -------------------- | ------------------------------- |
| Mobile, simulated           | `/` (4 runs)                         | 92, LCP 3.2 s        | 91–92, LCP 3.0–3.2 s, FCP 2.3 s |
| Mobile, simulated           | `/projects`, a project, `/expertise` | 93–94, LCP 2.9–3.0 s | 92–94, LCP 2.8–3.0 s            |
| Mobile, simulated           | `/contact`                           | 95, LCP 2.6 s        | 95, LCP 2.6 s                   |
| Mobile, simulated           | `/privacy` (new)                     | —                    | 95, LCP 2.6 s                   |
| Mobile, devtools throttling | `/` (2 runs)                         | 97, LCP 2.3–2.4 s    | 97, LCP 2.3–2.4 s               |
| Mobile, devtools throttling | a project (2 runs)                   | 98, LCP 2.0–2.1 s    | 98, LCP 2.0–2.1 s               |
| Desktop                     | all pages                            | 100, LCP 0.6 s       | 100, LCP 0.6 s                  |

- **Throughout:** TBT 0 ms; CLS 0 (0.001 with devtools throttling).
- **Other categories:** accessibility and best practices 100 everywhere. SEO is 100 except `/privacy` (63), which is the intended `noindex` while the draft awaits approval (`is-crawlable`).
- **Homepage weight:** 401 KiB in 27 requests: 154 KiB of images, 138 KiB of JavaScript in 16 modules, 82 KiB of fonts, 15 KiB of CSS, 12 KiB of HTML, and no third-party requests. Simulated JavaScript execution takes 0.1 s.

**Investigation of simulated mobile LCP** (section 16 of the brief):

- **Observed:** the page first paints at 63 ms, after every module script has downloaded (by 25 ms) and the page has hydrated. The simulation therefore counts all 138 KiB of JavaScript, fetched alongside the hero, against first paint and LCP.
- **Removal experiments:**

  | Removed                | Simulated LCP     | FCP   |
  | ---------------------- | ----------------- | ----- |
  | JavaScript             | 2.6 s             | 1.2 s |
  | Web fonts              | 3.0 s             | —     |
  | Below-fold photographs | 3.2 s (no change) | —     |

- **Tried and rejected:** without the font preloads, FCP worsened to 2.6 s and LCP was unchanged; the change was reverted.
- **Considered and not done:** lazy-loading the shop's bag drawer would save about 5 KiB across three small modules, at the cost of changing Phase 07 behaviour.
- **Conclusion:** even with no JavaScript at all the simulation gives 2.6 s, so 2.5 s is not reachable by tuning. It would need a different hydration strategy or less framework JavaScript, both outside this phase. The limitation is kept; with applied throttling the target is met. INP is not measurable in the lab (TBT 0 ms).

### Regression testing

| Check                                                    | Result                                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, format, build                           | Pass                                                                                                                                                                                  |
| Frontend (Vitest)                                        | **296 passed** (276 before; new: `business.test.tsx` 9, `portfolio-commissions.test.tsx` 8; extended homepage and contact tests)                                                      |
| Backend (Vitest)                                         | **404 passed** (380 before; new: `enquiry.operations.test.ts` 12; extended unit, API, migration and runtime-role tests)                                                               |
| Studio interactions (Chromium, Firefox, WebKit)          | **16/16 in each**, now including: the reference shown equals the stored one; the notification is queued; two parallel posts of one form store one enquiry; a call back needs a number |
| Shop and accounts regression (Chromium, Firefox, WebKit) | **8/8 in each**: shop, search, product, Add to bag, drawer, `/cart`, register, sign out, sign in                                                                                      |
| Layout: 17 pages × 8 viewports × 3 engines               | **408 page views, 0 problems** (no overflow, no broken image, no console error)                                                                                                       |
| Accessibility                                            | 0 violations in 55 audits                                                                                                                                                             |
| Operator workflow (disposable database)                  | notify blocked without a recipient (9 waiting); delivered 9 to the local outbox; the re-run sent 0; `list`, `show` and `mark` worked                                                  |
| Migration rehearsal                                      | See "Database migration readiness"                                                                                                                                                    |

**Backend under load.** One full run, made while the machine was busy, failed 4 timing-sensitive tests and timed out the two 10,000-product performance suites (22 tests skipped): a connection reset, a 503, and two time-window assertions. The same pattern was recorded in Phase 08. Re-run on a quiet machine, the suite passed 404/404.

Security checks covered by the suites:

- the runtime role has INSERT on exactly eleven enquiry columns, nothing on the outbox, and cannot execute the trigger function;
- a repeated submission works with INSERT only;
- no route reads enquiries; the database refuses a written reference;
- phone rules are enforced in both the API and the database;
- the CLI refuses production without the flag, and exports inside the repository or over an existing file;
- concurrent dispatchers never double-send;
- failures keep no content;
- the cookie names and enquiry columns match the privacy and cookie pages.

### Files

- **Backend, added:**
  - `migrations/0011_studio_enquiry_lifecycle.sql`, `0012_enquiry_outbox_rules.sql` and their snapshots;
  - `src/modules/enquiry/enquiry.notifications.ts`, `enquiry.operator.ts`;
  - `scripts/enquiries.ts`;
  - `tests/integration/enquiry.operations.test.ts`.
- **Backend, changed:**
  - `src/db/schema/enquiry.ts`, `src/db/repositories/enquiry.repository.ts`;
  - `src/modules/enquiry/{enquiry.schemas,enquiry.service,enquiry.router}.ts`;
  - `src/lib/mailer.ts`, `src/config/env.ts`;
  - `package.json` (`enquiries`, `enquiries:notify`), `.env.example` (a commented `STUDIO_NOTIFICATION_EMAIL`);
  - `tests/enquiry.unit.test.ts`, `tests/integration/{enquiry.api,migrations,runtime-role}.test.ts`.
- **Frontend, added:**
  - `app/lib/business/{profile.ts,profile.server.ts}`;
  - `app/lib/legal/documents.ts`, `app/routes/legal.tsx`;
  - `app/lib/studio/tagline.ts`;
  - `scripts/business-checklist.ts`;
  - `tests/business.test.tsx`, `tests/portfolio-commissions.test.tsx`.
- **Frontend, changed:**
  - `app/lib/site.ts`, `app/root.tsx`, `app/routes.ts`;
  - `app/routes/{home,contact,project,studio}.tsx`;
  - `app/lib/enquiry/api.server.ts`;
  - `app/lib/portfolio/{schema,portfolio,content}.server.ts`;
  - `app/lib/studio/{types.ts,photos.server.ts,content.server.ts}`, `app/lib/media/manifest.server.ts`;
  - `app/components/layout/SiteFooter.tsx`, `app/components/studio/Editorial.tsx`;
  - `scripts/media.ts`, `media/README.md`;
  - `package.json` (`business:checklist`), `tsconfig.json` (`allowImportingTsExtensions`, with `noEmit`);
  - `tests/{home.test.tsx,studio.test.tsx}`;
  - `DESIGN.md`.
- **Root:** `README.md`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, this entry.
- **Not changed:**
  - `Backend/.env`, CI/CD (none exists), deployment;
  - the development database;
  - accounts, bag and catalogue logic;
  - media licences, provenance and checksums.

Nothing was committed, pushed or deployed.

### Remaining blockers

**Business content (the studio must supply or approve; `npm run business:checklist`):**

- **Identity:** the studio's real name, short name, wordmark and logo; approval of the description and tagline.
- **Legal:** the registered entity, any registration to publish, a privacy contact, the enquiry retention period, the governing law, and approval of `/privacy`, `/terms` and `/cookies` by the studio and its adviser.
- **Contact:** a public email, phone and address (if any); service areas; real social profiles; whether to promise a reply time.
- **People:** founders and team, with permission to publish.
- **Editorial approval:** of the services, philosophy, process and introduction.
- **Portfolio:** at least one completed commission, with the studio's own photographs, the photographer's written permission and the client's approval. Without one, the portfolio stays concept studies. This is a launch requirement.

**Technical and production:**

- **Email provider:** not chosen. Account emails and enquiry notifications cannot be delivered in production, and `STUDIO_NOTIFICATION_EMAIL` is unset. Notifications queue safely meanwhile. Customer acknowledgements await the studio's approval.
- **Development database:** at `0004`. The owner's activation (README) will enable accounts, the bag and enquiries locally.
- **Hosting and production database:** not chosen. Scheduling for `enquiries:notify` and `auth:cleanup` is needed there.
- **Simulated mobile LCP:** above target (see "Performance").
- **Operator access:** terminal only. A browser administration screen needs an operator authorisation model in a later phase.
- **Unchanged from earlier phases:** view transitions on React Router's deprecated API; 21.9 MB of committed image derivatives; no screen-reader or device testing.

## Phase 10 — Studio website launch readiness

**Date:** 2 December 2026
**Status:** COMPLETE WITH LIMITATIONS. The technical work that needs no outside decision is implemented and verified. **The website is not ready to launch:** it waits for the studio's facts and approvals, a domain, a host, an email provider and the migration approval.

### Summary

- **Security headers:** set by the storefront itself, with a content security policy whose nonce is new for every response.
- **`SITE_URL`:** required in production; a forged `Host` header no longer decides canonical or social addresses.
- **SEO:** `/sitemap.xml` and `/robots.txt`, generated from the site's real content.
- **Email:** Resend recommended; its transport is built, tested against a substitute server, and switched off.
- **Jobs:** the clean-up runs one at a time; `notify` and the new `status` report problems by exit code.
- **Migration and restore:** rehearsed on throwaway servers. The development database was not touched.
- **Launch document:** [LAUNCH.md](LAUNCH.md) holds the environment, hosting, email, migration, jobs, backup, monitoring, security, SEO and launch checklists.

No visible design, copy or motion changed, except one corrected sentence in the draft privacy notice.

### Security headers

- **Where:** `app/entry.server.tsx` (React Router's default entry, plus the headers) and `app/lib/security/`.
- **Policy:** scripts only with the response's nonce, plus the hash of the one pre-paint script; nothing from third parties; no framing. Built servers only; Vite's development server is unaffected.
- **Others:** `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, `Cross-Origin-Opener-Policy`; HSTS (one year, without subdomains) and `upgrade-insecure-requests` only in production with https.
- **A route's stricter header is kept:** account pages keep `Referrer-Policy: same-origin`. Found before release: the new default would have weakened it.
- **Defect found by the policy:** Vite inlined one small font subset as a `data:` URL, which the policy blocked on every page. Fonts now stay files; the stylesheet shrank by 3 KB.
- **Start-up checks:** in production the storefront exits, naming the variable, when `SITE_URL` is missing, malformed, or plain http on a public host.

### SEO

- **Sitemap:** 11 addresses today, each 200, canonical to itself and not `noindex`. Legal pages join when approved; the shop joins when a real product is published. With the API down it answers with the studio's pages and is not cached.
- **Robots:** excludes only `/search-suggestions`, and names the sitemap. Drafts rely on `noindex`.
- **`/healthz`:** answers without the API or the database.

### Email

- **Compared:** Resend, Postmark and ZeptoMail, from their public pages. Resend: free at this volume, and its idempotency keys match the outbox's at-least-once delivery. Its account data is stored in the US.
- **Built:** `MAIL_TRANSPORT=resend` with `RESEND_API_KEY` and `MAIL_FROM`, required together and validated without echoing values; the key is removed from logs. A refused key or a reached limit leaves the notification untouched, with no attempt counted.
- **Not done, on purpose:** no account, no credentials, no email sent, no acknowledgement to the sender. The `reply_to` field is unproven until the first approved test.

### Scheduled jobs

- **Lock:** `src/db/job-lock.ts`, a PostgreSQL session advisory lock on its own connection. No Redis, no queue.
- **`status`:** counts only, exit 1 when a notification failed or waited longer than `--max-age` minutes.
- **`notify`:** exit 1 on a final failure, or when production cannot send.
- Nothing is scheduled anywhere.

### Database readiness

| Check                                                                               | Result                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0005`–`0012`, read line by line                                                    | Additive only                                                                                                                                                                                   |
| Empty PostgreSQL 18, owner without superuser but with `CREATEROLE`, production mode | Refused without `MIGRATE_CONFIRM_DATABASE`; 13 applied; the second run 0; the API's role provisioned; the API refused the owner's role, then started with its own and stored two test enquiries |
| Jobs on that database                                                               | `notify` and `status` gave the documented exit codes; the clean-up ran; the runtime role could not list enquiries                                                                               |
| Backup and restore to a second, new server                                          | All counts equal (enquiries, outbox, migrations, triggers, grants). **Found:** it fails unless the group role is created first; the procedure says so                                           |
| Persistent development database                                                     | **Not migrated.** Still `0004`, with identical row counts before and after the phase                                                                                                            |

Both throwaway servers were removed.

### Hosting, backup and monitoring

- **Recommended:** Render, Singapore: about $22–35 (₹2,070–3,280) a month before tax and extra traffic. DigitalOcean Bangalore is the alternative if data must stay in India and PostgreSQL 18 is confirmed there. No account, configuration file, domain or DNS record was created.
- **`TRUST_PROXY` must stay 0:** the storefront does not forward visitors' addresses, so trusting a proxy would count every visitor as one client.
- **Backups and monitoring:** strategy and commands in LAUNCH.md. **Nothing is active.**

### Performance (Lighthouse 13, final production build, this machine)

| Transport                                        | Page                                                         | Result                                       |
| ------------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------- |
| HTTP/1.1 (`react-router-serve`), simulated       | `/` (2 runs)                                                 | 91, FCP 2.1 s, LCP 3.2 s                     |
| HTTP/2 and TLS (local proxy), simulated          | `/` (3 runs)                                                 | 98, FCP 1.7 s, LCP 2.3 s                     |
| HTTP/2 and TLS, simulated                        | `/projects`, a project, `/expertise`, `/contact`, `/privacy` | 98, 98, 99, 98, 99; LCP 2.0–2.3 s            |
| HTTP/2 and TLS, applied throttling (earlier run) | `/`                                                          | 96, LCP 2.6 s: the proxy does not prioritise |
| HTTP/2 and TLS, desktop                          | `/`                                                          | 100, LCP 0.4 s                               |

CLS 0 and TBT 0 ms; accessibility and best practices 100. Phase 09's conclusion, that 2.5 s needed an architectural change, held only for the local server's HTTP/1.1. No animation or font preload was removed. Remaining risks: the host must serve HTTP/2; `/images/*` is sent with `max-age=0` and needs an edge rule; real devices, a live host and INP are unmeasured.

### Local development

README now gives the start-up order, what each page needs, and the three usual failures. The `/shop` 503 reported before this phase was the API and database not running; that behaviour is deliberate and unchanged.

### Testing

| Check                                         | Result                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Typecheck, lint, format, build                | Pass                                                                                              |
| Frontend (Vitest)                             | **314 passed** (296 before)                                                                       |
| Backend (Vitest)                              | **428 passed** (404 before)                                                                       |
| Content security policy, 16 pages × 3 engines | **0 problems**; injected script blocked; framing refused; the control without headers fails       |
| Studio interactions, 3 engines                | **16/16** in each                                                                                 |
| Shop and accounts regression, 3 engines       | **8/8** in each                                                                                   |
| Accessibility (axe)                           | **0 violations in 55 audits**                                                                     |
| Layout, 17 pages × 8 viewports × 3 engines    | **408 page views, 0 problems**                                                                    |
| Dependencies                                  | Running site: **0** advisories. Development tools: 12 moderate, 1 critical (Windows only), listed |

The three-engine interaction, axe and layout runs used the build before four lint-only edits (an unused parameter, `startsWith` for a pattern, and two test files). On the final build, the policy check was repeated in all three engines, and the interaction and shop checks in Chromium. One Firefox run of the policy check stalled in the test script, inside the refused frame; the script's wait was bounded and it passed.

**Not run:** a real host, HTTPS domain or CDN; the real email service; real devices and Safari; screen readers; the migration on the development database; a provider's own backup and restore; alerts.

### Files

- **Frontend, added:** `app/entry.server.tsx`, `app/lib/security/{headers.server,pre-paint}.ts`, `app/lib/sitemap.server.ts`, `app/routes/{sitemap,robots,healthz}.ts`, `tests/{security-headers,sitemap}.test.ts`.
- **Frontend, changed:** `app/lib/config.server.ts`, `app/lib/legal/documents.ts`, `app/root.tsx`, `app/routes.ts`, `vite.config.ts`, `tests/seo.test.ts`.
- **Backend, added:** `src/db/job-lock.ts`, `tests/mailer.test.ts`, `tests/integration/job-lock.test.ts`.
- **Backend, changed:** `src/lib/{mailer,logger}.ts`, `src/config/env.ts`, `src/server.ts`, `src/modules/enquiry/enquiry.{notifications,operator}.ts`, `scripts/{enquiries,auth-cleanup}.ts`, `.env.example` (commented placeholders), `tests/env.test.ts`, `tests/integration/enquiry.operations.test.ts`.
- **Root:** `LAUNCH.md` (new), `README.md`, `ARCHITECTURE.md`, `PROJECT_CONTEXT.md`, this entry.
- **Not changed:** `Backend/.env`, migrations, dependencies, the development database, the design.

Nothing was committed, pushed, migrated, purchased, sent or deployed.

### Remaining blockers

- **Business and legal:** 17 facts to supply and 9 drafts to approve; LAUNCH.md, section 11, lists which are required. A completed project, or the decision to launch with concept studies only. Whether the shop and accounts stay visible.
- **Decisions and credentials:** domain, hosting, email provider, alert recipients, migration approval.
- **Technical, after hosting exists:** production migration; email activation and one test; scheduling; backups with a rehearsed restore; monitoring; per-visitor rate limits, `nosniff` and image caching at the edge; live performance, device and screen-reader checks.

## Phase 11A — Client showcase: consultation requests, Contact redesign and demonstration shop

**Date:** 3 December 2026
**Status:** COMPLETE WITH LIMITATIONS. Everything asked for is built and verified against an isolated demonstration database. The development database was **not** migrated, so consultations, accounts and the bag still do not work there.

### Summary

- **Contact:** redesigned as one page that takes consultation, studio and property-visit requests through the existing enquiry system.
- **Journeys:** three understated paths end in a real reference.
- **Shop:** 48 demonstration pieces with original computer-generated pictures, in a database of their own.
- **Refinements:** shop, collections, product and bag.
- **For the meeting:** [DEMO.md](DEMO.md).

A second brief, received during the phase, replaced the separate step-by-step consultation page first planned with the single `/contact` page.

### Found and resolved

| Issue                                                             | Resolution                                                                                         |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| API "PostgreSQL is not reachable"; `/shop` 503                    | Docker Desktop was not running, so nor was the database. Started; nothing was hidden or hard-coded |
| A due notification could be missed by a fraction of a second      | Timestamps compared at the stored precision                                                        |
| `demo:enquiries` found no database                                | An empty `MIGRATION_DATABASE_URL` is now replaced by `DATABASE_URL`; tested                        |
| Two collections shared a cover                                    | Each collection has its own lead piece; tested                                                     |
| `/cart` skipped a heading level (axe)                             | Lines are `h2` on the page and `h3` in the drawer                                                  |
| Expertise offered only a property visit                           | "Request a consultation" beside it                                                                 |
| Building the pictures took about nine seconds each, one at a time | Eight are built at once: 94 in a minute                                                            |

### Consultation and Contact

- **Form:** full name, email, phone (optional), five interests, project location, the project (optional); budget, property size and preferred date behind one line; consent; one button.
- **Stored** in `enquiries`, notified through the existing outbox. No email was sent.
- **Kept:** origin check, bounded input, honeypot, throttle, duplicate protection, reference, focus management, working without JavaScript.
- **Confirmation:** the real reference; "No appointment has been made yet"; no claim of an email; no availability is shown anywhere.
- **Not on the form,** because the brief lists its exact fields: online consultation and a preferred time (the API accepts both), preferred contact method, and timing.
- **Migrations:** `0013_consultation_requests`, `0014_consultation_grants`. `0013` makes `message` optional for consultations and replaces its length check; no data is removed. It was corrected in place before it had been applied anywhere but throwaway databases.

### Demonstration shop

- **48 pieces, 134 variants:** furniture 10, lighting 8, rugs and carpets 8, decor and objects 9, soft furnishings 7, art and accessories 6; four collections.
- **Every stock state:** in stock, only a few left, sold out, paused, one of a kind.
- **No invented maker, material, origin or certificate** (a test checks the text). Colours that resemble a material say "tone".
- **Labelled:** one notice a page, alt text that begins "Computer-generated demonstration image:", `noindex`, no Product structured data, not in the sitemap.

### Pictures and rights

- **164 pictures**, 4:5, in three widths and three formats (1,537 files on the whole site verified by checksum; 23 MB for these).
- **Original work:** shapes, surfaces and light are generated by `Frontend/media/renders`. No downloaded model, texture, photograph or brand design.
- **Coverage:** a whole picture of all 105 piece-and-colour combinations; 59 close-ups, at least one for each piece. The other 46 close-ups were left out to save time.
- **A person should confirm** Blender's licence wording on output: its site refused automated requests.

### Shop, product and bag

- **Shop:** category names in one line, three spacious columns, search, filters, sort, "Load more".
- **Collections:** staggered covers. **Product:** larger picture, low stock in words, related pieces from the collection, size guide only when there is more than one size.
- **Bag:** "Online checkout is not open yet"; nothing is reserved or deducted; no tax, delivery charge or discount.

### Demonstration database

`npm run demo:setup`, then `npm run demo`. `carpet_commerce_demo`, on the server in `Backend/.env`; that file is never written and the database it names is never opened. Refuses production, other machines, and any database that holds other products. Drops nothing. Its API runs as the owner role, as development does, and logs the warning.

It holds 10 test requests (archived), two test customers and their bags from this phase.

### Testing

| Check                                               | Result                                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Typecheck, lint, format, build, `drizzle-kit check` | Pass                                                                                          |
| Frontend (Vitest)                                   | **329 passed** (314 before)                                                                   |
| Backend (Vitest, disposable databases)              | **474 passed** (428 before)                                                                   |
| Search latency budget                               | Pass. It failed while pictures were rendering (p95 334 and 683 ms) and passed once they ended |
| Images                                              | 194 assets, 1,537 files: present, decodable, matching                                         |
| Journeys A, B and C                                 | Submitted; references returned; right request types stored                                    |
| Duplicates                                          | Three replays and a double click: one reference, one row                                      |
| Throttle; studio and visit together; empty form     | Refused, with the entered text kept                                                           |
| Without JavaScript; reduced motion                  | Pass                                                                                          |
| Bag                                                 | Limits, quantities, subtotals, return visit, guest and second-device merge, removal           |
| 13 pages × 3 sizes; Contact × 6 sizes               | 0 overflow, 0 axe violations, 0 console errors, 0 broken images                               |
| `0005`–`0014` on a copy of the development database | 10 applied, the second run 0, all 81 rows kept; copy removed                                  |

**Not run:** Safari, Firefox, real devices, screen readers, Lighthouse.

### Files

- **Backend, added:** `migrations/0013_*`, `0014_*`; `scripts/{demo,demo-catalog}.ts`; `tests/demo.test.ts`, `tests/integration/demo-catalog.test.ts`.
- **Backend, changed:** enquiry module, schema, repository, operator command and tests; collection covers and low stock in the catalogue module; `package.json`.
- **Frontend, added:** `lib/enquiry/form.ts`, `lib/catalog/demonstration.ts`, `components/catalog/{CategoryNav,DemonstrationNotice}.tsx`, `scripts/demo.ts`, `media/renders.json`, `media/renders/`, `public/images/demo/pieces/`.
- **Frontend, changed:** Contact, shop, collection, product, bag, expertise, studio, projects, image credits and privacy; styles; the media pipeline; tests.
- **Root:** `DEMO.md`; `README`, `ARCHITECTURE`, `PROJECT_CONTEXT`, `LAUNCH`; `package.json`; `.gitignore` and `.prettierignore`.
- **Not changed:** `Backend/.env`, dependencies, the development database, the header and footer.

Nothing was committed, pushed, deployed, purchased or sent.

### Remaining

- **Approval needed:** apply `0005`–`0014` to the development database (README, "Activating the development database"). _Given and done: see the follow-up below._
- **From the studio:** the facts and approvals in LAUNCH.md; real projects, products and photographs.
- **Later phases:** checkout and payment, inventory management, an administration screen.

### Follow-up: the demonstration catalogue in `npm run dev` (executed on 3 December 2026)

**Reported:** the 48 pieces are not on http://localhost:5173/shop.

**Cause:** nothing is broken. The development API reads `carpet_commerce_dev` (8 test fixtures, 5 of them public, migration `0004`); the pieces were only ever written to `carpet_commerce_demo`, as Phase 11A required. The pictures are already served on 5173. The Phase 11A seed could not have been used: it refuses a database that holds other products, and its command only ever opens the demonstration database.

**Prepared:** `npm run db:seed:demo` (README, "Demonstration"), with 15 new tests.

**Needed?** The import, yes, for the pieces to be in that database. The migrations, no, to see them (the 79 catalogue columns are identical in both databases); yes, for Add to bag, accounts and consultation requests.

**Rehearsed** on three disposable copies of the development database, since dropped:

| Check                                                 | Result                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------- |
| Import then migrate; migrate then import; import only | Every existing row (81) unchanged by digest; the same rows added  |
| Import again                                          | Nothing changed                                                   |
| Development-mode shop on the import-only copy         | 53 pieces (48 and 5 fixtures), 0 broken images, 0 axe violations  |
| Add to bag on the import-only copy                    | 503, "We could not reach your bag just now", as before            |
| After migrating that copy, API not restarted          | Bag and a consultation request worked                             |
| Every variant and picture                             | 134 variant pages; 1,148 image files for 164 pictures, all served |

**Executed** on `carpet_commerce_dev`, after the owner approved both operations:

| Step                                          | Result                                                                                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State before                                  | As rehearsed: 5 migrations, 81 rows, the same digest                                                                                                           |
| Backup                                        | `~/carpet_commerce_dev-before-demo-2026-12-03.sql`; restored into a disposable database (81 rows, the same digest), since dropped                              |
| `npm run db:migrate`                          | 10 applied; the second run 0; the 81 rows unchanged by digest                                                                                                  |
| `npm run db:seed:demo … --confirm`            | 48 products, 134 variants, 134 stock levels, 209 image records, 4 collections, 75 places in them, 6 categories; the second run changed nothing; 81 rows intact |
| http://localhost:5173/shop, without a restart | 53 pieces (48, then the 5 public fixtures), 0 broken images, 0 axe violations, 0 console errors                                                                |
| Collections                                   | 6 listed; the 4 demonstration ones open with their pieces, 0 broken images                                                                                     |
| Variants and pictures                         | 134 variant pages; 1,148 image files for 164 pictures, all served                                                                                              |
| Bag                                           | Add and remove worked                                                                                                                                          |
| Sitemap                                       | No demonstration piece or fixture                                                                                                                              |
| `carpet_commerce_demo`                        | Unchanged; `npm run demo` still works on its own                                                                                                               |

The bag check left one empty guest bag in `carpet_commerce_dev`. `Backend/.env` was not changed. Nothing was committed, pushed or deployed.

**To know:** the import preserved the eight fixtures, so the five public ones still followed the 48 pieces in the shop and their two collections stayed on `/collections`. There is no undo command for the import; the backup is the way back.

**Then: the test fixtures hidden**, after separate approval, because it changes existing rows. Rehearsed on a disposable copy first; backup `~/carpet_commerce_dev-before-hiding-fixtures-2026-12-03.sql`, restored and compared row by row before the change.

| Check                              | Result                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Rows changed                       | 5 products and 2 collections, `published` to `archived` (and `updated_at`); 5 search entries rebuilt by triggers |
| Rows added or removed              | 0; no other table changed                                                                                        |
| Shop and collections               | 48 pieces, 4 collections, no fixture in the pages, the search or the category line; 0 broken images              |
| Their product and collection links | 404                                                                                                              |
| 390, 768 and 1440 wide             | 0 overflow, 0 console errors, 0 axe violations at the top of the page                                            |
| Showing them again (README)        | Tested on a copy: 53 pieces and 6 collections return, in the same order                                          |

At 390 wide, scrolled to the end, axe flags "Discuss a project" for target size. It is 139 × 44 px and lies partly under the sticky header at that position. `/studio`, which shows no products, gives the same result.
