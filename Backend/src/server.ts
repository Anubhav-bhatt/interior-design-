import { createApp } from "./app.ts";
import { ConfigError, loadConfig, type AppConfig } from "./config/env.ts";
import { createDatabase, describeDatabaseError, type PostgresDatabase } from "./db/database.ts";
import { createCartRepository } from "./db/repositories/cart.repository.ts";
import { createCatalogRepository } from "./db/repositories/catalog.repository.ts";
import { createEnquiryRepository } from "./db/repositories/enquiry.repository.ts";
import { createIdentityRepository } from "./db/repositories/identity.repository.ts";
import { createSearchRepository } from "./db/repositories/search.repository.ts";
import { isOverPrivileged } from "./db/roles.ts";
import { createLogger } from "./lib/logger.ts";
import { createDisabledMailer, createOutboxMailer } from "./lib/mailer.ts";
import { cartIdentityHooks } from "./modules/cart/cart.router.ts";
import { createCartService } from "./modules/cart/cart.service.ts";
import { createCatalogService } from "./modules/catalog/catalog.service.ts";
import { createEnquiryService } from "./modules/enquiry/enquiry.service.ts";
import { createIdentityService, DEFAULT_POLICY } from "./modules/identity/identity.service.ts";
import { createSearchService } from "./modules/search/search.service.ts";

function loadConfigOrExit(): AppConfig {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

const config = loadConfigOrExit();
const logger = createLogger(config.logLevel);
const database = config.database === null ? null : createDatabase(config.database, logger);

let shuttingDown = false;

const cart = database === null ? null : createCartService(createCartRepository(database.orm));

const mailer =
  config.mail.transport === "outbox"
    ? createOutboxMailer(config.mail.outboxDir)
    : createDisabledMailer();
if (config.mail.transport === "disabled") {
  logger.warn(
    "No email provider is configured: verification and password-reset emails cannot be sent",
  );
}

const app = createApp({
  logger,
  database,
  databaseRequired: config.databaseRequired,
  isShuttingDown: () => shuttingDown,
  trustProxy: config.auth.trustProxy,
  // The schema is never migrated here: run `npm run db:migrate` before starting a new version.
  ...(database === null || cart === null
    ? {}
    : {
        catalog: createCatalogService(createCatalogRepository(database.orm)),
        search: createSearchService(createSearchRepository(database.orm)),
        identity: {
          service: createIdentityService(
            createIdentityRepository(database.orm),
            mailer,
            {
              ...DEFAULT_POLICY,
              idleMs: config.auth.idleTimeoutMs,
              absoluteMs: config.auth.absoluteTimeoutMs,
              publicSiteUrl: config.auth.publicSiteUrl,
            },
            logger,
          ),
          http: {
            allowedOrigins: config.auth.allowedOrigins,
            cookieSecure: config.auth.cookieSecure,
            trustsProxy: config.auth.trustProxy > 0,
            // Signing in brings a guest's bag along; signing out clears the bag count.
            hooks: cartIdentityHooks(cart, {
              cookieSecure: config.auth.cookieSecure,
              sessionIdleMs: config.auth.idleTimeoutMs,
            }),
          },
        },
        cart: {
          service: cart,
          http: {
            allowedOrigins: config.auth.allowedOrigins,
            cookieSecure: config.auth.cookieSecure,
            sessionIdleMs: config.auth.idleTimeoutMs,
          },
        },
        enquiries: {
          // Rate limits share the identity module's PostgreSQL-backed attempt counters.
          service: createEnquiryService(
            createEnquiryRepository(database.orm),
            createIdentityRepository(database.orm),
          ),
          http: {
            allowedOrigins: config.auth.allowedOrigins,
            trustsProxy: config.auth.trustProxy > 0,
          },
        },
      }),
});

/**
 * Confirms PostgreSQL is reachable and that this process is not connected with
 * more power than a public API should have. Retried until it succeeds, so
 * starting during an outage cannot skip the privilege check.
 */
function verifyDatabase(db: PostgresDatabase): void {
  if (shuttingDown) return;
  db.check()
    .then(() => db.privileges())
    .then(
      (privileges) => {
        logger.info({ role: privileges.role }, "PostgreSQL connection verified");
        if (!isOverPrivileged(privileges)) return;

        const details = { role: privileges.role, superuser: privileges.superuser };
        if (config.env === "production") {
          logger.fatal(
            details,
            "Refusing to run: DATABASE_URL uses a role that owns the schema. Provision a runtime role with `npm run db:provision-runtime-role`.",
          );
          process.exit(1);
        }
        logger.warn(
          details,
          "DATABASE_URL uses a role that owns the schema. Production refuses to start this way; see README, 'Database roles'.",
        );
      },
      (error: unknown) => {
        logger.error({ db: describeDatabaseError(error) }, "PostgreSQL is not reachable");
        setTimeout(() => {
          verifyDatabase(db);
        }, 15_000).unref();
      },
    );
}

// Express 5 calls this callback for a failed bind as well, passing the error.
const server = app.listen(config.port, config.host, (error?: Error) => {
  if (error !== undefined) {
    logger.fatal({ err: error }, "API server failed to start");
    process.exit(1);
  }

  logger.info({ host: config.host, port: config.port, env: config.env }, "API server listening");

  // The process keeps running whether or not the database answers;
  // `/api/v1/health/ready` tells the platform whether to route traffic.
  if (database === null) {
    logger.warn("No DATABASE_URL configured; running without PostgreSQL");
  } else {
    verifyDatabase(database);
  }
});

server.on("error", (error) => {
  logger.fatal({ err: error }, "API server error");
  process.exit(1);
});

/**
 * Stops accepting connections, lets in-flight requests finish, closes the
 * database pool, then lets the process exit on its own. A timer forces the
 * exit if draining takes longer than SHUTDOWN_TIMEOUT_MS.
 */
function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Shutdown signal received; draining");

  setTimeout(() => {
    logger.error("Shutdown timed out; forcing exit");
    process.exit(1);
  }, config.shutdownTimeoutMs).unref();

  server.close((closeError) => {
    const closeDatabase = database === null ? Promise.resolve() : database.close();
    closeDatabase.then(
      () => {
        logger.info("Shutdown complete");
        process.exitCode = closeError === undefined ? 0 : 1;
      },
      (error: unknown) => {
        logger.error({ db: describeDatabaseError(error) }, "Failed to close PostgreSQL pool");
        process.exitCode = 1;
      },
    );
  });
  // Keep-alive sockets with no request in flight would otherwise hold the server open.
  server.closeIdleConnections();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

process.on("unhandledRejection", (reason) => {
  logger.fatal({ err: reason }, "Unhandled promise rejection");
  process.exit(1);
});
process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception");
  process.exit(1);
});
