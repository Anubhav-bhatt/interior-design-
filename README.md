# Working Title Studio

The website of an interior architecture and design studio, with a secondary shop, built as a modular monolith. ("Working Title" is a placeholder name.)

**Phase 08 changed the business.** The project began as a premium carpet and rug store; it is now a studio's website whose purpose is to present the studio's work and expertise and to receive project enquiries. The studio pages are:

- `/` — a photograph-led homepage;
- `/projects` and `/projects/:slug` — the portfolio (currently concept studies, clearly labelled, illustrated with licensed reference photography);
- `/expertise` and `/studio`;
- `/contact` — a project enquiry form, stored in PostgreSQL.

The commerce built in earlier phases remains, unchanged in function, as a secondary "Shop" (`/shop`, `/collections`, `/products/:slug`, `/cart`, `/account`). Earlier phases built:

- **Phase 02:** the homepage and the API's health endpoints.
- **Phase 03:** the catalogue schema and its read-only API.
- **Phase 04:** shop, collection and product pages connected to that catalogue.
- **Phase 05:** search, filters and sorting.
- **Phase 06:** customer accounts with server-side sessions.
- **Phase 07:** Add to bag, a persistent shopping bag for guests and customers, and the bag drawer and `/cart` page.

No real projects or products exist yet. The portfolio holds concept studies (design explorations, never presented as completed work); the shop can be explored with clearly labelled synthetic fixtures (see below). There is no checkout or payment. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for scope, [Frontend/DESIGN.md](Frontend/DESIGN.md) for the design system and [PHASE_LOG.md](PHASE_LOG.md) for what was built and verified.

- **Phase 09:**
  - one business profile that holds every fact about the studio;
  - the enquiry lifecycle: de-duplication, references, a notification outbox and the operator command;
  - real-project readiness in the portfolio model;
  - privacy, terms and cookie pages;
  - a rehearsed plan for activating the database migrations.

### Before launch: what the studio must supply

```sh
npm run business:checklist --workspace Frontend
```

This lists every fact the website still lacks, and every draft awaiting approval. The facts include the studio's name, logo, legal entity, contact details, service areas, people, the retention period for enquiries, the governing law, the email provider and hosting. They live in `Frontend/app/lib/business/profile.ts`: each is `confirmed` (with its source), `draft` or `missing`. Nothing missing is shown on the site or invented, and the server refuses to start with a malformed confirmed fact.

Also needed:

- **Completed projects:** photographs with written permission to publish, and the client's approval (see "Content" below).
- **Copy approval:** the studio's approval of the draft copy.
- **Legal review:** of `/privacy`, `/terms` and `/cookies`.

### Reading and managing enquiries

Enquiries are stored in PostgreSQL. The API's database role can only insert them, and no HTTP route reads them. The studio reads them from a terminal with the migration role:

```sh
npm run enquiries --workspace Backend -- list                       # new enquiries, newest first
npm run enquiries --workspace Backend -- list --status all --limit 100
npm run enquiries --workspace Backend -- show E-3F9A21C0B4          # one enquiry in full
npm run enquiries --workspace Backend -- mark E-3F9A21C0B4 read     # or archived, new
npm run enquiries --workspace Backend -- export --out ~/enquiries.csv
```

The command's safeguards:

- With `NODE_ENV=production` it runs only when given `--production`.
- An export is written with mode 0600, never over an existing file and never inside the repository. Spreadsheet formulas in what senders typed are neutralised.

### New-enquiry notifications

Each stored enquiry queues a notification to the studio, in the same database transaction (an outbox table filled by a trigger). An enquiry is therefore never lost to an email outage, and the email is never sent for an enquiry that was not stored. Delivery is a separate step:

```sh
STUDIO_NOTIFICATION_EMAIL=studio@example.com npm run enquiries:notify --workspace Backend   # once
STUDIO_NOTIFICATION_EMAIL=studio@example.com npm run enquiries:notify --workspace Backend -- --watch
```

- **In development:** messages go to the local mail outbox (`Backend/.mail-outbox/`, or `MAIL_OUTBOX_DIR`); nothing leaves the machine.
- **In production:** no email provider is configured, so delivery is **blocked**. Notifications wait in the outbox, and the command says so.
- **Without `STUDIO_NOTIFICATION_EMAIL`:** nothing is attempted.
- **Failures:** retried with backoff (1 minute to 1 day, 8 attempts). `npm run enquiries --workspace Backend -- retry-failed` re-queues any that gave up.

Architecture and the provider checklist: [ARCHITECTURE.md](ARCHITECTURE.md), "Enquiries".

### Content

- **Business facts** (name, contact, legal, people): `Frontend/app/lib/business/profile.ts`.
- **Projects:** `Frontend/app/lib/portfolio/content.server.ts`, validated by `schema.server.ts` and `portfolio.server.ts`. A completed commission needs:
  - a `publication` record: who approved it, when, and the photography rights;
  - the services delivered;
  - only the studio's own photography (media category `project`, see `Frontend/media/README.md`).

  The rules refuse a concept study that carries a year, place or approval, and a commission that shows reference photography. No component changes are needed to publish one.

- **Expertise and studio copy:** `Frontend/app/lib/studio/content.server.ts`. It is a draft until `editorial.*` is confirmed in the business profile; the pages say so until then.
- **Legal pages:** `Frontend/app/lib/legal/documents.ts`.
- **Photographs:** `Frontend/media/manifest.json` and `Frontend/media/README.md`.

## Technology

| Area     | Stack                                                                  |
| -------- | ---------------------------------------------------------------------- |
| Frontend | React 19, React Router 8 (Framework Mode, SSR), Tailwind CSS 4, Vite 8 |
| Backend  | Node.js, Express 5, Zod 4, pino, helmet, `pg`, Drizzle ORM             |
| Database | PostgreSQL 18 (Docker Compose locally), Drizzle Kit SQL migrations     |
| Tooling  | npm workspaces, TypeScript 6 (strict), Vitest 5, ESLint 10, Prettier   |

## Prerequisites

- **Node.js 26 LTS** (recommended; see `.nvmrc`). Node.js 24 LTS is the minimum and is also verified.
- **npm 11** or newer.
- **Docker** with Compose, for the local database. See [Without Docker](#without-docker) for an alternative.

## Installation

```sh
npm install
```

This installs both workspaces (`Frontend/` and `Backend/`) from the single root lockfile.

## Environment setup

```sh
cp Backend/.env.example Backend/.env
```

Then edit `Backend/.env` and replace `replace-with-a-local-password` in **both** `POSTGRES_PASSWORD` and `DATABASE_URL` with the same value. `Backend/.env` is ignored by git.

| Variable                         | Default       | Purpose                                                                                     |
| -------------------------------- | ------------- | ------------------------------------------------------------------------------------------- |
| `NODE_ENV`                       | `development` | `development`, `test` or `production`                                                       |
| `HOST`                           | `127.0.0.1`   | Interface the API binds to (`0.0.0.0` inside a container)                                   |
| `PORT`                           | `3001`        | API port                                                                                    |
| `LOG_LEVEL`                      | `info`        | pino log level                                                                              |
| `SHUTDOWN_TIMEOUT_MS`            | `10000`       | Grace period for in-flight requests on shutdown                                             |
| `POSTGRES_PASSWORD`              | none          | Password for the local database container (read by Docker Compose)                          |
| `POSTGRES_HOST_PORT`             | `5433`        | Host port for the local database container                                                  |
| `DATABASE_REQUIRED`              | `true`        | When true, readiness fails unless PostgreSQL answers                                        |
| `DATABASE_URL`                   | none          | PostgreSQL connection string; required when `DATABASE_REQUIRED=true`                        |
| `DATABASE_POOL_MAX`              | `10`          | Maximum pooled connections                                                                  |
| `DATABASE_CONNECTION_TIMEOUT_MS` | `5000`        | Time allowed to establish a connection                                                      |
| `DATABASE_IDLE_TIMEOUT_MS`       | `30000`       | Idle time before a pooled connection is closed                                              |
| `DATABASE_QUERY_TIMEOUT_MS`      | `10000`       | Client and server statement timeout                                                         |
| `MIGRATION_DATABASE_URL`         | none          | Optional. Connection used by `db:migrate`; defaults to `DATABASE_URL`                       |
| `MIGRATE_CONFIRM_DATABASE`       | none          | Exact database name; required to migrate a remote or production database                    |
| `TEST_DATABASE_URL`              | none          | Optional. PostgreSQL server for integration tests; defaults to the server in `DATABASE_URL` |

The API validates these at startup and exits with a message naming any invalid variable. Values are never printed.

## PostgreSQL

```sh
npm run db:up      # start PostgreSQL 18 and wait until it is healthy
npm run db:logs    # follow database logs
npm run db:down    # stop and remove the container; data is kept
```

The container publishes PostgreSQL on `127.0.0.1:5433` (not 5432, so it does not clash with a locally installed PostgreSQL). The database is `carpet_commerce_dev`, the user is `carpet_commerce`, and data lives in the Docker volume `carpet-commerce_carpet_commerce_pgdata`.

### Migrations

The schema is created and changed only by migrations. Run them after starting the database for the first time and after pulling changes that add migration files:

```sh
npm run db:migrate:status   # what is applied, what is pending
npm run db:migrate          # apply pending migrations
```

Phase 05 added migrations `0003_product_search` and `0004_product_search_maintenance` (the search index and the triggers that keep it current). An existing development database needs `npm run db:migrate` once; they change no catalogue row.

Phase 06 added `0005_customer_identity` and `0006_customer_identity_rules`: the account, session, token, throttle and event tables, their triggers, and column-limited grants for the runtime role. Until they are applied, account pages show "temporarily unavailable" and the catalogue is unaffected. Run `npm run db:migrate` once to enable accounts locally. These migrations add tables only and change no existing row.

Phase 07 added `0007_carts` and `0008_cart_rules`: the `carts` and `cart_items` tables, their triggers, and column-limited grants for the runtime role. They add tables only: no existing row, and nothing in `inventory_levels`, is changed. Until they are applied, the bag says "temporarily unavailable" and Add to bag answers "We could not reach your bag just now"; everything else works. To enable the bag locally:

```sh
npm run db:migrate:status   # 0005–0008 are listed as pending on a database last migrated in Phase 05
npm run db:migrate          # applies them in one transaction; nothing is applied if any statement fails
```

Phase 08 added `0009_studio_enquiries` and `0010_enquiry_rules`: the `enquiries` table with its enum types and index, its `updated_at` trigger, and an insert-only grant for the runtime role. They add objects only and change no existing row. Until they are applied, the contact form says "Your enquiry could not be sent just now, and nothing was stored"; the rest of the site works. **The development database was not migrated in Phase 08** (it is still at `0004`). `npm run db:migrate` applies `0005`–`0010` together.

Phase 09 added `0011_studio_enquiry_lifecycle` and `0012_enquiry_outbox_rules`. They add four columns to `enquiries`, all with defaults or nullable: `submission_id`, a generated `reference`, `budget`, `preferred_contact` and `phone`. Existing rows get a random submission ID. They also add the `enquiry_notifications` outbox, the trigger that fills it, and insert grants on the new columns only. Nothing is removed, and no existing row changes meaning.

#### Activating the development database (owner's decision)

The development database is still at `0004`; it has not been migrated without approval. Eight migrations are pending (`0005`–`0012`): accounts, the bag, enquiries and the enquiry lifecycle. Until they are applied, accounts, the bag and the contact form report themselves unavailable on the development database, and the rest of the site works.

**Rehearsed in Phase 09** on a copy of the development database (`pg_dump` into a disposable database; the original was only read):

- **Result:** all eight applied in under a second, and a second run applied nothing.
- **Data:** every existing table kept its exact row count (10 tables, 81 rows); the ten new tables started empty.
- **Schema:** identical to a database built fresh from the migrations. The only exception is how PostgreSQL prints one CHECK constraint's parentheses after the dump and restore, which is equivalent.

To activate, with Docker running:

```sh
# 1. Optional but recommended: keep a backup (read-only for the database).
docker compose -f Backend/docker-compose.yml exec -T postgres \
  pg_dump -U carpet_commerce carpet_commerce_dev > ~/carpet_commerce_dev-before-0005.sql

# 2. See what will run: expect "Pending: 8", 0005_customer_identity … 0012_enquiry_outbox_rules.
npm run db:migrate:status

# 3. Apply. Expect "Applied now: 8". Running it again must say "Applied now: 0".
npm run db:migrate

# 4. Check: the shop still lists its products, and an account, the bag and an enquiry now work.
npm run enquiries --workspace Backend -- list          # "No new enquiries." on a fresh database
```

**Recovery.** The migrations add objects only. The project has no down migrations, and dropping the new tables would also delete any accounts, bags and enquiries created since. To return to the state before activation, restore the backup from step 1 into a new database and point `DATABASE_URL` at it, or drop and re-create `carpet_commerce_dev` from it. Only do that if nothing created since activation needs keeping.

**Production:** the same sequence applies, but its migration was not run or rehearsed against production data in Phase 09: no production database exists in this repository.

### Customer accounts in development

- **Email:** messages are written to `Backend/.mail-outbox/` instead of being sent; no provider is needed. To open a verification or password-reset link, print the newest message:

  ```sh
  npm run mail:latest --workspace Backend
  ```

- **Defaults:** they suit the Vite dev server. The API treats `http://localhost:5173` as the storefront (`PUBLIC_SITE_URL`, `ALLOWED_ORIGINS`), and the session cookie is `cc_session`, not Secure (it is `__Host-cc_session` and Secure in production). See `Backend/.env.example` for every setting; `Backend/.env` needs no change.
- **Clean-up:** remove ended sessions and spent links. Schedule this in production with the migration role:

  ```sh
  npm run auth:cleanup --workspace Backend
  ```

### The shopping bag in development

- **Who owns a bag:** a signed-in customer's bag belongs to their account. A guest's bag is found by the `cc_cart` cookie (`__Host-cc_cart` and Secure in production): 256 random bits, HttpOnly, SameSite=Lax, of which the database keeps only the SHA-256. A second HttpOnly cookie, `cc_bag`, holds only the number of pieces, so the header can show it without a request to the API.
- **Lifetime:** a guest's bag lasts 60 days from its last change. `npm run auth:cleanup --workspace Backend` also deletes expired guest bags.
- **Signing in** moves a guest's bag into the account, once; signing out leaves the browser with an empty bag.
- **Nothing is reserved:** adding to the bag never changes stock. Prices and availability are read from the catalogue every time the bag is shown.

The API does not migrate on startup. The command refuses to touch any database whose name does not start with `carpet_commerce_`, and requires `MIGRATE_CONFIRM_DATABASE=<name>` for a remote or production database. To change the schema, see "Migrations" in [ARCHITECTURE.md](ARCHITECTURE.md).

### Synthetic sample data (optional)

The catalogue has no real products. To explore the API locally you can load eight clearly labelled synthetic fixtures:

```sh
npm run db:seed:synthetic --workspace Backend -- --confirm
```

This only inserts rows, does nothing if they are already present, and refuses to run in production or against any database other than the local `carpet_commerce_dev`. Every fixture's name ends in "(test fixture)".

The fixtures' own image records point at files that do not exist. To give them licensed **demonstration** photographs, which are labelled as such on every page and never presented as the product:

```sh
npm run db:demo-media --workspace Backend -- --confirm
```

Same guards as the seed; safe to repeat. See [Frontend/media/README.md](Frontend/media/README.md).

### Database roles

The API should connect with a **read-only role**, not the role that owns the schema. In production it refuses to start otherwise. In development it starts with a warning, so nothing breaks before you switch.

To switch your local setup (once, after `npm run db:migrate`):

1. In `Backend/.env`, add `MIGRATION_DATABASE_URL` with the value your `DATABASE_URL` has today. Migrations, the synthetic seed and the integration tests use it from now on.
2. In `DATABASE_URL`, change the user to `carpet_commerce_api` and the password to a new value of at least 16 characters.
3. Run `npm run db:provision-runtime-role`. It creates that role with no powers of its own and adds it to `carpet_commerce_runtime`, which may only read the catalogue tables.
4. Restart `npm run dev`. The startup warning disappears.

Re-running step 3 rotates the password. Nothing is ever dropped. See "Database roles" in [ARCHITECTURE.md](ARCHITECTURE.md) for what each role may do.

### Without Docker

Use any local PostgreSQL 18 server:

```sh
createuser --pwprompt carpet_commerce
createdb --owner carpet_commerce carpet_commerce_dev
```

Then point `DATABASE_URL` in `Backend/.env` at it, for example `postgresql://carpet_commerce:<password>@127.0.0.1:5432/carpet_commerce_dev`.

## Development

```sh
npm run dev
```

Runs both servers with reload on change:

| Application | URL                                       |
| ----------- | ----------------------------------------- |
| Frontend    | http://localhost:5173                     |
| Backend     | http://localhost:3001                     |
| API health  | http://localhost:3001/api/v1/health/ready |
| Catalogue   | http://localhost:3001/api/v1/products     |
| Shop        | http://localhost:5173/shop                |

The frontend dev server proxies `/api` to the backend, so browser code calls the API on its own origin (`http://localhost:5173/api/v1/...`). No CORS configuration exists or is needed.

## Storefront pages

| Page                                                                           | Shows                                                                       |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `/`                                                                            | Homepage                                                                    |
| `/shop`                                                                        | Every published product, with search (`?q=`), filters, sort and "Load more" |
| `/collections`                                                                 | Published collections                                                       |
| `/collections/:slug`                                                           | One collection and its products                                             |
| `/products/:slug`                                                              | Gallery, colour and size selection (`?variant=<SKU>`), Add to bag           |
| `/cart`                                                                        | The shopping bag: quantities, removal, subtotal. No checkout yet (Phase 07) |
| `/account`                                                                     | Signed-in customers: details, password, devices, sign out (Phase 06)        |
| `/account/sign-in`, `/account/register`                                        | Sign in and create an account                                               |
| `/account/forgot-password`, `/account/reset-password`, `/account/verify-email` | Recovery and email confirmation                                             |

Pages are rendered on the server from the catalogue API. Unknown or unpublished items return 404, an expired list link returns 400, and an unreachable API returns 503, never an empty page.

### Frontend server settings

Read from the environment of the frontend server process. None are needed for local development.

| Variable                      | Default                 | Purpose                                                                       |
| ----------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `CATALOG_API_URL`             | `http://127.0.0.1:3001` | Where the frontend server reaches the API. Never sent to browsers             |
| `CATALOG_API_TIMEOUT_MS`      | `4000`                  | After this, a page answers 503 instead of waiting                             |
| `SITE_URL`                    | the request's origin    | Public origin for canonical URLs, e.g. `https://www.example.in`               |
| `MEDIA_PROVIDER`              | `local`                 | `local` serves `/images/…` from the site; `cloudinary` builds Cloudinary URLs |
| `MEDIA_CLOUDINARY_CLOUD_NAME` | none                    | Required for `cloudinary`. Public; no API key is used                         |

### Images

Every image served from `/images/` is listed, with its source, licence and checksums, in `Frontend/media/manifest.json`; `/image-credits` shows the attribution. The pipeline:

```sh
npm run media:fetch  --workspace Frontend   # download originals (Wikimedia Commons only; checksum-verified)
npm run media:build  --workspace Frontend   # crop to 4:5, resize, encode AVIF/WebP/JPEG
npm run media:verify --workspace Frontend   # every served file present, decodable and listed
```

Naming, sources, licences and the rules for real product photography are in [Frontend/media/README.md](Frontend/media/README.md).

## API

| Endpoint                         | Purpose                                             |
| -------------------------------- | --------------------------------------------------- |
| `GET /api/v1/health/live`        | Process liveness                                    |
| `GET /api/v1/health/ready`       | Readiness, including PostgreSQL                     |
| `GET /api/v1/products`           | Published products, paginated (`limit`, `cursor`)   |
| `GET /api/v1/products/:slug`     | One product with variants, media and specifications |
| `GET /api/v1/collections`        | Published collections, paginated                    |
| `GET /api/v1/collections/:slug`  | One collection with a page of its products          |
| `GET /api/v1/search`             | Search, filters, sort and facet counts (Phase 05)   |
| `GET /api/v1/search/suggestions` | Suggestions for a query being typed (`q`)           |

The shopping bag adds four endpoints, for guests and signed-in customers alike (Phase 07):

| Endpoint                            | Purpose                                                 |
| ----------------------------------- | ------------------------------------------------------- |
| `GET /api/v1/cart`                  | The bag, with current prices, availability and subtotal |
| `POST /api/v1/cart/items`           | Add a variant by SKU (`{ sku, quantity, requestKey? }`) |
| `PATCH /api/v1/cart/items/:itemId`  | Change a line's quantity (`{ quantity }`)               |
| `DELETE /api/v1/cart/items/:itemId` | Remove a line                                           |

No request carries a price or names a cart: the owner comes from the session or the guest cookie, and every amount is computed by the API in integer paise. See "Shopping bag" in [ARCHITECTURE.md](ARCHITECTURE.md).

Customer accounts add `/api/v1/auth/*` (register, login, logout, session, email verification, password reset) and `/api/v1/account/*` (profile, password, other devices). The full contract is under "Customer identity" in [ARCHITECTURE.md](ARCHITECTURE.md).

Shop URLs use the same parameters as the search API, for example `/shop?q=wool&material=jute&size=160x230&min_price=20000&sort=price-asc` (see "Product discovery API" in [ARCHITECTURE.md](ARCHITECTURE.md)).

The catalogue endpoints are read-only. Adding to the bag never writes to the catalogue or to inventory. Contracts and examples are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Quality checks

```sh
npm run typecheck      # TypeScript, both workspaces
npm run lint           # ESLint (type-aware)
npm run format:check   # Prettier (npm run format to fix)
npm run test           # Vitest, both workspaces
```

`npm run test` needs PostgreSQL running (`npm run db:up`): the backend's integration tests apply the migrations and exercise the catalogue in disposable databases named `carpet_commerce_test_*`, which they create and drop themselves. They never open the development database. For the tests that need no database:

```sh
npm run test:unit --workspace Backend
```

To measure catalogue performance against 10,000 generated products (also in a disposable database):

```sh
npm run perf:catalog --workspace Backend
```

## Production build

```sh
npm run build            # Frontend/build and Backend/dist
npm run start:backend    # node Backend/dist/server.js on PORT (default 3001)
npm run start:frontend   # SSR server on PORT (default 3000)
```

Apply migrations before starting a new version (`npm run db:migrate`, or `node Backend/dist/db/migrate.js up` from compiled output). `start:*` run the compiled output and are separate from `dev`. The frontend server must run from the `Frontend/` directory (the npm script does this) so it finds `build/client/images`. Both read `PORT`, so set it per process. In production a gateway is expected to serve the frontend and route `/api` to the backend on one origin; that deployment is not part of this phase.

## Repository layout

```
Frontend/   React Router SSR application
Backend/    Express API
```

Further detail: [ARCHITECTURE.md](ARCHITECTURE.md).
