import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

import { cartIdentityHooks } from "../src/modules/cart/cart.router.ts";
import type { CartService, CartView } from "../src/modules/cart/cart.service.ts";

const EMPTY: CartView = {
  lines: [],
  count: 0,
  subtotal: { currency: "INR", amountPaise: 0 },
  hasIssues: false,
};

function exchange(cookie: string | undefined) {
  const cookies: string[] = [];
  const warn = vi.fn();
  const req = { get: (name: string) => (name === "cookie" ? cookie : undefined), log: { warn } };
  const res = {
    append: (_name: string, value: string) => {
      cookies.push(value);
    },
  };
  return { req: req as unknown as Request, res: res as unknown as Response, cookies, warn };
}

const service = (overrides: Partial<CartService>): CartService => ({
  view: () => Promise.resolve({ ...EMPTY, count: 3 }),
  add: () => Promise.reject(new Error("not used")),
  update: () => Promise.reject(new Error("not used")),
  remove: () => Promise.reject(new Error("not used")),
  merge: () => Promise.resolve(),
  ...overrides,
});

const OPTIONS = { cookieSecure: false, sessionIdleMs: 7 * 24 * 60 * 60 * 1000 };
const TOKEN = "g".repeat(43);

describe("what signing in and out does to the bag", () => {
  it("merges a guest bag, clears its cookie and sets the customer's count", async () => {
    const merge = vi.fn(() => Promise.resolve());
    const { req, res, cookies } = exchange(`cc_cart=${TOKEN}; theme=dark`);
    await cartIdentityHooks(service({ merge }), OPTIONS).afterSignIn(req, res, "customer-1");

    expect(merge).toHaveBeenCalledWith(TOKEN, "customer-1");
    expect(cookies).toEqual([
      "cc_cart=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      "cc_bag=3; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800",
    ]);
  });

  it("merges nothing, and clears nothing, when the browser has no guest bag", async () => {
    const merge = vi.fn(() => Promise.resolve());
    const { req, res, cookies } = exchange(undefined);
    await cartIdentityHooks(service({ merge }), OPTIONS).afterSignIn(req, res, "customer-1");

    expect(merge).not.toHaveBeenCalled();
    expect(cookies).toEqual(["cc_bag=3; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800"]);
  });

  it("never fails a sign-in because the bag could not be merged, and keeps the guest bag for later", async () => {
    const { req, res, cookies, warn } = exchange(`cc_cart=${TOKEN}`);
    const failing = service({ merge: () => Promise.reject(new Error("connection terminated")) });

    await expect(
      cartIdentityHooks(failing, OPTIONS).afterSignIn(req, res, "customer-1"),
    ).resolves.toBeUndefined();
    // The guest cookie is not cleared: the next cart request merges the bag instead.
    expect(cookies).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
  });

  it("uses Secure, __Host- cookies in production", async () => {
    const { req, res, cookies } = exchange(`__Host-cc_cart=${TOKEN}; cc_cart=ignored`);
    const merge = vi.fn(() => Promise.resolve());
    const hooks = cartIdentityHooks(service({ merge }), { ...OPTIONS, cookieSecure: true });
    await hooks.afterSignIn(req, res, "customer-1");
    hooks.afterSignOut(req, res);

    expect(merge).toHaveBeenCalledWith(TOKEN, "customer-1");
    expect(cookies).toEqual([
      "__Host-cc_cart=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure",
      "__Host-cc_bag=3; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure",
      "__Host-cc_bag=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure",
    ]);
  });
});
