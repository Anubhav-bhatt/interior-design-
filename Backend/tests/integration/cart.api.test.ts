import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCartRepository } from "../../src/db/repositories/cart.repository.ts";
import { sha256Hex } from "../../src/modules/identity/secrets.ts";
import {
  createCatalogApp,
  openTestDatabase,
  serve,
  TEST_ORIGIN,
  type RunningApp,
  type TestDatabase,
} from "../support/integration.ts";
import { seedSyntheticCatalog } from "../support/synthetic-catalog.ts";

interface Money {
  currency: string;
  amountPaise: number;
}
interface Line {
  id: string;
  sku: string;
  product: { name: string; slug: string; productType: string };
  color: string;
  size: { shape: string; widthMm: number; lengthMm: number };
  images: { assetKey: string; alt: string }[];
  quantity: number;
  maxQuantity: number;
  unitPrice: Money;
  lineTotal: Money | null;
  status: string;
  issue: string | null;
  previousUnitPrice: Money | null;
}
interface Cart {
  lines: Line[];
  count: number;
  subtotal: Money;
  hasIssues: boolean;
}
interface Reply {
  status: number;
  cart: Cart;
  error: { code: string; message: string } | undefined;
  setCookies: string[];
  headers: Headers;
  text: string;
}

const PASSWORD = "quiet-linen-harbour-42";
const SMALL = "SYN-PLAIN-CHALK-120X180"; // ₹48,000, 4 in stock
const LARGE = "SYN-PLAIN-CHALK-200X300"; // ₹1,25,000, 2 in stock
const MOSS = "SYN-STUDY-MOSS-160X230"; // ₹96,000, 3 in stock
const CLAY = "SYN-STUDY-CLAY-160X230"; // ₹96,000, 3 in stock
const UNIQUE = "SYN-OOAK-0001"; // one of a kind, 1 in stock
const SMALL_PRICE = 4_800_000;
const MOSS_PRICE = 9_600_000;

describe("cart API", () => {
  let db: TestDatabase;
  let app: RunningApp;
  let api: string;
  let counter = 0;

  /**
   * One browser as the storefront relays it: it keeps the cookies the API
   * sets and sends them back, and claims the storefront's origin.
   */
  class Browser {
    readonly jar = new Map<string, string>();

    async call(
      method: string,
      path: string,
      {
        body,
        origin = TEST_ORIGIN,
        headers = {},
      }: { body?: unknown; origin?: string | null; headers?: Record<string, string> } = {},
    ): Promise<Reply> {
      const cookie = [...this.jar].map(([name, value]) => `${name}=${value}`).join("; ");
      const response = await fetch(`${api}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(origin === null ? {} : { origin }),
          ...(cookie === "" ? {} : { cookie }),
          ...headers,
        },
        ...(body === undefined
          ? {}
          : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      });
      const text = await response.text();
      const setCookies = response.headers.getSetCookie();
      for (const line of setCookies) {
        const [pair = ""] = line.split(";");
        const name = pair.slice(0, pair.indexOf("="));
        const value = pair.slice(pair.indexOf("=") + 1);
        if (line.includes("Max-Age=0")) this.jar.delete(name);
        else this.jar.set(name, value);
      }
      const parsed = (text === "" ? {} : JSON.parse(text)) as {
        data?: Cart;
        error?: Reply["error"];
      };
      return {
        status: response.status,
        cart: parsed.data ?? {
          lines: [],
          count: -1,
          subtotal: { currency: "", amountPaise: -1 },
          hasIssues: false,
        },
        error: parsed.error,
        setCookies,
        headers: response.headers,
        text,
      };
    }

    cart(): Promise<Reply> {
      return this.call("GET", "/cart");
    }
    add(sku: string, quantity = 1, requestKey?: string): Promise<Reply> {
      return this.call("POST", "/cart/items", {
        body: { sku, quantity, ...(requestKey === undefined ? {} : { requestKey }) },
      });
    }
    setQuantity(itemId: string, quantity: number): Promise<Reply> {
      return this.call("PATCH", `/cart/items/${itemId}`, { body: { quantity } });
    }
    remove(itemId: string): Promise<Reply> {
      return this.call("DELETE", `/cart/items/${itemId}`);
    }
    async register(email = freshEmail()): Promise<string> {
      const reply = await this.call("POST", "/auth/register", {
        body: { email, password: PASSWORD },
      });
      expect(reply.status, reply.text).toBe(201);
      return email;
    }
    signIn(email: string, password = PASSWORD): Promise<Reply> {
      return this.call("POST", "/auth/login", { body: { email, password } });
    }
    async signOut(): Promise<Reply> {
      const reply = await this.call("POST", "/auth/logout", { body: {} });
      expect(reply.status, reply.text).toBe(204);
      return reply;
    }
  }

  const freshEmail = (): string => `bag.${Date.now()}.${counter++}@example.in`;
  const line = (cart: Cart, sku: string): Line => {
    const found = cart.lines.find((item) => item.sku === sku);
    if (found === undefined)
      throw new Error(`No ${sku} in ${JSON.stringify(cart.lines.map((l) => l.sku))}`);
    return found;
  };
  const quantities = (cart: Cart): Record<string, number> =>
    Object.fromEntries(cart.lines.map((item) => [item.sku, item.quantity]));
  const rows = async <T extends Record<string, unknown>>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> => (await db.admin.query(text, values)).rows as T[];
  const inventory = () =>
    rows(
      `SELECT v.sku, i.on_hand, i.reserved, i.updated_at FROM inventory_levels i
       JOIN product_variants v ON v.id = i.variant_id ORDER BY v.sku`,
    );
  const setStock = (sku: string, onHand: number) =>
    db.admin.query(
      `UPDATE inventory_levels SET on_hand = $2 WHERE variant_id = (SELECT id FROM product_variants WHERE sku = $1)`,
      [sku, onHand],
    );

  beforeAll(async () => {
    db = await openTestDatabase("cart");
    await seedSyntheticCatalog(db.database.orm);
    app = await serve(createCatalogApp(db.database));
    api = `${app.baseUrl}/api/v1`;
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  describe("a guest's bag", () => {
    it("is empty, creates nothing, and is never cached before anything is added", async () => {
      const before = await rows("SELECT count(*)::int AS n FROM carts");
      const browser = new Browser();
      const reply = await browser.cart();

      expect(reply.status).toBe(200);
      expect(reply.cart).toEqual({
        lines: [],
        count: 0,
        subtotal: { currency: "INR", amountPaise: 0 },
        hasIssues: false,
      });
      expect(reply.headers.get("cache-control")).toBe("no-store");
      expect(browser.jar.has("cc_cart")).toBe(false);
      expect(browser.jar.get("cc_bag")).toBe("0");
      expect(await rows("SELECT count(*)::int AS n FROM carts")).toEqual(before);
    });

    it("starts with the first piece, behind an opaque HttpOnly cookie stored only as a hash", async () => {
      const browser = new Browser();
      const reply = await browser.add(SMALL, 2);

      expect(reply.status, reply.text).toBe(200);
      const cookie = reply.setCookies.find((value) => value.startsWith("cc_cart="));
      expect(cookie).toMatch(
        /^cc_cart=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=5184000$/,
      );
      expect(reply.setCookies.find((value) => value.startsWith("cc_bag="))).toMatch(
        /^cc_bag=2; Path=\/; HttpOnly; SameSite=Lax; Max-Age=5184000$/,
      );

      const token = browser.jar.get("cc_cart") ?? "";
      const stored = await rows<{
        guest_token_hash: string;
        customer_id: string | null;
        days: number;
      }>(
        `SELECT guest_token_hash, customer_id,
                round(extract(epoch FROM expires_at - now()) / 86400)::int AS days
         FROM carts WHERE guest_token_hash = $1`,
        [sha256Hex(token)],
      );
      expect(stored).toEqual([{ guest_token_hash: sha256Hex(token), customer_id: null, days: 60 }]);
      const everything = JSON.stringify(await rows("SELECT * FROM carts"));
      expect(everything).not.toContain(token);

      expect(reply.cart.count).toBe(2);
      expect(reply.cart.subtotal).toEqual({ currency: "INR", amountPaise: 2 * SMALL_PRICE });
      expect(line(reply.cart, SMALL)).toMatchObject({
        sku: SMALL,
        product: {
          name: "Synthetic Plain Weave (test fixture)",
          slug: "synthetic-plain-weave",
          productType: "standard",
        },
        color: "Chalk",
        size: { shape: "rectangle", widthMm: 1200, lengthMm: 1800 },
        images: [{ assetKey: "synthetic/synthetic-plain-weave/front.jpg" }],
        quantity: 2,
        maxQuantity: 4,
        unitPrice: { currency: "INR", amountPaise: SMALL_PRICE },
        lineTotal: { currency: "INR", amountPaise: 2 * SMALL_PRICE },
        status: "available",
        issue: null,
        previousUnitPrice: null,
      });
    });

    it("persists across requests, and supports changing and removing lines", async () => {
      const browser = new Browser();
      await browser.add(SMALL, 1);
      await browser.add(MOSS, 1);
      const again = await browser.add(SMALL, 2);
      expect(quantities(again.cart)).toEqual({ [SMALL]: 3, [MOSS]: 1 });
      expect(again.cart.lines.map((item) => item.sku)).toEqual([SMALL, MOSS]);

      const reloaded = await browser.cart();
      expect(quantities(reloaded.cart)).toEqual({ [SMALL]: 3, [MOSS]: 1 });
      expect(reloaded.cart.subtotal.amountPaise).toBe(3 * SMALL_PRICE + MOSS_PRICE);
      // The colour's own photograph first, then the product's, so the storefront can fall back
      // when a file is missing. Another colour's photograph and the video are never offered.
      expect(line(reloaded.cart, MOSS).images.map((image) => image.assetKey)).toEqual([
        "synthetic/synthetic-colour-study/moss.jpg",
        "synthetic/synthetic-colour-study/front.jpg",
        "synthetic/synthetic-colour-study/detail.jpg",
      ]);
      const lowered = await browser.setQuantity(line(reloaded.cart, SMALL).id, 1);
      expect(lowered.status).toBe(200);
      expect(lowered.cart.count).toBe(2);
      expect(lowered.cart.subtotal.amountPaise).toBe(SMALL_PRICE + MOSS_PRICE);
      expect(browser.jar.get("cc_bag")).toBe("2");

      const removed = await browser.remove(line(reloaded.cart, SMALL).id);
      expect(removed.status).toBe(200);
      expect(quantities(removed.cart)).toEqual({ [MOSS]: 1 });
      // Removing a line that is already gone leaves the bag as asked.
      const repeated = await browser.remove(line(reloaded.cart, SMALL).id);
      expect(repeated.status).toBe(200);
      expect(quantities(repeated.cart)).toEqual({ [MOSS]: 1 });

      const emptied = await browser.remove(line(reloaded.cart, MOSS).id);
      expect(emptied.cart).toMatchObject({ lines: [], count: 0, subtotal: { amountPaise: 0 } });
      expect(browser.jar.get("cc_bag")).toBe("0");
    });

    it("cannot be reached with someone else's cookie value, a guess, or a malformed token", async () => {
      const owner = new Browser();
      await owner.add(SMALL, 1);

      for (const value of [
        "A".repeat(43),
        "1",
        "../../etc/passwd",
        sha256Hex(owner.jar.get("cc_cart") ?? ""),
      ]) {
        const stranger = new Browser();
        stranger.jar.set("cc_cart", value);
        const reply = await stranger.cart();
        expect(reply.status).toBe(200);
        expect(reply.cart.lines).toEqual([]);
      }
    });

    it("expires 60 days after its last change, and a new bag starts with a new cookie", async () => {
      const browser = new Browser();
      await browser.add(SMALL, 1);
      const first = browser.jar.get("cc_cart") ?? "";
      await db.admin.query(
        `UPDATE carts SET expires_at = now() - interval '1 minute' WHERE guest_token_hash = $1`,
        [sha256Hex(first)],
      );

      expect((await browser.cart()).cart.lines).toEqual([]);
      const reply = await browser.add(MOSS, 1);
      expect(reply.status).toBe(200);
      expect(quantities(reply.cart)).toEqual({ [MOSS]: 1 });
      expect(browser.jar.get("cc_cart")).not.toBe(first);

      const customer = new Browser();
      await customer.register();
      await customer.add(SMALL, 1);
      const before = await rows<{ n: number }>(
        "SELECT count(*)::int AS n FROM carts WHERE customer_id IS NOT NULL",
      );

      expect(
        await createCartRepository(db.database.orm).deleteExpiredGuestCarts(),
      ).toBeGreaterThanOrEqual(1);
      expect(
        await rows("SELECT 1 FROM carts WHERE guest_token_hash = $1", [sha256Hex(first)]),
      ).toEqual([]);
      // Customers' bags do not expire, and the live guest bag is untouched.
      expect(
        await rows("SELECT count(*)::int AS n FROM carts WHERE customer_id IS NOT NULL"),
      ).toEqual(before);
      expect(quantities((await browser.cart()).cart)).toEqual({ [MOSS]: 1 });
    });
  });

  describe("prices and stock", () => {
    it("ignores and rejects anything the client says about price", async () => {
      const browser = new Browser();
      for (const extra of [
        { pricePaise: 1 },
        { unitPrice: { amountPaise: 1 } },
        { cartId: "x" },
        { customerId: "x" },
      ]) {
        const reply = await browser.call("POST", "/cart/items", {
          body: { sku: SMALL, quantity: 1, ...extra },
        });
        expect(reply.status).toBe(400);
        expect(reply.error?.code).toBe("VALIDATION_ERROR");
      }
      expect(browser.jar.has("cc_cart")).toBe(false);

      const added = await browser.add(SMALL, 1);
      const id = line(added.cart, SMALL).id;
      const patched = await browser.call("PATCH", `/cart/items/${id}`, {
        body: { quantity: 1, unitPricePaise: 1 },
      });
      expect(patched.status).toBe(400);
      expect((await browser.cart()).cart.subtotal.amountPaise).toBe(SMALL_PRICE);
    });

    it("never lets a line exceed what is in stock", async () => {
      const browser = new Browser();
      expect((await browser.add(LARGE, 2)).status).toBe(200);

      const over = await browser.add(LARGE, 1);
      expect(over.status).toBe(409);
      expect(over.error).toMatchObject({
        code: "QUANTITY_UNAVAILABLE",
        message: "Your bag already holds all 2 available.",
      });

      const tooMany = await new Browser().add(LARGE, 3);
      expect(tooMany.status).toBe(409);
      expect(tooMany.error?.message).toBe("Only 2 available.");

      const cart = (await browser.cart()).cart;
      expect(quantities(cart)).toEqual({ [LARGE]: 2 });
      const raised = await browser.setQuantity(line(cart, LARGE).id, 3);
      expect(raised.status).toBe(409);
      expect(raised.error?.code).toBe("QUANTITY_UNAVAILABLE");
      expect(quantities((await browser.cart()).cart)).toEqual({ [LARGE]: 2 });
    });

    it("holds a one-of-a-kind piece once only", async () => {
      const browser = new Browser();
      expect((await browser.add(UNIQUE, 2)).status).toBe(409);
      expect(browser.jar.has("cc_cart")).toBe(false);

      const added = await browser.add(UNIQUE, 1);
      expect(added.status).toBe(200);
      expect(line(added.cart, UNIQUE)).toMatchObject({
        quantity: 1,
        maxQuantity: 1,
        product: { productType: "one_of_a_kind" },
        lineTotal: { amountPaise: 42_500_000 },
      });
      const again = await browser.add(UNIQUE, 1);
      expect(again.status).toBe(409);
      expect(again.error?.message).toBe("Your bag already holds all 1 available.");
      expect((await browser.setQuantity(line(added.cart, UNIQUE).id, 2)).status).toBe(409);
      expect(quantities((await browser.cart()).cart)).toEqual({ [UNIQUE]: 1 });
    });

    it.each([
      ["SYN-PLAIN-CHALK-160X230", 409, "SOLD_OUT"], // published, active, none on hand
      ["SYN-SOLD-ASH-200R", 409, "SOLD_OUT"], // no inventory row at all
      ["SYN-RUNNER-OAT-080X300", 409, "VARIANT_UNAVAILABLE"], // paused, although in stock
      ["SYN-SOLD-ASH-240X340", 409, "VARIANT_UNAVAILABLE"],
      ["SYN-STUDY-INDIGO-160X230", 404, "VARIANT_NOT_FOUND"], // draft colour of a public product
      ["SYN-HIDDEN-0001", 404, "VARIANT_NOT_FOUND"], // draft product
      ["SYN-HIDDEN-0002", 404, "VARIANT_NOT_FOUND"], // archived product
      ["SYN-NOT-A-REAL-SKU", 404, "VARIANT_NOT_FOUND"],
    ])("refuses %s with %i %s and creates no bag", async (sku, status, code) => {
      const browser = new Browser();
      const reply = await browser.add(sku, 1);
      expect(reply.status).toBe(status);
      expect(reply.error?.code).toBe(code);
      expect(browser.jar.has("cc_cart")).toBe(false);
      expect(reply.text).not.toMatch(/draft|archived|paused|on_hand/i);
    });

    it("shows a line that can no longer be bought, without charging for it", async () => {
      const browser = new Browser();
      await browser.add(CLAY, 2);
      await browser.add(SMALL, 1);
      const clayId = line((await browser.cart()).cart, CLAY).id;

      try {
        // Stock fell below the quantity held: only what can be sold is counted.
        await setStock(CLAY, 1);
        let cart = (await browser.cart()).cart;
        expect(line(cart, CLAY)).toMatchObject({
          quantity: 2,
          maxQuantity: 1,
          status: "available",
          issue: "exceeds_stock",
          lineTotal: { amountPaise: MOSS_PRICE },
        });
        expect(cart.subtotal.amountPaise).toBe(MOSS_PRICE + SMALL_PRICE);
        expect(cart.hasIssues).toBe(true);
        expect((await browser.setQuantity(clayId, 3)).status).toBe(409);
        expect((await browser.setQuantity(clayId, 1)).cart.hasIssues).toBe(false);

        // Sold out entirely.
        await setStock(CLAY, 0);
        cart = (await browser.cart()).cart;
        expect(line(cart, CLAY)).toMatchObject({
          status: "sold_out",
          issue: "sold_out",
          lineTotal: null,
          maxQuantity: 0,
        });
        expect(cart.subtotal.amountPaise).toBe(SMALL_PRICE);
        expect(cart.count).toBe(2);
        await setStock(CLAY, 3);

        // Withdrawn from sale.
        await db.admin.query(`UPDATE product_variants SET sales_status = 'paused' WHERE sku = $1`, [
          CLAY,
        ]);
        cart = (await browser.cart()).cart;
        expect(line(cart, CLAY)).toMatchObject({
          status: "unavailable",
          issue: "unavailable",
          lineTotal: null,
        });
        expect(cart.subtotal.amountPaise).toBe(SMALL_PRICE);
        expect(cart.hasIssues).toBe(true);
        await db.admin.query(`UPDATE product_variants SET sales_status = 'active' WHERE sku = $1`, [
          CLAY,
        ]);

        // Unpublished.
        await db.admin.query(`UPDATE product_variants SET status = 'draft' WHERE sku = $1`, [CLAY]);
        cart = (await browser.cart()).cart;
        expect(line(cart, CLAY)).toMatchObject({ status: "unavailable", lineTotal: null });
        // It can still be removed.
        expect(quantities((await browser.remove(clayId)).cart)).toEqual({ [SMALL]: 1 });
      } finally {
        await setStock(CLAY, 3);
        await db.admin.query(
          `UPDATE product_variants SET sales_status = 'active', status = 'published' WHERE sku = $1`,
          [CLAY],
        );
      }
    });

    it("always charges today's price, and says when it changed", async () => {
      const browser = new Browser();
      await browser.add(MOSS, 2);
      try {
        await db.admin.query(`UPDATE product_variants SET price_paise = 9000000 WHERE sku = $1`, [
          MOSS,
        ]);
        const cart = (await browser.cart()).cart;
        expect(line(cart, MOSS)).toMatchObject({
          unitPrice: { amountPaise: 9_000_000 },
          previousUnitPrice: { currency: "INR", amountPaise: MOSS_PRICE },
          lineTotal: { amountPaise: 18_000_000 },
          issue: "price_changed",
        });
        expect(cart.subtotal.amountPaise).toBe(18_000_000);
        expect(cart.hasIssues).toBe(false);
      } finally {
        await db.admin.query(`UPDATE product_variants SET price_paise = $2 WHERE sku = $1`, [
          MOSS,
          MOSS_PRICE,
        ]);
      }
    });

    it("holds at most 20 different pieces", async () => {
      await db.admin.query(
        `INSERT INTO product_variants (product_id, product_type, sku, status, color_name, color_family, shape, width_mm, length_mm, price_paise, position)
         SELECT product_id, product_type, 'SYN-EXTRA-' || g, 'published', color_name, color_family, shape, width_mm + g, length_mm, 1000000, 20 + g
         FROM product_variants, generate_series(1, 21) g WHERE sku = $1`,
        [SMALL],
      );
      await db.admin.query(
        `INSERT INTO inventory_levels (variant_id, product_type, on_hand)
         SELECT id, product_type, 5 FROM product_variants WHERE sku LIKE 'SYN-EXTRA-%'`,
      );
      try {
        const browser = new Browser();
        for (let n = 1; n <= 20; n += 1)
          expect((await browser.add(`SYN-EXTRA-${n}`, 1)).status).toBe(200);
        const full = await browser.add("SYN-EXTRA-21", 1);
        expect(full.status).toBe(409);
        expect(full.error?.code).toBe("CART_FULL");
        // A piece already in the bag can still be raised.
        const more = await browser.add("SYN-EXTRA-1", 1);
        expect(more.status).toBe(200);
        expect(more.cart.count).toBe(21);
        expect(more.cart.lines).toHaveLength(20);
      } finally {
        await db.admin.query(`DELETE FROM product_variants WHERE sku LIKE 'SYN-EXTRA-%'`);
      }
    });

    it("never changes inventory: nothing is reserved", async () => {
      const before = await inventory();
      const guest = new Browser();
      await guest.add(SMALL, 2);
      await guest.add(UNIQUE, 1);
      const cart = (await guest.add(MOSS, 3)).cart;
      await guest.setQuantity(line(cart, MOSS).id, 1);
      await guest.remove(line(cart, SMALL).id);
      await guest.add(LARGE, 5);
      await guest.register();
      await guest.add(LARGE, 2);

      expect(await inventory()).toEqual(before);
      expect(before.every((row) => row.reserved === 0)).toBe(true);
    });
  });

  describe("repeated and simultaneous requests", () => {
    it("counts a retried add once when it carries the same request key", async () => {
      const browser = new Browser();
      const first = await browser.add(SMALL, 1, "retry-key-0001");
      const retried = await browser.add(SMALL, 1, "retry-key-0001");
      expect(first.status).toBe(200);
      expect(retried.status).toBe(200);
      expect(quantities(retried.cart)).toEqual({ [SMALL]: 1 });

      // A new key is a new intention.
      expect(quantities((await browser.add(SMALL, 1, "retry-key-0002")).cart)).toEqual({
        [SMALL]: 2,
      });
    });

    it("counts a double click once even when both requests arrive together", async () => {
      const browser = new Browser();
      await browser.add(MOSS, 1);
      const replies = await Promise.all([
        browser.add(SMALL, 2, "double-click-01"),
        browser.add(SMALL, 2, "double-click-01"),
        browser.add(SMALL, 2, "double-click-01"),
      ]);
      expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200]);
      expect(quantities((await browser.cart()).cart)).toEqual({ [MOSS]: 1, [SMALL]: 2 });
    });

    it("applies simultaneous adds one after another and stops at the stock limit", async () => {
      const browser = new Browser();
      await browser.add(SMALL, 1);
      // Three in stock: two requests for two each cannot both fit.
      const replies = await Promise.all([browser.add(MOSS, 2), browser.add(MOSS, 2)]);
      expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
      expect(quantities((await browser.cart()).cart)).toEqual({ [SMALL]: 1, [MOSS]: 2 });

      const customer = new Browser();
      await customer.register();
      const both = await Promise.all([
        customer.add(SMALL, 2),
        customer.add(SMALL, 2),
        customer.add(SMALL, 2),
      ]);
      expect(both.map((reply) => reply.status).sort()).toEqual([200, 200, 409]);
      expect(quantities((await customer.cart()).cart)).toEqual({ [SMALL]: 4 });
      expect(
        await rows(
          "SELECT customer_id, count(*)::int AS n FROM carts WHERE customer_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1",
        ),
      ).toEqual([]);
    });
  });

  describe("a customer's bag", () => {
    it("belongs to the account and is there again after signing out and back in", async () => {
      const browser = new Browser();
      const email = await browser.register();
      expect(browser.jar.get("cc_bag")).toBe("0");
      const added = await browser.add(SMALL, 2);
      expect(added.status).toBe(200);
      // A customer's bag needs no cart cookie: the session identifies it.
      expect(browser.jar.has("cc_cart")).toBe(false);
      expect(
        await rows(
          `SELECT c.guest_token_hash, c.expires_at FROM carts c JOIN customers u ON u.id = c.customer_id WHERE u.email = $1`,
          [email],
        ),
      ).toEqual([{ guest_token_hash: null, expires_at: null }]);

      const out = await browser.signOut();
      expect(out.status).toBe(204);
      expect(out.setCookies.some((value) => /^cc_bag=;.*Max-Age=0/.test(value))).toBe(true);
      // Signed out, the same browser sees an empty bag, not the customer's.
      expect((await browser.cart()).cart.lines).toEqual([]);

      const elsewhere = new Browser();
      expect((await elsewhere.signIn(email)).status).toBe(200);
      expect(elsewhere.jar.get("cc_bag")).toBe("2");
      expect(quantities((await elsewhere.cart()).cart)).toEqual({ [SMALL]: 2 });
    });

    it("cannot be read or changed by another customer or a guest, even with a line's ID", async () => {
      const owner = new Browser();
      await owner.register();
      const lineId = line((await owner.add(SMALL, 2)).cart, SMALL).id;

      const other = new Browser();
      await other.register();
      const guest = new Browser();
      await guest.add(MOSS, 1);

      for (const intruder of [other, guest, new Browser()]) {
        const patched = await intruder.setQuantity(lineId, 1);
        expect(patched.status).toBe(404);
        expect(patched.error?.code).toBe("ITEM_NOT_FOUND");
        const removed = await intruder.remove(lineId);
        expect(removed.status).toBe(200);
        expect(removed.cart.lines.some((item) => item.id === lineId)).toBe(false);
      }
      expect(quantities((await other.cart()).cart)).toEqual({});
      expect(quantities((await owner.cart()).cart)).toEqual({ [SMALL]: 2 });
    });

    it("remembers a customer's bag count no longer than their session could last", async () => {
      const browser = new Browser();
      const email = await browser.register();
      // Guests: as long as their bag (60 days). Customers: the session's idle limit (7 days here).
      const week = 7 * 24 * 60 * 60;
      const added = await browser.add(SMALL, 1);
      expect(added.setCookies.find((value) => value.startsWith("cc_bag="))).toBe(
        `cc_bag=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=${week}`,
      );
      await browser.signOut();
      const signedIn = await browser.signIn(email);
      expect(signedIn.setCookies.find((value) => value.startsWith("cc_bag="))).toBe(
        `cc_bag=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=${week}`,
      );

      // A session with two days left before its absolute limit: the count is kept two days.
      await db.admin.query(
        `UPDATE customer_sessions SET expires_at = now() + interval '2 days'
         WHERE customer_id = (SELECT id FROM customers WHERE email = $1) AND revoked_at IS NULL`,
        [email],
      );
      const later = await browser.cart();
      const maxAge = Number(
        /Max-Age=(\d+)/.exec(
          later.setCookies.find((value) => value.startsWith("cc_bag=")) ?? "",
        )?.[1],
      );
      expect(maxAge).toBeGreaterThan(2 * 86_400 - 60);
      expect(maxAge).toBeLessThanOrEqual(2 * 86_400);
    });

    it("ignores a session that is not valid", async () => {
      const browser = new Browser();
      browser.jar.set("cc_session", "B".repeat(43));
      const reply = await browser.add(SMALL, 1);
      expect(reply.status).toBe(200);
      // Treated as a guest: the bag is a guest bag with its own cookie.
      expect(browser.jar.has("cc_cart")).toBe(true);
    });
  });

  describe("signing in with a guest bag", () => {
    it("moves the guest's pieces into the account, once", async () => {
      const account = new Browser();
      const email = await account.register();
      await account.add(SMALL, 1);
      await account.add(CLAY, 1);
      await account.signOut();

      const guest = new Browser();
      await guest.add(SMALL, 2);
      await guest.add(UNIQUE, 1);
      const guestToken = guest.jar.get("cc_cart") ?? "";

      // A failed sign-in changes nothing.
      expect((await guest.signIn(email, "not-the-password-1")).status).toBe(401);
      expect(guest.jar.get("cc_cart")).toBe(guestToken);
      expect(quantities((await guest.cart()).cart)).toEqual({ [SMALL]: 2, [UNIQUE]: 1 });

      const signedIn = await guest.signIn(email);
      expect(signedIn.status).toBe(200);
      expect(signedIn.setCookies.some((value) => /^cc_cart=;.*Max-Age=0/.test(value))).toBe(true);
      expect(guest.jar.has("cc_cart")).toBe(false);
      expect(guest.jar.get("cc_bag")).toBe("5");
      expect(quantities((await guest.cart()).cart)).toEqual({ [SMALL]: 3, [CLAY]: 1, [UNIQUE]: 1 });
      expect(
        await rows("SELECT 1 FROM carts WHERE guest_token_hash = $1", [sha256Hex(guestToken)]),
      ).toEqual([]);

      // Replaying the sign-in with the old guest cookie adds nothing again.
      const replay = new Browser();
      replay.jar.set("cc_cart", guestToken);
      expect((await replay.signIn(email)).status).toBe(200);
      expect(quantities((await replay.cart()).cart)).toEqual({
        [SMALL]: 3,
        [CLAY]: 1,
        [UNIQUE]: 1,
      });
    });

    it("caps merged quantities at what is in stock and keeps one-of-a-kind pieces single", async () => {
      const account = new Browser();
      const email = await account.register();
      await account.add(SMALL, 3);
      await account.add(UNIQUE, 1);
      await account.add(LARGE, 2);
      await account.signOut();

      const guest = new Browser();
      await guest.add(SMALL, 3); // 3 + 3 would be 6; four exist
      await guest.add(UNIQUE, 1); // already held
      await guest.add(LARGE, 1); // 2 + 1 would be 3; two exist
      await guest.add(MOSS, 2);

      expect((await guest.signIn(email)).status).toBe(200);
      const cart = (await guest.cart()).cart;
      expect(quantities(cart)).toEqual({ [SMALL]: 4, [UNIQUE]: 1, [LARGE]: 2, [MOSS]: 2 });
      expect(cart.hasIssues).toBe(false);
    });

    it("leaves out pieces that can no longer be bought", async () => {
      const guest = new Browser();
      await guest.add(CLAY, 1);
      await guest.add(SMALL, 1);
      try {
        await db.admin.query(`UPDATE product_variants SET sales_status = 'paused' WHERE sku = $1`, [
          CLAY,
        ]);
        await guest.register();
        expect(quantities((await guest.cart()).cart)).toEqual({ [SMALL]: 1 });
      } finally {
        await db.admin.query(`UPDATE product_variants SET sales_status = 'active' WHERE sku = $1`, [
          CLAY,
        ]);
      }
    });

    it("merges once when two sign-ins carrying the same guest bag arrive together", async () => {
      const account = new Browser();
      const email = await account.register();
      await account.add(MOSS, 1);
      await account.signOut();

      const guest = new Browser();
      await guest.add(MOSS, 1);
      await guest.add(SMALL, 1);
      const token = guest.jar.get("cc_cart") ?? "";

      const tabs = [new Browser(), new Browser(), new Browser()];
      for (const tab of tabs) tab.jar.set("cc_cart", token);
      const replies = await Promise.all(tabs.map((tab) => tab.signIn(email)));
      expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200]);

      const cart = (await tabs[0]?.cart())?.cart;
      expect(cart === undefined ? {} : quantities(cart)).toEqual({ [MOSS]: 2, [SMALL]: 1 });
      expect(
        await rows("SELECT 1 FROM carts WHERE guest_token_hash = $1", [sha256Hex(token)]),
      ).toEqual([]);
    });

    it("keeps the guest bag on registering, and folds in a guest bag found beside a live session", async () => {
      const browser = new Browser();
      await browser.add(SMALL, 1);
      await browser.register();
      expect(browser.jar.has("cc_cart")).toBe(false);
      expect(quantities((await browser.cart()).cart)).toEqual({ [SMALL]: 1 });

      // A guest bag from before, presented alongside the signed-in session.
      const stray = new Browser();
      await stray.add(MOSS, 1);
      browser.jar.set("cc_cart", stray.jar.get("cc_cart") ?? "");
      const reply = await browser.cart();
      expect(quantities(reply.cart)).toEqual({ [SMALL]: 1, [MOSS]: 1 });
      expect(browser.jar.has("cc_cart")).toBe(false);
      expect((await stray.cart()).cart.lines).toEqual([]);
    });

    it("never merges one customer's bag into another's", async () => {
      const first = new Browser();
      const firstEmail = await first.register();
      await first.add(SMALL, 1);
      const second = new Browser();
      const secondEmail = await second.register();
      await second.add(MOSS, 1);

      // The second customer signs in from the first customer's browser.
      expect((await first.signIn(secondEmail)).status).toBe(200);
      expect(quantities((await first.cart()).cart)).toEqual({ [MOSS]: 1 });

      const check = new Browser();
      await check.signIn(firstEmail);
      expect(quantities((await check.cart()).cart)).toEqual({ [SMALL]: 1 });
    });
  });

  describe("request rules", () => {
    it("refuses state-changing requests that do not come from the storefront", async () => {
      const browser = new Browser();
      const added = await browser.add(SMALL, 1);
      const id = line(added.cart, SMALL).id;
      const body = { sku: MOSS, quantity: 1 };

      const attempts: [string, string, Parameters<Browser["call"]>[2]][] = [
        ["POST", "/cart/items", { body, origin: null }],
        ["POST", "/cart/items", { body, origin: "https://evil.example" }],
        ["POST", "/cart/items", { body, headers: { "sec-fetch-site": "cross-site" } }],
        ["PATCH", `/cart/items/${id}`, { body: { quantity: 2 }, origin: "https://evil.example" }],
        ["DELETE", `/cart/items/${id}`, { origin: null }],
        ["DELETE", `/cart/items/${id}`, { origin: "null" }],
      ];
      for (const [method, path, options] of attempts) {
        const reply = await browser.call(method, path, options);
        expect(reply.status, `${method} ${path}`).toBe(403);
        expect(reply.error?.code).toBe("FORBIDDEN_ORIGIN");
      }

      // A cross-site HTML form cannot send JSON; anything else is refused.
      const form = await browser.call("POST", "/cart/items", {
        body: `sku=${MOSS}&quantity=1`,
        headers: { "content-type": "application/x-www-form-urlencoded" },
      });
      expect(form.status).toBe(415);
      const plain = await browser.call("POST", "/cart/items", {
        body: JSON.stringify(body),
        headers: { "content-type": "text/plain" },
      });
      expect(plain.status).toBe(415);

      expect(quantities((await browser.cart()).cart)).toEqual({ [SMALL]: 1 });
    });

    it.each([
      [{ sku: SMALL, quantity: 0 }],
      [{ sku: SMALL, quantity: -1 }],
      [{ sku: SMALL, quantity: 11 }],
      [{ sku: SMALL, quantity: 1.5 }],
      [{ sku: SMALL, quantity: "2" }],
      [{ sku: SMALL, quantity: 1e21 }],
      [{ sku: "syn-plain-chalk-120x180", quantity: 1 }],
      [{ sku: "SYN'; DROP TABLE carts;--", quantity: 1 }],
      [{ sku: "A".repeat(65), quantity: 1 }],
      [{ sku: ["SYN-PLAIN-CHALK-120X180"], quantity: 1 }],
      [{ quantity: 1 }],
      [{ sku: SMALL, quantity: 1, requestKey: "short" }],
      [{ sku: SMALL, quantity: 1, requestKey: "x".repeat(65) }],
      [[]],
      ["{not json"],
    ])("rejects the invalid add %j with 400", async (body) => {
      const browser = new Browser();
      const reply = await browser.call("POST", "/cart/items", { body });
      expect(reply.status).toBe(400);
      expect(browser.jar.has("cc_cart")).toBe(false);
    });

    it("rejects invalid quantities and line IDs on change and removal", async () => {
      const browser = new Browser();
      const id = line((await browser.add(SMALL, 2)).cart, SMALL).id;

      for (const quantity of [0, -3, 11, 2.5, "3", null]) {
        expect(
          (await browser.call("PATCH", `/cart/items/${id}`, { body: { quantity } })).status,
        ).toBe(400);
      }
      expect((await browser.call("PATCH", `/cart/items/${id}`, { body: {} })).status).toBe(400);

      for (const bad of [
        "1",
        "0",
        "abc",
        "00000000-0000-0000-0000-00000000000g",
        `${id}'--`,
        id.toUpperCase(),
      ]) {
        const patched = await browser.call("PATCH", `/cart/items/${encodeURIComponent(bad)}`, {
          body: { quantity: 1 },
        });
        expect(patched.status, bad).toBe(404);
        expect(
          (await browser.call("DELETE", `/cart/items/${encodeURIComponent(bad)}`)).status,
          bad,
        ).toBe(404);
      }
      // A well-formed ID that names no line.
      expect((await browser.setQuantity("018f6b1e-0000-7000-8000-000000000000", 1)).status).toBe(
        404,
      );
      expect(quantities((await browser.cart()).cart)).toEqual({ [SMALL]: 2 });
    });

    it("refuses oversized bodies and unsupported methods", async () => {
      const browser = new Browser();
      const big = await browser.call("POST", "/cart/items", {
        body: { sku: SMALL, quantity: 1, requestKey: "k".repeat(9_000) },
      });
      expect(big.status).toBe(413);
      expect((await browser.call("PUT", "/cart", { body: {} })).status).toBe(404);
      expect((await browser.call("DELETE", "/cart")).status).toBe(404);
      expect((await browser.call("POST", "/cart/checkout", { body: {} })).status).toBe(404);
    });

    it("answers every cart request with no-store and never leaks internals", async () => {
      const browser = new Browser();
      const reply = await browser.add(SMALL, 1);
      expect(reply.headers.get("cache-control")).toBe("no-store");
      expect(reply.headers.get("vary")).toContain("Cookie");
      expect(reply.text).not.toMatch(
        /guest_token|token_hash|customer_id|cart_id|variant_id|on_hand|reserved/i,
      );
      const failed = await browser.add("SYN-NOT-A-REAL-SKU", 1);
      expect(failed.headers.get("cache-control")).toBe("no-store");
    });
  });
});
