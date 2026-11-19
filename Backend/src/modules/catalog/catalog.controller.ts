import type { RequestHandler } from "express";

import {
  noQuerySchema,
  pageQuerySchema,
  parseRequest,
  slugParamsSchema,
} from "./catalog.schemas.ts";
import type { CatalogService } from "./catalog.service.ts";

export interface CatalogController {
  listProducts: RequestHandler;
  getProduct: RequestHandler;
  listCollections: RequestHandler;
  getCollection: RequestHandler;
}

/**
 * HTTP only: validate the request, call the service, send the result.
 * Rejected promises reach the central error handler through Express 5.
 */
export function createCatalogController(service: CatalogService): CatalogController {
  return {
    async listProducts(req, res) {
      const query = parseRequest(pageQuerySchema, req.query);
      res.json(await service.listProducts(query));
    },

    async getProduct(req, res) {
      const { slug } = parseRequest(slugParamsSchema, req.params);
      parseRequest(noQuerySchema, req.query);
      res.json(await service.getProduct(slug));
    },

    async listCollections(req, res) {
      const query = parseRequest(pageQuerySchema, req.query);
      res.json(await service.listCollections(query));
    },

    async getCollection(req, res) {
      const { slug } = parseRequest(slugParamsSchema, req.params);
      const query = parseRequest(pageQuerySchema, req.query);
      res.json(await service.getCollection(slug, query));
    },
  };
}
