import { Router, type RequestHandler } from "express";

import { AppError } from "../lib/errors.ts";
import { createCartRouter, type CartHttpOptions } from "../modules/cart/cart.router.ts";
import type { CartService } from "../modules/cart/cart.service.ts";
import { createCatalogRouter } from "../modules/catalog/catalog.router.ts";
import type { CatalogService } from "../modules/catalog/catalog.service.ts";
import { createEnquiryRouter, type EnquiryHttpOptions } from "../modules/enquiry/enquiry.router.ts";
import type { EnquiryService } from "../modules/enquiry/enquiry.service.ts";
import { createHealthRouter, type HealthDependencies } from "../modules/health/health.router.ts";
import {
  createIdentityRouter,
  type IdentityHttpOptions,
} from "../modules/identity/identity.router.ts";
import type { IdentityService } from "../modules/identity/identity.service.ts";
import { createSearchRouter } from "../modules/search/search.router.ts";
import type { SearchService } from "../modules/search/search.service.ts";

export interface V1Dependencies extends HealthDependencies {
  /** Omitted when no database is configured; catalogue routes then answer 503. */
  catalog?: CatalogService;
  /** Product discovery. Omitted when no database is configured; `/search` then answers 503. */
  search?: SearchService;
  /** Customer accounts. Omitted when no database is configured; `/auth` and `/account` then answer 503. */
  identity?: { service: IdentityService; http: IdentityHttpOptions };
  /** The shopping bag. Needs `identity` to recognise signed-in customers; `/cart` answers 503 without either. */
  cart?: { service: CartService; http: CartHttpOptions };
  /** Project enquiries from the studio's contact page. Omitted without a database; `/enquiries` then answers 503. */
  enquiries?: { service: EnquiryService; http: EnquiryHttpOptions };
}

/** Everything served under `/api/v1`. Each module mounts its own router here. */
export function createV1Router(deps: V1Dependencies): Router {
  const router = Router();
  router.use("/health", createHealthRouter(deps));

  const unavailable: RequestHandler = (_req, _res, next) => {
    next(new AppError(503, "SERVICE_UNAVAILABLE", "The service is temporarily unavailable."));
  };

  if (deps.catalog === undefined) router.use(["/products", "/collections"], unavailable);
  else router.use(createCatalogRouter(deps.catalog));

  if (deps.search === undefined) router.use("/search", unavailable);
  else router.use(createSearchRouter(deps.search));

  if (deps.identity === undefined) router.use(["/auth", "/account"], unavailable);
  else router.use(createIdentityRouter(deps.identity.service, deps.identity.http));

  if (deps.cart === undefined || deps.identity === undefined) router.use("/cart", unavailable);
  else router.use(createCartRouter(deps.cart.service, deps.identity.service, deps.cart.http));

  if (deps.enquiries === undefined) router.use("/enquiries", unavailable);
  else router.use(createEnquiryRouter(deps.enquiries.service, deps.enquiries.http));

  return router;
}
