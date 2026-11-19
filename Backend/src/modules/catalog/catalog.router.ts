import { Router } from "express";

import { createCatalogController } from "./catalog.controller.ts";
import type { CatalogService } from "./catalog.service.ts";

/** Read-only public catalogue. There are no write routes in this module. */
export function createCatalogRouter(service: CatalogService): Router {
  const controller = createCatalogController(service);
  const router = Router();

  router.get("/products", controller.listProducts);
  router.get("/products/:slug", controller.getProduct);
  router.get("/collections", controller.listCollections);
  router.get("/collections/:slug", controller.getCollection);

  return router;
}
