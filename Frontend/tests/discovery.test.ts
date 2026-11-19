import { describe, expect, it } from "vitest";

import {
  chipsFor,
  discoveryHref,
  discoveryParams,
  effectiveSort,
  emptyState,
  filterCount,
  hasVariantFilters,
  parseDiscovery,
  priceLabel,
  valueLabel,
  withoutFilters,
} from "~/lib/catalog/discovery";

const parse = (query: string) => parseDiscovery(new URLSearchParams(query));

describe("discovery URL state", () => {
  it("reads every filter, sorted and without duplicates", () => {
    const { state, issues } = parse(
      "q=%20ivory%20%20wool%20&material=wool&material=jute&material=wool&size=160x230&color=ivory&min_price=10000&max_price=50000&sort=price-asc",
    );

    expect(issues).toEqual([]);
    expect(state.q).toBe("ivory wool");
    expect(state.filters.material).toEqual(["jute", "wool"]);
    expect(state.filters.size).toEqual(["160x230"]);
    expect([state.minPrice, state.maxPrice, state.sort]).toEqual([10000, 50000, "price-asc"]);
  });

  it("writes one canonical URL for equal states, whatever order they were written in", () => {
    const a = parse("material=wool&color=ivory&material=jute").state;
    const b = parse("color=ivory&material=jute&material=wool").state;

    expect(discoveryHref("/shop", a)).toBe("/shop?material=jute&material=wool&color=ivory");
    expect(discoveryHref("/shop", b)).toBe(discoveryHref("/shop", a));
  });

  it("leaves the default order and empty values out, and adds a cursor last", () => {
    expect(discoveryHref("/shop", parse("sort=newest").state)).toBe("/shop");
    expect(discoveryHref("/shop", parse("q=wool&sort=relevance").state)).toBe("/shop?q=wool");
    expect(discoveryParams(emptyState(), "abc").toString()).toBe("cursor=abc");
    expect(discoveryHref("/shop", parse("min_price=&max_price=").state)).toBe("/shop");
  });

  it("drops malformed parts and reports them, without failing", () => {
    for (const query of [
      "material=Wool!",
      "size=160x",
      "size=160.25x230",
      "min_price=-5",
      "min_price=1.5",
      "min_price=90000&max_price=10000",
      "sort=popular",
      "sort=relevance",
      `material=${"a".repeat(121)}`,
    ]) {
      const { state, issues } = parse(query);
      expect(issues, query).toEqual(["unrecognised"]);
      expect(filterCount(state), query).toBe(0);
      expect(state.sort, query).toBeNull();
    }
  });

  it("refuses over-long and wordless searches, with distinct reasons", () => {
    expect(parse(`q=${"a".repeat(101)}`)).toEqual({
      state: emptyState(),
      issues: ["query-too-long"],
    });
    expect(parse("q=%21%21%21")).toEqual({ state: emptyState(), issues: ["query-without-words"] });
    expect(parse("q=%20%20").issues).toEqual([]);
  });

  it("caps each filter at 24 values", () => {
    const query = Array.from(
      { length: 30 },
      (_, n) => `material=m${String(n).padStart(2, "0")}`,
    ).join("&");
    const { state, issues } = parse(query);

    expect(state.filters.material).toHaveLength(24);
    expect(issues).toEqual(["unrecognised"]);
  });

  it("orders by relevance only while searching", () => {
    expect(effectiveSort(parse("").state)).toBe("newest");
    expect(effectiveSort(parse("q=wool").state)).toBe("relevance");
    expect(effectiveSort(parse("q=wool&sort=price-desc").state)).toBe("price-desc");
  });

  it("knows which filters select a variant", () => {
    expect(hasVariantFilters(parse("material=wool&construction=flat_weave").state)).toBe(false);
    for (const query of [
      "size=160x230",
      "color=ivory",
      "shape=round",
      "availability=in_stock",
      "max_price=5",
    ]) {
      expect(hasVariantFilters(parse(query).state), query).toBe(true);
    }
  });

  it("makes one removable chip per choice, each keeping every other choice", () => {
    const state = parse(
      "q=rug&material=jute&material=wool&size=160x230&min_price=10000&sort=price-asc",
    ).state;
    const chips = chipsFor("/shop", state, { material: new Map([["wool", "Merino wool"]]) });

    expect(chips.map((chip) => chip.label)).toEqual([
      "Jute",
      "Merino wool",
      "160 × 230 cm",
      "From ₹10,000",
    ]);
    expect(chips[1]?.href).toBe(
      "/shop?q=rug&material=jute&size=160x230&min_price=10000&sort=price-asc",
    );
    expect(chips[3]?.href).toBe(
      "/shop?q=rug&material=jute&material=wool&size=160x230&sort=price-asc",
    );
  });

  it("clears filters but keeps the search and a chosen order", () => {
    const state = parse("q=rug&material=wool&max_price=5&sort=price-asc").state;

    expect(discoveryHref("/shop", withoutFilters(state))).toBe("/shop?q=rug&sort=price-asc");
  });

  it("labels values for people", () => {
    expect(valueLabel("construction", "hand_knotted")).toBe("Hand-knotted");
    expect(valueLabel("availability", "out_of_stock")).toBe("Sold out");
    expect(valueLabel("color", "multicolour")).toBe("Multicolour");
    expect(valueLabel("collection", "synthetic-monsoon-edit")).toBe("Synthetic monsoon edit");
    expect(priceLabel(10000, 50000)).toBe("₹10,000–₹50,000");
    expect(priceLabel(null, 250000)).toBe("Up to ₹2,50,000");
  });
});
