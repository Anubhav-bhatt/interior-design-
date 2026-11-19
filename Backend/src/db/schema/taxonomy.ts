import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

import { id, SLUG_PATTERN, timestamps } from "./columns.ts";

/**
 * What a product *is* (for example Rugs › Runners). A product has at most one
 * category. Curated, overlapping groupings belong in `collections` instead.
 */
export const categories = pgTable(
  "categories",
  {
    id: id(),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "restrict",
    }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    unique("categories_slug_unique").on(t.slug),
    check(
      "categories_slug_format",
      sql`${t.slug} ~ ${sql.raw(`'${SLUG_PATTERN}'`)} AND char_length(${t.slug}) <= 120`,
    ),
    check("categories_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 120`),
    check("categories_not_own_parent", sql`${t.parentId} IS NULL OR ${t.parentId} <> ${t.id}`),
    check("categories_position_nonnegative", sql`${t.position} >= 0`),
  ],
);

/** Controlled vocabulary of fibres (wool, silk, jute, …) shared by all products. */
export const materials = pgTable(
  "materials",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("materials_slug_unique").on(t.slug),
    check(
      "materials_slug_format",
      sql`${t.slug} ~ ${sql.raw(`'${SLUG_PATTERN}'`)} AND char_length(${t.slug}) <= 60`,
    ),
    check("materials_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
  ],
);
