import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  creditsMarkdown,
  CREDITS_PATH,
  cropBox,
  parseRenderName,
  readManifest,
  readRenders,
  RENDER_ALT,
  verifyManifest,
} from "../scripts/media";

const manifest = readManifest();
const renders = readRenders();

describe("media manifest and served images", () => {
  it("every served image exists, decodes, matches its checksum and dimensions, and has no metadata; nothing unlisted is served", async () => {
    expect(await verifyManifest(manifest, renders)).toEqual([]);
  }, 60_000);

  it("has unique keys and records licence evidence for every asset", () => {
    const keys = manifest.assets.map((asset) => asset.key);

    expect(new Set(keys).size).toBe(keys.length);
    for (const asset of manifest.assets) {
      expect(asset.evidence.length, asset.key).toBeGreaterThan(0);
      expect(asset.source.commonsSha1, asset.key).toMatch(/^[0-9a-f]{40}$/);
      expect(asset.original.sha256, asset.key).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("only attaches demonstration images to synthetic test products, never twice in one position", () => {
    const placements = new Set<string>();
    for (const asset of manifest.assets) {
      for (const use of asset.use.products ?? []) {
        expect(asset.category, asset.key).toBe("demo");
        expect(use.slug, asset.key).toMatch(/^synthetic-/);
        const placement = `${use.slug}#${use.position}`;
        expect(placements.has(placement), placement).toBe(false);
        placements.add(placement);
      }
      if (asset.category === "demo") expect(asset.key).toMatch(/^demo\//);
    }
  });

  it("keeps the human-readable credits record in step with the manifest", () => {
    expect(readFileSync(CREDITS_PATH, "utf8")).toBe(creditsMarkdown(manifest, renders));
  });

  it("crops to the requested aspect around the focus point, inside the image", () => {
    expect(cropBox(4000, 3000, [4, 5], [0.5, 0.5])).toEqual({
      left: 800,
      top: 0,
      width: 2400,
      height: 3000,
    });
    expect(cropBox(4000, 3000, [4, 5], [0, 0.5])).toEqual({
      left: 0,
      top: 0,
      width: 2400,
      height: 3000,
    });
    expect(cropBox(4000, 3000, [4, 5], [1, 0.5])).toEqual({
      left: 1600,
      top: 0,
      width: 2400,
      height: 3000,
    });
    expect(cropBox(2000, 4000, [4, 5], [0.5, 0.5])).toEqual({
      left: 0,
      top: 750,
      width: 2000,
      height: 2500,
    });
  });
});

describe("demonstration images", () => {
  it("says in every description that the picture is computer-generated", () => {
    expect(renders.assets.length).toBeGreaterThanOrEqual(Object.keys(renders.pieces).length);
    for (const asset of renders.assets) {
      expect(asset.key).toMatch(/^demo\/pieces\/[a-z0-9-]+\.jpg$/);
      expect(asset.alt.startsWith(RENDER_ALT), asset.key).toBe(true);
    }
  });

  it("has a picture of every piece, and never the same picture twice", () => {
    for (const piece of Object.keys(renders.pieces)) {
      expect(
        renders.assets.some((asset) => asset.key.startsWith(`demo/pieces/${piece}-`)),
        piece,
      ).toBe(true);
    }
    const originals = renders.assets.map((asset) => asset.original.sha256);
    expect(new Set(originals).size).toBe(originals.length);
  });

  it("gives every picture the same proportions", () => {
    for (const asset of renders.assets) {
      const { width, height } = asset.original;
      expect(Math.abs(width / height - 4 / 5), asset.key).toBeLessThan(0.01);
    }
  });

  it("reads a piece, a colour and a view from a file name, and nothing else", () => {
    const pieces = ["moon", "moon-rug"];
    expect(parseRenderName("demo-moon-rug-smoked-oak-detail.jpg", pieces)).toEqual({
      piece: "moon-rug",
      colour: "smoked-oak",
      detail: true,
    });
    expect(parseRenderName("demo-moon-ivory.jpg", pieces)).toEqual({
      piece: "moon",
      colour: "ivory",
      detail: false,
    });
    for (const name of ["demo-chair-ivory.jpg", "moon-ivory.jpg", "demo-moon-ivory.png"]) {
      expect(parseRenderName(name, pieces), name).toBeNull();
    }
  });
});
