import { describe, expect, it } from "vitest";

import {
  DEMO_CATEGORIES,
  DEMO_COLLECTIONS,
  DEMO_PIECES,
  imageKeys,
  openingOrder,
  variantsOf,
} from "../scripts/demo-catalog.ts";
import { DEMO_DATABASE, DEMO_SITE, demoEnvironment } from "../scripts/demo.ts";
import { developmentTarget } from "../scripts/seed-demo-catalog.ts";

const LOCAL = "postgresql://someone:secret@127.0.0.1:5433/carpet_commerce_dev";

describe("demonstration environment", () => {
  it("replaces the database, port, origins and email, whatever the caller had", () => {
    const env = demoEnvironment({
      DATABASE_URL: LOCAL,
      MIGRATION_DATABASE_URL: LOCAL,
      PORT: "3001",
      MAIL_TRANSPORT: "resend",
      RESEND_API_KEY: "re_key",
      STUDIO_NOTIFICATION_EMAIL: "studio@example.in",
      ALLOWED_ORIGINS: "http://localhost:5173",
    });
    expect(new URL(env.DATABASE_URL).pathname).toBe(`/${DEMO_DATABASE}`);
    expect(new URL(env.MIGRATION_DATABASE_URL).pathname).toBe(`/${DEMO_DATABASE}`);
    expect(JSON.stringify(env)).not.toContain("carpet_commerce_dev");
    expect(env).toMatchObject({
      PORT: "3101",
      PUBLIC_SITE_URL: DEMO_SITE,
      ALLOWED_ORIGINS: DEMO_SITE,
      // Nothing that could send a real email survives.
      MAIL_TRANSPORT: "outbox",
      RESEND_API_KEY: "",
      STUDIO_NOTIFICATION_EMAIL: "",
    });
  });

  it("gives the operator commands a connection even when Backend/.env leaves it empty", () => {
    const env = demoEnvironment({ DATABASE_URL: LOCAL, MIGRATION_DATABASE_URL: "" });
    expect(env.MIGRATION_DATABASE_URL).toBe(env.DATABASE_URL);
  });

  it.each([
    ["production", { DATABASE_URL: LOCAL, NODE_ENV: "production" }, /production/],
    ["another machine", { DATABASE_URL: "postgresql://a:b@db.example.com/x" }, /local only/],
    [
      "another machine for migrations",
      { DATABASE_URL: LOCAL, MIGRATION_DATABASE_URL: "postgresql://a:b@db.example.com/x" },
      /local only/,
    ],
    ["no database", {}, /DATABASE_URL is not set/],
  ])("refuses %s, without repeating a password", (_, env, message) => {
    expect(() => demoEnvironment(env)).toThrow(message);
    expect(() => demoEnvironment(env)).not.toThrow(/secret/);
  });
});

describe("demonstration catalogue", () => {
  const variants = DEMO_PIECES.flatMap((piece) =>
    variantsOf(piece).map((variant) => ({ piece, ...variant })),
  );

  it("has 48 pieces across all six categories, each uniquely named as a demonstration", () => {
    expect(DEMO_PIECES).toHaveLength(48);
    for (const category of Object.keys(DEMO_CATEGORIES)) {
      expect(
        DEMO_PIECES.filter((piece) => piece.category === category).length,
        category,
      ).toBeGreaterThanOrEqual(6);
    }
    expect(new Set(DEMO_PIECES.map((piece) => piece.slug)).size).toBe(48);
    for (const piece of DEMO_PIECES) expect(piece.slug).toMatch(/^demo-[a-z0-9-]+$/);
    expect(new Set(variants.map((variant) => variant.sku)).size).toBe(variants.length);
    for (const variant of variants) expect(variant.sku).toMatch(/^DEMO-[A-Z0-9]+(-[A-Z0-9]+)*$/);
  });

  it("shows every stock situation a customer can meet", () => {
    const onSale = variants.filter((variant) => !variant.paused);
    expect(onSale.some((variant) => variant.onHand > 3)).toBe(true);
    expect(onSale.some((variant) => variant.onHand > 0 && variant.onHand <= 3)).toBe(true);
    expect(onSale.some((variant) => variant.onHand === 0)).toBe(true);
    expect(variants.some((variant) => variant.paused)).toBe(true);
    // Sold out entirely, and one of a kind.
    expect(
      DEMO_PIECES.some((piece) => variantsOf(piece).every((variant) => variant.onHand === 0)),
    ).toBe(true);
    for (const piece of DEMO_PIECES.filter((item) => item.type === "one_of_a_kind")) {
      expect(variantsOf(piece).map((variant) => variant.onHand)).toEqual([1]);
    }
  });

  it("claims no maker, material, origin or certificate", () => {
    for (const piece of DEMO_PIECES) {
      expect(`${piece.name} ${piece.description}`, piece.slug).not.toMatch(
        /\b(wool|silk|linen|cotton|jute|marble|travertine|oak|walnut|brass|bronze|ceramic|leather|handmade|hand-?knotted|handwoven|artisan|made in|certified|sustainable|designer|by the)\b/i,
      );
    }
  });

  it("opens the shop with one piece of each category", () => {
    const order = openingOrder();
    expect(order).toHaveLength(48);
    expect(new Set(order.slice(0, 6).map((piece) => piece.category)).size).toBe(6);
  });

  it("opens each collection with a piece of its own", () => {
    const collections = Object.entries(DEMO_COLLECTIONS);
    expect(new Set(collections.map(([, collection]) => collection.lead)).size).toBe(4);
    for (const [key, collection] of collections) {
      const lead = DEMO_PIECES.find((piece) => piece.slug === collection.lead);
      expect(lead?.collections, collection.slug).toContain(key);
    }
  });

  it("names its images by piece and colour", () => {
    expect(imageKeys("demo-marl-sofa", "oat")).toEqual([
      "demo/pieces/marl-sofa-oat.jpg",
      "demo/pieces/marl-sofa-oat-detail.jpg",
    ]);
  });
});

describe("adding it to the development database", () => {
  it("accepts the local development database, or a disposable one", () => {
    expect(developmentTarget({ DATABASE_URL: LOCAL }).database).toBe("carpet_commerce_dev");
    expect(
      developmentTarget({
        DATABASE_URL: "postgresql://a:b@localhost:5433/carpet_commerce_test_1796301318_abc123_demo",
        MIGRATION_DATABASE_URL: "",
      }).database,
    ).toBe("carpet_commerce_test_1796301318_abc123_demo");
  });

  it.each([
    ["production", { DATABASE_URL: LOCAL, NODE_ENV: "production" }, /production/],
    [
      "another machine",
      { DATABASE_URL: "postgresql://someone:secret@db.example.com/carpet_commerce_dev" },
      /only the local carpet_commerce_dev/,
    ],
    [
      "another database",
      { DATABASE_URL: "postgresql://someone:secret@127.0.0.1:5433/carpet_commerce_live" },
      /only the local carpet_commerce_dev/,
    ],
    [
      "another database named for migrations",
      {
        DATABASE_URL: LOCAL,
        MIGRATION_DATABASE_URL: "postgresql://someone:secret@127.0.0.1:5433/shop",
      },
      /Refusing "shop"/,
    ],
    ["no database", {}, /DATABASE_URL is not set/],
  ])("refuses %s, without repeating a password", (_, env, message) => {
    expect(() => developmentTarget(env)).toThrow(message);
    expect(() => developmentTarget(env)).not.toThrow(/secret/);
  });
});
