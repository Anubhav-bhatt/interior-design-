import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  IMPORT_CHECKLIST_PATH,
  importChecklist,
  importOriginals,
  readManifest,
  requiredFileName,
  type Asset,
  type Manifest,
} from "../scripts/media";

const sha1 = (data: Buffer): string => createHash("sha1").update(data).digest("hex");

/** A small real JPEG in one colour. */
const jpeg = (r: number, g: number, b: number, quality = 80): Promise<Buffer> =>
  sharp({ create: { width: 120, height: 80, channels: 3, background: { r, g, b } } })
    .jpeg({ quality })
    .toBuffer();

function assetFor(key: string, data: Buffer, title: string): Asset {
  return {
    key,
    category: "editorial",
    title,
    alt: title,
    source: {
      platform: "Wikimedia Commons",
      page: `https://commons.wikimedia.org/wiki/File:${title}.jpg`,
      file: `https://upload.wikimedia.org/${title}.jpg`,
      commonsSha1: sha1(data),
      commonsTitle: `File:${title}.jpg`,
      uploadedToCommons: "2017-09-01T00:00:00Z",
    },
    creator: "Test Photographer",
    license: {
      name: "CC0",
      url: "https://creativecommons.org/publicdomain/zero/1.0/",
      attributionRequired: false,
      shareAlike: false,
      publicDomain: true,
    },
    evidence: ["Recorded for the test."],
    retrieved: "2026-11-17",
    original: { width: 120, height: 80, bytes: data.length },
    crop: { aspect: null, focus: [0.5, 0.5] },
    widths: [64],
    formats: { fallbackWidth: 64 },
    use: { placement: "Test" },
  };
}

describe("importing originals downloaded by a person", () => {
  let root: string;
  let importDir: string;
  let originalsDir: string;
  let window: Buffer;
  let stair: Buffer;
  let manifest: Manifest;

  beforeEach(async () => {
    root = mkdtempSync(path.join(tmpdir(), "media-import-"));
    importDir = path.join(root, "import");
    originalsDir = path.join(root, "originals");
    window = await jpeg(40, 70, 50);
    stair = await jpeg(230, 225, 215);
    manifest = {
      $comment: "test",
      version: 1,
      assets: [
        assetFor("studio/window.jpg", window, "Window"),
        assetFor("studio/stair.jpg", stair, "Stair"),
      ],
    };
    // The folder may hold its checklist; that file is never treated as a photograph.
    await sharp({ create: { width: 1, height: 1, channels: 3, background: "#000" } }).toFile(
      path.join(root, "unused.png"),
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const assetAt = (index: number): Asset => {
    const asset = manifest.assets[index];
    if (asset === undefined) throw new Error(`no asset at ${index}`);
    return asset;
  };

  const drop = (name: string, data: Buffer): void => {
    mkdirSync(importDir, { recursive: true });
    writeFileSync(path.join(importDir, name), data);
  };

  it("accepts the reviewed file under any name and records its SHA-256 and how it arrived", async () => {
    drop("Borlänge green frame window (Unsplash).jpg", window);
    drop("README.md", Buffer.from("# checklist"));

    const outcome = await importOriginals(manifest, {
      importDir,
      originalsDir,
      date: "2026-11-18",
    });

    expect(outcome.imported.map((item) => item.key)).toEqual(["studio/window.jpg"]);
    expect(outcome.rejected).toEqual([]);
    expect(outcome.missing).toEqual(["studio/stair.jpg"]);
    const kept = path.join(originalsDir, requiredFileName(assetAt(0)));
    expect(readFileSync(kept).equals(window)).toBe(true);
    const asset = assetAt(0);
    expect(asset.original.sha256).toBe(createHash("sha256").update(window).digest("hex"));
    expect(asset.source.acquired?.method).toContain("imported by checksum");
    expect(asset.source.acquired).toMatchObject({
      date: "2026-11-18",
      file: "Borlänge green frame window (Unsplash).jpg",
    });
  });

  it("records an alternate download source separately from the licence source", async () => {
    drop("window.jpg", window);
    drop(
      "sources.json",
      Buffer.from(
        JSON.stringify({
          "window.jpg": {
            platform: "Internet Archive",
            description: "a capture of the original on its first platform",
            url: "https://web.archive.org/web/20170708023430id_/https://images.example/window",
            captured: "20170708023430",
          },
        }),
      ),
    );
    const outcome = await importOriginals(manifest, {
      importDir,
      originalsDir,
      date: "2026-11-18",
    });
    // sources.json describes the files; it is never taken for a photograph.
    expect(outcome.rejected).toEqual([]);
    const asset = assetAt(0);
    expect(asset.source.acquired).toMatchObject({
      url: "https://web.archive.org/web/20170708023430id_/https://images.example/window",
      captured: "20170708023430",
      date: "2026-11-18",
      file: "window.jpg",
    });
    expect(asset.source.acquired?.method).toContain("Internet Archive");
    // The licence source is untouched.
    expect(asset.source.page).toBe("https://commons.wikimedia.org/wiki/File:Window.jpg");
  });

  it("rejects a re-encoded or edited copy: the same picture is not the reviewed file", async () => {
    drop("window-from-elsewhere.jpg", await jpeg(40, 70, 50, 60));
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.imported).toEqual([]);
    expect(outcome.rejected[0]?.reason).toMatch(/matches no recorded photograph/);
    expect(outcome.missing).toHaveLength(2);
  });

  it("rejects a damaged or incomplete download", async () => {
    drop("broken.jpg", window.subarray(0, Math.floor(window.length * 0.6)));
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.rejected[0]?.reason).toMatch(/does not decode|matches no recorded/);
    expect(outcome.imported).toEqual([]);
  });

  it("rejects a file that is not a JPEG", async () => {
    drop("photo.jpg", readFileSync(path.join(root, "unused.png")));
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.rejected[0]?.reason).toBe("not a JPEG file");
  });

  it("rejects a file named for one photograph that is in fact another", async () => {
    drop(requiredFileName(assetAt(1)), window);
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.rejected[0]?.reason).toMatch(/named for "Stair" but it is "Window"/);
    expect(outcome.imported).toEqual([]);
  });

  it("takes one copy of a photograph and rejects the duplicate", async () => {
    drop("a.jpg", window);
    drop("b.jpg", window);
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.imported.map((item) => item.file)).toEqual(["a.jpg"]);
    expect(outcome.rejected).toEqual([
      { file: "b.jpg", reason: 'a second copy of "Window" (already taken from a.jpg)' },
    ]);
  });

  it("rejects a file whose dimensions differ from the record", async () => {
    assetAt(0).original.width = 4000;
    drop("window.jpg", window);
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome.rejected[0]?.reason).toMatch(/120×80 px, but the reviewed file is 4000×80/);
  });

  it("does not import twice, and never reports a missing photograph as imported", async () => {
    drop("window.jpg", window);
    await importOriginals(manifest, { importDir, originalsDir });
    const again = await importOriginals(manifest, { importDir, originalsDir });
    expect(again.imported).toEqual([]);
    expect(again.alreadyPresent.map((item) => item.key)).toEqual(["studio/window.jpg"]);
    expect(again.missing).toEqual(["studio/stair.jpg"]);
  });

  it("works with an empty or absent import folder", async () => {
    const outcome = await importOriginals(manifest, { importDir, originalsDir });
    expect(outcome).toEqual({
      imported: [],
      alreadyPresent: [],
      rejected: [],
      missing: ["studio/window.jpg", "studio/stair.jpg"],
    });
  });
});

describe("the import checklist", () => {
  it("is in step with the manifest and lists every studio photograph with what a person needs", () => {
    const manifest = readManifest();
    const checklist = readFileSync(IMPORT_CHECKLIST_PATH, "utf8");
    expect(checklist).toBe(importChecklist(manifest));
    const studio = manifest.assets.filter((asset) => asset.key.startsWith("studio/"));
    expect(studio.length).toBe(23);
    for (const asset of studio) {
      expect(checklist).toContain(requiredFileName(asset));
      expect(checklist).toContain(asset.source.commonsSha1);
      expect(checklist).toContain(asset.creator);
    }
    // SHA-256 values are never stated before a file has been verified.
    for (const asset of studio) {
      if (asset.original.sha256 === undefined) {
        expect(checklist).toContain("computed and recorded when the file is imported");
      }
    }
  });
});
