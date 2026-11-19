import { Router, type RequestHandler } from "express";

import { parseRequest } from "../catalog/catalog.schemas.ts";
import { searchQuerySchema, suggestionQuerySchema } from "./search.schemas.ts";
import type { SearchService } from "./search.service.ts";

/**
 * Read-only product discovery.
 *
 * GET /search              products matching a text query and filters, with facet counts
 * GET /search/suggestions  a few products and filters for a query still being typed
 */
export function createSearchRouter(service: SearchService): Router {
  const search: RequestHandler = async (req, res) => {
    const query = parseRequest(searchQuerySchema, req.query);
    res.json(await service.search(query));
  };

  const suggest: RequestHandler = async (req, res) => {
    const { q } = parseRequest(suggestionQuerySchema, req.query);
    res.json(await service.suggest(q));
  };

  const router = Router();
  router.get("/search", search);
  router.get("/search/suggestions", suggest);
  return router;
}
