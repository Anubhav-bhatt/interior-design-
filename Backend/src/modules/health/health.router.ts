import { Router } from "express";

import { describeDatabaseError, type Database } from "../../db/database.ts";

export interface HealthDependencies {
  /** `null` when no database is configured. */
  database: Database | null;
  databaseRequired: boolean;
  isShuttingDown: () => boolean;
}

type DatabaseStatus = "up" | "down" | "disabled";

export function createHealthRouter(deps: HealthDependencies): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Liveness: the process is running and can answer HTTP. No dependencies are consulted.
  router.get("/live", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Readiness: the instance can serve traffic. Fails while draining or when a
  // required dependency is unavailable.
  router.get("/ready", async (req, res) => {
    if (deps.isShuttingDown()) {
      res.status(503).json({ status: "shutting_down" });
      return;
    }

    let database: DatabaseStatus = "disabled";
    if (deps.database !== null) {
      try {
        await deps.database.check();
        database = "up";
      } catch (error) {
        database = "down";
        req.log.warn({ db: describeDatabaseError(error) }, "PostgreSQL readiness check failed");
      }
    }

    const ready = database === "up" || !deps.databaseRequired;
    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "not_ready",
      checks: { database },
    });
  });

  return router;
}
