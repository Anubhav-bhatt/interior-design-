import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { isValidAssetKey } from "~/lib/media/keys";
import { listLocalMedia } from "~/lib/media/local-files.server";
import {
  indexFiles,
  indexLocalMedia,
  resolveCloudinaryImage,
  resolveImage,
  resolveLocalImage,
} from "~/lib/media/resolve.server";

const directory = mkdtempSync(path.join(tmpdir(), "carpet-media-"));
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

function addFiles(...files: string[]): void {
  for (const file of files) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    writeFileSync(path.join(directory, file), "x");
  }
}

const ref = (assetKey: string) => ({ assetKey, widthPx: 2400, heightPx: 3000 });

describe("isValidAssetKey", () => {
  it.each(["products/plain-weave/front.jpg", "a", "editorial/hero_01.w800.webp"])(
    "accepts the storage key %s",
    (key) => {
      expect(isValidAssetKey(key)).toBe(true);
    },
  );

  it.each([
    "../secrets.txt",
    "products/../../etc/passwd",
    "/absolute/path.jpg",
    "products//double.jpg",
    "products/trailing/",
    "https://evil.example/a.jpg",
    "//evil.example/a.jpg",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "products\\windows.jpg",
    "Products/Upper.jpg",
    "products/space here.jpg",
    "products/a.jpg?size=big",
    "products/%2e%2e/a.jpg",
    "",
    "a".repeat(513),
  ])("rejects %j", (key) => {
    expect(isValidAssetKey(key)).toBe(false);
  });

  it("rejects values that are not strings", () => {
    expect(isValidAssetKey(null)).toBe(false);
    expect(isValidAssetKey(42)).toBe(false);
  });
});

describe("local provider", () => {
  addFiles(
    "products/plain-weave/front.w480.avif",
    "products/plain-weave/front.w1600.avif",
    "products/plain-weave/front.w480.webp",
    "products/plain-weave/front.w800.webp",
    "products/plain-weave/front.w1600.webp",
    "products/plain-weave/front.w2400.webp",
    "products/plain-weave/front.w800.jpg",
    "products/as-supplied/only.jpg",
    "products/webp-only/detail.w640.webp",
    "notes.txt",
  );
  const index = indexLocalMedia(directory);

  it("offers every format found, best first, with widths ascending", () => {
    const image = resolveLocalImage(ref("products/plain-weave/front.jpg"), index);

    expect(image?.sources).toEqual([
      {
        type: "image/avif",
        srcSet:
          "/images/products/plain-weave/front.w480.avif 480w, /images/products/plain-weave/front.w1600.avif 1600w",
      },
      {
        type: "image/webp",
        srcSet:
          "/images/products/plain-weave/front.w480.webp 480w, /images/products/plain-weave/front.w800.webp 800w, /images/products/plain-weave/front.w1600.webp 1600w, /images/products/plain-weave/front.w2400.webp 2400w",
      },
      { type: "image/jpeg", srcSet: "/images/products/plain-weave/front.w800.jpg 800w" },
    ]);
  });

  it("uses a moderate JPEG as the plain src and the largest WebP for zoom", () => {
    const image = resolveLocalImage(ref("products/plain-weave/front.jpg"), index);

    expect(image?.src).toBe("/images/products/plain-weave/front.w800.jpg");
    expect(image?.zoomSrc).toBe("/images/products/plain-weave/front.w2400.webp");
    expect(image).toMatchObject({ width: 2400, height: 3000 });
  });

  it("serves an image as supplied when it has no derivatives", () => {
    expect(resolveLocalImage(ref("products/as-supplied/only.jpg"), index)).toEqual({
      src: "/images/products/as-supplied/only.jpg",
      sources: [],
      zoomSrc: "/images/products/as-supplied/only.jpg",
      width: 2400,
      height: 3000,
      demonstration: false,
      credit: null,
    });
  });

  it("works with a single format", () => {
    const image = resolveLocalImage(ref("products/webp-only/detail.jpg"), index);

    expect(image?.src).toBe("/images/products/webp-only/detail.w640.webp");
    expect(image?.sources).toHaveLength(1);
  });

  it("returns null when nothing exists for the key, so the placeholder is shown", () => {
    expect(resolveLocalImage(ref("synthetic/synthetic-plain-weave/front.jpg"), index)).toBeNull();
    expect(resolveLocalImage(ref("products/plain-weave/back.jpg"), index)).toBeNull();
  });

  it("gives the same index from a list of files, which is what a production build carries", () => {
    const files = listLocalMedia(directory);

    expect(files).toEqual([...files].sort());
    expect(files).toContain("products/plain-weave/front.w480.avif");
    expect(files.filter((file) => file.startsWith("/") || file.includes("\\"))).toEqual([]);
    expect(indexFiles(files)).toEqual(index);
    expect(listLocalMedia(path.join(directory, "missing"))).toEqual([]);
  });

  it("returns an empty index for a directory that does not exist", () => {
    const empty = indexLocalMedia(path.join(directory, "missing"));

    expect(resolveLocalImage(ref("products/plain-weave/front.jpg"), empty)).toBeNull();
  });
});

describe("resolveImage", () => {
  it("refuses unsafe keys before any provider sees them", () => {
    for (const assetKey of ["../../etc/passwd", "https://evil.example/a.jpg", "/etc/hosts"]) {
      expect(resolveImage({ assetKey, widthPx: null, heightPx: null })).toBeNull();
    }
  });

  it("returns null for a valid key with no file, rather than a broken URL", () => {
    expect(resolveImage(ref("synthetic/nothing/here.jpg"))).toBeNull();
  });
});

describe("Cloudinary provider (URL shape only; not verified against a live account)", () => {
  it("builds delivery URLs from the storage key without any credential", () => {
    const image = resolveCloudinaryImage(ref("products/plain-weave/front.jpg"), "demo-cloud");

    expect(image.src).toBe(
      "https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_800/products/plain-weave/front.jpg",
    );
    expect(image.zoomSrc).toContain("w_2400/");
    expect(image.sources[0]?.type).toBeNull();
    expect(image.sources[0]?.srcSet.split(", ")).toHaveLength(5);
  });

  it("never requests a width larger than the original", () => {
    const image = resolveCloudinaryImage(
      { assetKey: "products/small/front.jpg", widthPx: 1000, heightPx: 1250 },
      "demo-cloud",
    );

    expect(image.sources[0]?.srcSet).not.toMatch(/w_1200|w_1600|w_2400/);
    expect(image.zoomSrc).toContain("w_800/");
  });
});

describe("resolveImage provenance from the media manifest", () => {
  it("marks demonstration images and carries their credit", () => {
    const image = resolveImage({
      assetKey: "demo/hand-knotting-on-loom.jpg",
      widthPx: 2400,
      heightPx: 3000,
    });

    expect(image?.demonstration).toBe(true);
    expect(image?.credit).toEqual({
      creator: "Parsa 2au",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
      anchor: "image-demo-hand-knotting-on-loom",
    });
    expect(image?.zoomSrc).toBe("/images/demo/hand-knotting-on-loom.w2400.webp");
    // Zoom-only widths are WebP only.
    expect(image?.sources.find((s) => s.type === "image/avif")?.srcSet).not.toContain("w2400");
  });

  it("credits editorial images without marking them as demonstrations", () => {
    const image = resolveImage({
      assetKey: "editorial/woven-textile-detail.jpg",
      widthPx: 1600,
      heightPx: 2000,
    });

    expect(image?.demonstration).toBe(false);
    expect(image?.credit?.license).toBe("CC0");
  });
});
