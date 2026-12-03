# Launching the studio website

What has to happen before the website is public, in order, and what is already done. Written in Phase 10 (2 December 2026).

**The website is not ready to launch.** The code is prepared. The launch waits for decisions, credentials and content that only the studio can supply (see "Outstanding decisions"). Nothing here has been purchased, activated or deployed, and the only database migrated is the local development one.

Status words used below:

- **Verified:** implemented, and checked in Phase 10.
- **Prepared:** built or written, waiting for approval.
- **Not done:** does not exist yet.
- **Blocked:** cannot be done without a decision or credentials.

## 1. Order of work

1. **Decide:** domain, hosting, email provider (sections 3 and 4). _Blocked: owner._
2. **Supply and approve** the business facts, copy and legal pages (section 11). _Blocked: owner and legal adviser._
3. **Create** the hosting account, the database and the two services. _Not done._
4. **Migrate** the production database and provision the API's role (section 5). _Not done; needs approval._
5. **Configure** the environment (section 2) and start both services.
6. **Verify** the email sender's domain, and send one approved test email (section 4).
7. **Schedule** the jobs (section 6).
8. **Turn on** backups and monitoring, and rehearse one restore (section 7).
9. **Check** the live site (section 10), then point the domain at it.

## 2. Production environment checklist

Both servers validate their environment at start-up. They exit with a message naming any invalid variable, and never print a value. Set every secret in the host's secret store, never in a file in the repository.

### Storefront (`Frontend`, `npm run start:frontend`)

| Variable                 | Production value                                        | Required                             |
| ------------------------ | ------------------------------------------------------- | ------------------------------------ |
| `NODE_ENV`               | `production` (the start command sets it when absent)    | Yes                                  |
| `SITE_URL`               | The public https origin, e.g. `https://www.example.com` | Yes: refuses to start without it     |
| `CATALOG_API_URL`        | The API's private address                               | Yes: the default is the same machine |
| `PORT`                   | Set by the host                                         | Set by the host                      |
| `CATALOG_API_TIMEOUT_MS` | Leave unset (4000)                                      | No                                   |
| `MEDIA_PROVIDER`         | Leave unset (`local`)                                   | No                                   |

### API (`Backend`, `npm run start:backend`)

| Variable            | Production value                                                          | Required                                               |
| ------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| `NODE_ENV`          | `production`                                                              | Yes                                                    |
| `HOST`              | `0.0.0.0` inside a container                                              | Yes: the default is loopback only                      |
| `DATABASE_URL`      | The **runtime** role's connection string (`carpet_commerce_api`)          | Yes: refuses to start with a role that owns the schema |
| `PUBLIC_SITE_URL`   | The same origin as `SITE_URL`                                             | Yes: refuses to start without https                    |
| `ALLOWED_ORIGINS`   | Leave unset (`PUBLIC_SITE_URL`), or add the `www`/apex twin if both serve | No                                                     |
| `TRUST_PROXY`       | **Leave unset (0)**                                                       | No: see below                                          |
| `MAIL_TRANSPORT`    | `disabled` (default) until the provider is approved, then `resend`        | No                                                     |
| `RESEND_API_KEY`    | The provider's key. Secret                                                | With `resend`                                          |
| `MAIL_FROM`         | A sender on the verified domain, e.g. `Studio <enquiries@studio.example>` | With `resend`                                          |
| `PORT`, `LOG_LEVEL` | Set by the host; `info`                                                   | No                                                     |

**Do not set the owner's `MIGRATION_DATABASE_URL` on the API service.** The API never needs it.

**Leave `TRUST_PROXY` at 0.** The storefront does not forward the visitor's address, so every request reaches the API from the storefront's own address. Trusting a proxy would put all visitors in one bucket, and ten enquiries an hour would then close the form to everyone. The per-email limits work without it. Limit requests per visitor at the host's edge instead.

### Scheduled jobs (section 6)

| Variable                                                             | Needed by          |
| -------------------------------------------------------------------- | ------------------ |
| `NODE_ENV=production`, `PUBLIC_SITE_URL`                             | Every job          |
| `DATABASE_URL` (runtime role), `MIGRATION_DATABASE_URL` (owner role) | Every job          |
| `MAIL_TRANSPORT`, `RESEND_API_KEY`, `MAIL_FROM`                      | `enquiries:notify` |
| `STUDIO_NOTIFICATION_EMAIL`                                          | `enquiries:notify` |

The owner's connection must be **direct**, not through a pooler in transaction mode: the clean-up's lock lives in its session.

## 3. Hosting architecture

```
Visitor ──https──► Host's edge (TLS, HTTP/2, caching)
                     └──► Storefront   web service, public    Frontend/, Node
                            └──► API   private service        Backend/,  Node
                                   └──► PostgreSQL 18         private
                     Scheduled jobs ──► PostgreSQL 18 (owner role)
```

- **The API stays private.** Browsers never call it: every page and form goes through the storefront's server.
- **Requirements:** Node.js 24 or newer (26 recommended); **PostgreSQL 18** (the schema uses `uuidv7()`); HTTP/2 or HTTP/3 at the edge; two long-running processes (88 MB and 43 MB of memory measured; 512 MB each is enough); scheduled commands.
- **Build:** `npm ci && npm run build`. **Start:** `npm run start:frontend` and `npm run start:backend`.
- **Health checks:** storefront `GET /healthz`; API `GET /api/v1/health/live` (process) and `GET /api/v1/health/ready` (database).

### Recommendation: Render, Singapore region

Prices from the providers' pages on 2 December 2026, at ₹92.92 to the US dollar, before tax and traffic over the allowance. Check them again before buying.

| Option                      | Monthly estimate                                                                                                       | Fits                                                                                                                 | Does not fit                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Render** (recommended)    | **$22–35, about ₹2,070–3,280**: two services at $7, PostgreSQL $6 (256 MB) to $19 (1 GB) plus storage, two crons at $1 | PostgreSQL 18 named as supported; private services; crons that never overlap; HTTP/2; 3 days' point-in-time recovery | No Indian region (Singapore is the nearest)                                           |
| DigitalOcean (App Platform) | $25, about ₹2,320: two containers at $5, managed PostgreSQL $15                                                        | **Bangalore region**; 7 days' point-in-time recovery; HTTP/2 and 3; scheduled jobs (15 minutes or more)              | PostgreSQL 18 not confirmed. Choose it if data must stay in India and 18 is confirmed |
| Railway                     | From $5, plus usage (memory about $10 per GB, CPU about $20 per vCPU)                                                  | Singapore; crons every 5 minutes or more; HTTP/2                                                                     | Usage billing is hard to predict; PostgreSQL 18 not named                             |
| Vercel                      | $20 (Pro), plus a database elsewhere                                                                                   | The storefront                                                                                                       | Crons only call URLs; the jobs are privileged commands and must not become URLs       |

Do not launch on free tiers: Render's free services stop after 15 minutes without traffic, and its free database expires after 30 days.

Not created, on purpose, until a host is approved: any provider's configuration file, account, domain or DNS record.

### Confirm when the account is set up

- The database's default user may create roles (`CREATEROLE`). Migration `0002` needs it once.
- The database's name starts with `carpet_commerce_`. The migration command refuses any other.
- TLS to the database, if the connection leaves the provider's private network. The project has only been run against a database on the same machine.
- The edge keeps the `Host` header, or set React Router's `allowedActionOrigins`. Otherwise every form answers 400.
- The edge's own logs. Many hosts record visitors' addresses; the privacy notice says the website's servers do not (see section 11).

## 4. Email

**Recommended: Resend. Prepared; blocked until the owner approves it and supplies credentials.** No account was created and no email has been sent.

| Provider   | Cost at this volume (well under 100 emails a day)       | Repeats                                        | Notes                                                                          |
| ---------- | ------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| **Resend** | ₹0 (3,000 a month, 100 a day); then $20 a month         | Idempotency keys, 24 hours: matches the outbox | Account data and logs are stored in the **US**: the privacy notice must say so |
| Postmark   | ₹0 up to 100 a month; then $15                          | None documented                                | Retries could send a repeat, since the outbox delivers at least once           |
| ZeptoMail  | First 10,000 free; later price not readable on its page | None documented                                | No Indian endpoint found in its documentation                                  |

What is built (`Backend/src/lib/mailer.ts`): the `resend` transport, behind the existing mailer interface, chosen only by `MAIL_TRANSPORT`. It is tested against a substitute server, never the real one.

- **Not configured, refused key or domain, or sending limit reached:** the notification stays in the outbox, untouched, with no attempt counted.
- **Any other failure:** retried with backoff, recording only the kind of failure.
- **The key** is read from the environment and is removed from logs.

To activate, after approval:

1. Create the account; add the sending domain; publish the SPF, DKIM and DMARC records it gives you.
2. Create a key that can only send, for that domain.
3. Set `MAIL_TRANSPORT=resend`, `RESEND_API_KEY` and `MAIL_FROM` on the API and the notify job, and `STUDIO_NOTIFICATION_EMAIL` on the job.
4. Send one approved test enquiry. Check that it arrives, that **Reply writes to the person who enquired** (the provider's `reply_to` field has not been tried against the real service), and that a second run sends nothing.
5. Set `legal.emailProvider` in the business profile, and have the privacy notice reviewed.

Until then, enquiries are stored and queued, and the studio reads them with the operator command. Account emails (confirmation, password reset) are not delivered.

**Not built:** an acknowledgement to the person who enquired. It needs separate approval.

## 5. Database migration

**State:** the local development database is at `0014`. `0005`–`0014` were applied to it on 3 December 2026 with the owner's approval. No production database exists, and migrating one still needs approval.

| Check                                                | Result                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `0005`–`0012` reviewed line by line                  | Additive only: no drop, truncate, delete, update, rename or type change                                  |
| Copy of the development database (Phase 09)          | 8 applied in under a second; the second run applied 0; every row kept                                    |
| Empty server, owner **without** superuser (Phase 10) | 13 applied; the second run applied 0; the API's role provisioned; the API started and stored enquiries   |
| Copy of the development database (Phase 11A)         | 10 applied; the second run applied 0; all 81 rows kept                                                   |
| The development database itself (3 December 2026)    | 10 applied; the second run applied 0; all 81 rows unchanged, by digest; backup taken and restore checked |
| Guard                                                | Production and remote databases refused without `MIGRATE_CONFIRM_DATABASE`; other database names refused |
| API with the owner's role in production              | Refuses to start                                                                                         |

The whole run is one transaction under a lock: a failure applies nothing. There are no down migrations. To go back, restore the backup into a new database.

**Development database** (done): README, "Activating the development database".

**Production**, from a trusted machine or a one-off job on the host, after approval:

```sh
# 1. The owner's connection, and the role the API will use (a new password, 16 characters or more).
export NODE_ENV=production
export MIGRATION_DATABASE_URL='<owner connection>'
export DATABASE_URL='<the same server and database, user carpet_commerce_api, new password>'
export MIGRATE_CONFIRM_DATABASE='<exact database name>'

# 2. A backup first, if the database already holds anything (section 7).
# 3. Expect 13 pending on a new database.
npm run db:migrate:status
# 4. Expect "Applied now: 13"; a second run must say "Applied now: 0".
npm run db:migrate
# 5. Expect "Created role carpet_commerce_api".
npm run db:provision-runtime-role
```

Apply migrations before starting a version that needs them. Never run the synthetic seed in production: it refuses, and the shop is then honestly empty.

## 6. Scheduled jobs

**Prepared; not scheduled anywhere.** Each is an ordinary command that ends. Nothing needs Redis or a queue. Exit code 1 means somebody should look.

| Job                     | Command                                                        | How often       | Overlap                                       |
| ----------------------- | -------------------------------------------------------------- | --------------- | --------------------------------------------- |
| Send new-enquiry emails | `npm run enquiries:notify --workspace Backend -- --production` | Every 5 minutes | Safe: each notification is claimed by one run |
| Clean up                | `npm run auth:cleanup --workspace Backend`                     | Hourly          | Safe: a second run says so and does nothing   |
| Notification health     | `npm run enquiries --workspace Backend -- status --production` | Hourly          | Safe: reads counts only                       |

- **`notify`** exits 1 when a notification failed for the last time, or when production cannot send at all (no recipient, no provider, a refused key). A passed sending limit is not an error: the next run continues. Do not schedule it before email is activated: it would alert on every run.
- **`status`** exits 1 when a notification has failed, or one has waited longer than `--max-age` minutes (60). It prints no personal data.
- **`auth:cleanup`** deletes ended sessions, spent links, idle counters, security events older than a year and expired guest bags. It **does not delete enquiries**: their retention period is the studio's decision.
- Cost on the recommended host: a minimum of $1 a month for each cron. `status` can run in the same cron as the clean-up.

The studio reads enquiries from a terminal with the owner's connection: `npm run enquiries --workspace Backend -- list --production`. Keep that connection on one trusted machine. If the database accepts outside connections for this, limit them to that machine's address.

## 7. Backup and restore

**Not active.** No production database exists. Verify each line below before relying on it.

| Layer              | What                                                                                 | Keep                                   |
| ------------------ | ------------------------------------------------------------------------------------ | -------------------------------------- |
| Provider           | Point-in-time recovery (3 days on the recommended plan; 7 days on its $25 workspace) | Provider's window                      |
| Provider           | Daily logical backup                                                                 | 7 days on the recommended host         |
| Independent        | Weekly `pg_dump`, encrypted, in storage **outside** the hosting account              | 8 weeks, within the approved retention |
| Before a migration | `pg_dump` by hand                                                                    | Until the release is accepted          |
| Code and images    | The git repository                                                                   | —                                      |

Backups contain enquiries, which are personal data. Encrypt them, limit who can read them, and count them in the retention period. A person's deletion request also has to outlive a restore: keep a list of references deleted since the oldest backup.

Targets to agree with the studio: lose at most 24 hours of enquiries (point-in-time recovery: minutes), and be back within 4 hours.

```sh
# Back up, as the owner, from one trusted machine, with PostgreSQL 18's own pg_dump.
umask 077; pg_dump --format=custom --file=carpet_commerce-$(date +%F).dump "$MIGRATION_DATABASE_URL"
```

### Restoring

Rehearsed in Phase 10 between two throwaway PostgreSQL 18 servers: every count matched (enquiries, outbox, migrations, triggers and the API role's grants). **One trap was found:** a dump does not include roles, so on a new server the restore fails at the first grant unless the group role exists first.

```sh
# 1. A NEW, empty database named carpet_commerce_…. Never restore over the live one.
# 2. Only on a new server: the group role, with no login (as migration 0002 defines it).
psql "$RESTORE_URL" -c 'CREATE ROLE carpet_commerce_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
# 3. All or nothing.
pg_restore --no-owner --single-transaction --exit-on-error -d "$RESTORE_URL" carpet_commerce-<date>.dump
# 4. The API's login role, against the restored database (set both URLs and MIGRATE_CONFIRM_DATABASE).
npm run db:provision-runtime-role
# 5. Expect "Applied now: 0", and the enquiry count you expect. Then point DATABASE_URL at it.
npm run db:migrate
```

A notification that was already sent after the backup was taken comes back as pending, and is sent again once. The provider drops the repeat only within 24 hours.

Rehearse one restore on the chosen host before launch, and again every three months.

## 8. Monitoring

**Not active.** What the application offers:

| Signal              | Source                                                              | Alert when                                                        |
| ------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Website up          | `GET /healthz` (storefront only; never touches the API or database) | Two failures in a row                                             |
| API and database    | `GET /api/v1/health/ready`, from the host's private health check    | Not 200                                                           |
| Contact form        | `GET /contact` from an outside uptime check                         | Not 200. It does not prove that storing works: use the line above |
| Enquiry emails      | The `status` job                                                    | Exit code 1                                                       |
| Clean-up            | The `auth:cleanup` job                                              | Exit code 1, or no run for a day                                  |
| Errors              | API logs: JSON, with a request ID, no personal data                 | `level` 50 or above                                               |
| Certificate, domain | Uptime service; registrar                                           | 14 days before expiry; auto-renew on                              |

Minimum set-up: the host's health checks and failure emails, plus one free outside uptime check on `/healthz`. No monitoring script is added to the pages: the security policy and the privacy notice both exclude third parties. The studio names who receives the alerts.

## 9. Security checklist

| Item                                                                                                                                                                                     | Status                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Content Security Policy: a new nonce per response, no inline or third-party scripts, no framing, forms and connections to this site only                                                 | Verified in Chromium, Firefox and WebKit                 |
| `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, `Cross-Origin-Opener-Policy`                                                                       | Verified on pages, errors and data responses             |
| HSTS (one year; subdomains not included, so other hosts on the domain are unaffected)                                                                                                    | Verified; only in production with https                  |
| `SITE_URL` required; a forged `Host` header cannot change canonical or social addresses                                                                                                  | Verified                                                 |
| API refuses to run with the owner's role; the runtime role can insert enquiries but not read them                                                                                        | Verified                                                 |
| Origin checks, JSON only, per-email rate limits, spam field on the contact form                                                                                                          | Verified (existing)                                      |
| Secrets only in the environment; names, never values, in messages; provider key removed from logs                                                                                        | Verified                                                 |
| Dependencies: `npm audit --omit=dev` reports 0. Development tools only: 12 moderate advisories and 1 critical (`cross-spawn`, command injection on Windows); none is in the running site | Verified 2 December 2026; run again at launch            |
| Per-visitor rate limits at the edge (`/contact`, `/account/*`, `/shop`, `/search-suggestions`)                                                                                           | Not done: needs the host                                 |
| `nosniff` on files under `/assets` and `/images`                                                                                                                                         | Not done: the bundled server sends none; add at the edge |
| TLS to the database from outside the private network                                                                                                                                     | Not done: needs the host                                 |
| Two-factor sign-in on the hosting, email, registrar and GitHub accounts                                                                                                                  | Not done: needs the accounts                             |

## 10. SEO and launch checks

| Item                                                                                                              | Status                     |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `/sitemap.xml`: studio pages and published projects; legal pages only when approved; shop only with real products | Verified                   |
| `/robots.txt`                                                                                                     | Verified                   |
| Canonical addresses from `SITE_URL`; one per page                                                                 | Verified                   |
| Draft legal pages `noindex`, and absent from the sitemap                                                          | Verified                   |
| Submit the sitemap to Google Search Console and Bing                                                              | Not done: needs the domain |
| Redirect the `www`/apex twin to `SITE_URL`                                                                        | Not done: needs the domain |
| Keep the host's preview address out of search (its own password, or no public preview)                            | Not done: needs the host   |

On the live site, before announcing it:

- [ ] Every page in the sitemap answers 200 over HTTP/2, and http redirects to https.
- [ ] Response headers match section 9; an outside header checker agrees.
- [ ] One approved test enquiry: the reference appears, `list` shows it, the email arrives, Reply works. Mark it `archived`.
- [ ] Register, confirm, reset and sign out with an approved test address, **or** decide that accounts and the shop are hidden at launch.
- [ ] Stop the API once: studio pages still answer, the contact form says nothing was stored (503), and the alert arrives.
- [ ] Run each job once by hand, and see it succeed in the scheduler's log.
- [ ] Lighthouse on the live address, and one real phone.
- [ ] A keyboard and a screen-reader pass on `/` and `/contact`.
- [ ] A backup exists and has been restored once.
- [ ] `npm run business:checklist --workspace Frontend` reports nothing that the studio has not knowingly deferred.

**Rolling back:** redeploy the previous version. The migrations only add, so the previous version runs on the newer schema; leave the database as it is.

### Image caching

Files under `/images/` have no version in their names and are sent with `max-age=0`, so a returning visitor's browser asks again for each. Add an edge rule of about a day (`public, max-age=86400`) on `/images/*`. Do not mark them immutable. Files under `/assets/` are versioned and already cached for a year.

## 11. Outstanding decisions

From `npm run business:checklist --workspace Frontend`: **17 facts to supply, 9 drafts to approve.** Nothing missing is shown or invented on the site.

**Required before launch**

- **Identity:** the studio's real name, short name and wordmark (the footer calls them placeholders); approval of the description and tagline.
- **Legal:** the registered name of the business; any registration that must be published; a contact for privacy requests; how long enquiries are kept; governing law; review and approval of `/privacy`, `/terms` and `/cookies` by the studio and its adviser. Two points for the adviser: the email provider stores data in the US, and the host may record visitors' addresses, which the draft notice does not yet mention.
- **Contact:** a public email address; the cities or regions served.
- **Copy:** approval of the services, philosophy, process and introduction.
- **Portfolio:** whether to launch with concept studies only, or wait for a completed project (with its photographs, the photographer's written permission and the client's approval).
- **Shop and accounts:** whether they stay visible at launch. There are no real products and no checkout.
- **Providers:** domain; hosting; email; who pays; who receives alerts and enquiries.

**Optional:** logo, phone, address, social profiles, a promised reply time, founders, team.

## 12. Performance

Production build on this machine; not a live host, a real phone or real visitors.

| Transport                                        | Homepage, mobile                    | Meaning                                                                                                 |
| ------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Local server, HTTP/1.1, simulated throttling     | 91–92, FCP 2.1–2.3 s, LCP 3.0–3.2 s | `react-router-serve` speaks HTTP/1.1 only: six connections share 27 requests. A limit of the local test |
| Local HTTP/2 and TLS proxy, simulated throttling | 98, FCP 1.7 s, LCP 2.3 s (3 runs)   | Closest to a real host                                                                                  |
| Local HTTP/2 and TLS proxy, applied throttling   | 96, LCP 2.6 s                       | The test proxy does not prioritise the hero over other files                                            |
| Desktop                                          | 100, LCP 0.4 s                      |                                                                                                         |

Other pages over HTTP/2: `/projects` 98, a project 98, `/expertise` 99, `/contact` 98, `/privacy` 99, with LCP 2.0–2.3 s. Accessibility and best practices 100; SEO 100 except `/privacy`, which is `noindex` on purpose. CLS 0 and TBT 0 ms everywhere.

Genuine remaining risks: the host must serve HTTP/2; images need the edge rule above; free tiers start cold; distance from Singapore to visitors in India adds time to the first byte; INP and real devices are unmeasured. No animation or font preload was removed to improve a score.
