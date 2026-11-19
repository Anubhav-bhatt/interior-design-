import { beforeEach, describe, expect, it } from "vitest";

import { accumulate, resetAccumulatedLists } from "~/lib/catalog/accumulate";

const items = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (list: { items: { id: string }[] }) => list.items.map((item) => item.id);

describe("accumulate (Load more)", () => {
  beforeEach(resetAccumulatedLists);

  it("starts a list with the first page", () => {
    const list = accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });

    expect(ids(list)).toEqual(["a", "b"]);
    expect(list.fromStart).toBe(true);
  });

  it("appends each following page in order", () => {
    accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });
    accumulate("shop", { items: items("c", "d"), cursor: "c2", nextCursor: "c3" });
    const list = accumulate("shop", { items: items("e"), cursor: "c3", nextCursor: null });

    expect(ids(list)).toEqual(["a", "b", "c", "d", "e"]);
    expect(list.fromStart).toBe(true);
  });

  it("returns the whole list again when the same page is loaded twice (back and forward)", () => {
    accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });
    accumulate("shop", { items: items("c", "d"), cursor: "c2", nextCursor: "c3" });

    const again = accumulate("shop", { items: items("c", "d"), cursor: "c2", nextCursor: "c3" });

    expect(ids(again)).toEqual(["a", "b", "c", "d"]);
  });

  it("never shows a product twice if the catalogue shifted between pages", () => {
    accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });

    const list = accumulate("shop", { items: items("b", "c"), cursor: "c2", nextCursor: null });

    expect(ids(list)).toEqual(["a", "b", "c"]);
  });

  it("starts over when the first page is requested again", () => {
    accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });
    accumulate("shop", { items: items("c"), cursor: "c2", nextCursor: null });

    const list = accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });

    expect(ids(list)).toEqual(["a", "b"]);
  });

  it("shows only that page, flagged as part-way, when a later page is opened directly", () => {
    const list = accumulate("shop", { items: items("x", "y"), cursor: "c9", nextCursor: null });

    expect(ids(list)).toEqual(["x", "y"]);
    expect(list.fromStart).toBe(false);
  });

  it("does not append a page that is not the continuation of what is held", () => {
    accumulate("shop", { items: items("a", "b"), cursor: null, nextCursor: "c2" });

    const list = accumulate("shop", { items: items("x"), cursor: "unrelated", nextCursor: null });

    expect(ids(list)).toEqual(["x"]);
    expect(list.fromStart).toBe(false);
  });

  it("keeps separate lists apart", () => {
    accumulate("shop", { items: items("a"), cursor: null, nextCursor: "c2" });
    accumulate("collection:monsoon", { items: items("m"), cursor: null, nextCursor: "c2" });

    const shop = accumulate("shop", { items: items("b"), cursor: "c2", nextCursor: null });

    expect(ids(shop)).toEqual(["a", "b"]);
  });
});
