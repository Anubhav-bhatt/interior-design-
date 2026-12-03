/**
 * Image pipeline. The manifest (media/manifest.json) is the source of truth.
 *
 *   node scripts/media.ts fetch    download originals into media/originals/ (git-ignored)
 *   node scripts/media.ts build    crop, resize and encode into public/images/; write CREDITS.md
 *   node scripts/media.ts verify   check every served image against the manifest
 *   node scripts/media.ts renders <folder>
 *                                  take in finished renders of the demonstration pieces
 *
 * The demonstration shop's images are not photographs: they are rendered by
 * this project's own scripts (media/renders) and recorded in media/renders.json.
 * They go through the same encoding and the same checks.
 *
 * Originals are only ever downloaded from Wikimedia's upload host and must
 * match the SHA-1 that Commons publishes for the reviewed file. Downloaded
 * files are decoded as images and never executed.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

import sharp, { type Metadata } from "sharp";

const FRONTEND = path.resolve(import.meta.dirname, "..");
export const MANIFEST_PATH = path.join(FRONTEND, "media/manifest.json");
export const RENDERS_PATH = path.join(FRONTEND, "media/renders.json");
export const CREDITS_PATH = path.join(FRONTEND, "media/CREDITS.md");
const ORIGINALS = path.join(FRONTEND, "media/originals");
export const PUBLIC_IMAGES = path.join(FRONTEND, "public/images");

/** Same rule PostgreSQL and the media resolver apply to storage keys. */
const ASSET_KEY = /^[a-z0-9]+([/_.-][a-z0-9]+)*$/;
const ALLOWED_HOSTS = new Set(["upload.wikimedia.org"]);
/**
 * Wikimedia asks automated clients to identify themselves with contact details
 * (https://meta.wikimedia.org/wiki/User-Agent_policy) and may rate-limit those
 * that do not. A contact is supplied per run, never stored in the repository:
 * MEDIA_CONTACT="https://example.com/contact" npm run media:fetch
 */
const CONTACT = process.env.MEDIA_CONTACT?.trim();
const USER_AGENT = `carpet-commerce-media-pipeline/1.0 (development asset pipeline; ${
  CONTACT === undefined || CONTACT === "" ? "contact not supplied" : CONTACT
})`;
const MAX_DOWNLOAD_BYTES = 40 * 1024 * 1024;
const MAX_INPUT_PIXELS = 80_000_000;
/** The one JPEG kept as the fallback for browsers without AVIF or WebP. */
const JPEG_FALLBACK_WIDTH = 800;
/**
 * Widths above this are used only by the zoom view, which loads WebP; no page
 * layout displays them, so they are not produced in AVIF.
 */
const LARGEST_LAYOUT_WIDTH = 1600;

const ENCODERS = {
  avif: { quality: 52, effort: 5 },
  webp: { quality: 76, effort: 5 },
  jpg: { quality: 80, mozjpeg: true, progressive: true },
} as const;

export interface GeneratedFile {
  file: string;
  format: "avif" | "webp" | "jpg";
  width: number;
  height: number;
  bytes: number;
  sha256: string;
}

export interface Asset {
  key: string;
  /**
   * `project`: the studio's own photography of a completed commission. Its
   * `source.page` and `license.url` point to the studio's record of the
   * photographer's written permission, and `source.commonsSha1` holds the
   * SHA-1 of the file the photographer delivered (the field keeps its
   * historical name), so `media:import` can identify it.
   */
  category: "editorial" | "project" | "demo" | "product";
  title: string;
  alt: string;
  source: {
    platform: string;
    page: string;
    file: string;
    commonsSha1: string;
    commonsTitle: string;
    uploadedToCommons: string;
    via?: { platform: string; photo?: string; published?: string };
    /** How the original reached this project when it was not fetched by the pipeline itself. */
    acquired?: {
      method: string;
      date: string;
      file: string;
      /** Where the bytes were downloaded from, when that was not the licence source above. */
      url?: string;
      /** For an archived copy: when the archive captured it (YYYYMMDDhhmmss). */
      captured?: string;
    };
  };
  creator: string;
  license: {
    name: string;
    url: string;
    attributionRequired: boolean;
    shareAlike: boolean;
    publicDomain: boolean;
  };
  evidence: string[];
  retrieved: string;
  original: { width: number; height: number; bytes: number; sha256?: string };
  /**
   * The primary rendition. `aspect: null` keeps the photograph's own
   * proportions (editorial imagery is cropped by layout, not by the pipeline).
   */
  crop: { aspect: [number, number] | null; focus: [number, number] };
  widths: number[];
  /**
   * Further crops of the same photograph for art direction, for example a
   * portrait crop for phones. Served as `<stem>.<name>.w<width>.<format>`.
   */
  alternates?: Alternate[];
  /**
   * Encoding limits. Defaults keep the original rules for product imagery:
   * AVIF up to 1600 px (wider files are zoom-only WebP) and an 800 px JPEG.
   */
  formats?: { avifMaxWidth?: number; fallbackWidth?: number };
  use: { placement?: string; products?: { slug: string; position: number }[] };
  generated?: Generated;
}

export interface Generated {
  width: number;
  height: number;
  files: GeneratedFile[];
  /** Largest rendition of each alternate crop. */
  variants?: Record<string, { width: number; height: number }>;
}

export interface Alternate {
  /** Lowercase word, used in file names: `portrait`, `square`. */
  name: string;
  aspect: [number, number];
  focus: [number, number];
  widths: number[];
}

export interface Manifest {
  $comment: string;
  version: number;
  assets: Asset[];
}

export function readManifest(file: string = MANIFEST_PATH): Manifest {
  return JSON.parse(readFileSync(file, "utf8")) as Manifest;
}

/**
 * One computer-generated image of a demonstration piece. Nothing in it comes
 * from anywhere else, so its provenance is recorded once, for all of them.
 */
export interface RenderAsset {
  key: string;
  alt: string;
  original: { width: number; height: number; bytes: number; sha256: string };
  generated?: Generated;
}

export interface RenderManifest {
  $comment: string;
  version: number;
  provenance: {
    creator: string;
    made: string;
    statement: string;
    tool: string;
    rights: string;
  };
  crop: { aspect: [number, number]; focus: [number, number] };
  widths: number[];
  formats: { avifMaxWidth: number; fallbackWidth: number };
  /** What each picture shows, for its alt text: the whole piece, then a closer view. */
  pieces: Record<string, { whole: string; detail: string }>;
  assets: RenderAsset[];
}

export function readRenders(file: string = RENDERS_PATH): RenderManifest {
  return JSON.parse(readFileSync(file, "utf8")) as RenderManifest;
}

const stemOf = (key: string): string => key.replace(/\.[a-z0-9]+$/, "");
const sha = (algorithm: "sha1" | "sha256", data: Buffer): string =>
  createHash(algorithm).update(data).digest("hex");
/** The name an original is kept under in media/originals, and asked for by the import checklist. */
export const requiredFileName = (asset: Pick<Asset, "key">): string =>
  `${stemOf(asset.key).replaceAll("/", "__")}.jpg`;
const originalPath = (asset: Pick<Asset, "key">, directory: string = ORIGINALS): string =>
  path.join(directory, requiredFileName(asset));

// ---------------------------------------------------------------------------
// fetch
// ---------------------------------------------------------------------------

const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
] as const) {
  PRIVATE.addSubnet(network, prefix, "ipv6");
}

/** Refuses anything but HTTPS to an allowlisted host that resolves to public addresses. */
async function assertSafeSource(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.port !== "") {
    throw new Error(`Refusing source ${raw}: only https://upload.wikimedia.org is allowed.`);
  }
  const addresses = await lookup(url.hostname, { all: true });
  for (const { address, family } of addresses) {
    if (isIP(address) === 0 || PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new Error(`Refusing source ${raw}: ${url.hostname} resolves to a private address.`);
    }
  }
  return url;
}

async function download(url: URL): Promise<Buffer> {
  let response = await request(url);
  // Respect rate limiting: wait as asked, once. A longer wait
  // than two minutes is not shortened: the run stops and says when to retry.
  for (let attempt = 1; response.status === 429 && attempt <= 1; attempt += 1) {
    const asked = Number(response.headers.get("retry-after"));
    if (asked > 120) {
      throw new Error(
        `Rate-limited by ${url.hostname} for ${asked}s; run "fetch" again after that.`,
      );
    }
    const wait = asked > 0 ? asked : 60 * attempt;
    console.log(`         rate-limited; waiting ${wait}s`);
    await new Promise((resolve) => setTimeout(resolve, wait * 1_000));
    response = await request(url);
  }
  if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status} for ${url}`);
  if (response.headers.get("content-type") !== "image/jpeg") {
    throw new Error(`Unexpected content type ${response.headers.get("content-type")} for ${url}`);
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += (chunk as Uint8Array).byteLength;
    if (total > MAX_DOWNLOAD_BYTES)
      throw new Error(`Download exceeds ${MAX_DOWNLOAD_BYTES} bytes: ${url}`);
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

function request(url: URL): Promise<Response> {
  return fetch(url, {
    headers: { "user-agent": USER_AGENT },
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
}

async function fetchOriginals(manifest: Manifest): Promise<void> {
  mkdirSync(ORIGINALS, { recursive: true });
  for (const asset of manifest.assets) {
    const target = originalPath(asset);
    if (existsSync(target) && sha("sha1", readFileSync(target)) === asset.source.commonsSha1) {
      console.log(`have     ${asset.key}`);
      continue;
    }
    const data = await download(await assertSafeSource(asset.source.file));
    if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff)
      throw new Error(`Not a JPEG: ${asset.key}`);
    if (sha("sha1", data) !== asset.source.commonsSha1) {
      throw new Error(
        `SHA-1 mismatch for ${asset.key}: not the file that was reviewed on Commons.`,
      );
    }
    const meta = await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (meta.width !== asset.original.width || meta.height !== asset.original.height) {
      throw new Error(`Dimensions differ from the manifest for ${asset.key}`);
    }
    writeFileSync(target, data);
    asset.original.sha256 = sha("sha256", data);
    console.log(`fetched  ${asset.key}  ${(data.length / 1e6).toFixed(1)} MB`);
    // Wikimedia asks automated clients to keep request rates low.
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
}

// ---------------------------------------------------------------------------
// import: originals downloaded by a person, checked before anything uses them
// ---------------------------------------------------------------------------

export const IMPORT_DIR = path.join(FRONTEND, "media/import");
export const IMPORT_CHECKLIST_PATH = path.join(IMPORT_DIR, "README.md");
/**
 * Optional, beside the files: where each was downloaded from when that was not
 * the licence source, keyed by file name. The licence source stays `source.page`.
 */
export const IMPORT_SOURCES_FILE = "sources.json";

export interface ImportSource {
  platform: string;
  description: string;
  url: string;
  captured?: string;
}

function readImportSources(importDir: string): Record<string, ImportSource> {
  const file = path.join(importDir, IMPORT_SOURCES_FILE);
  if (!existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, ImportSource>;
  for (const [name, source] of Object.entries(parsed)) {
    if (!source.url.startsWith("https://"))
      throw new Error(`${IMPORT_SOURCES_FILE}: ${name} has no https URL`);
  }
  return parsed;
}

export interface ImportOutcome {
  imported: { key: string; file: string; sha256: string }[];
  alreadyPresent: { key: string; file: string }[];
  rejected: { file: string; reason: string }[];
  /** Keys of assets with no verified original, after this import. */
  missing: string[];
}

const isOriginalPresent = (asset: Asset, originalsDir: string): boolean => {
  const file = originalPath(asset, originalsDir);
  return existsSync(file) && sha("sha1", readFileSync(file)) === asset.source.commonsSha1;
};

/**
 * Accepts originals that a person downloaded (for example from the Commons
 * "Original file" link) and dropped into media/import, under any name. Each
 * file is identified by its SHA-1, which must equal the one Commons publishes
 * for the reviewed file; it must decode completely, have the recorded
 * dimensions and size, and belong to an asset with a licence record. A file
 * named for one asset but identical to another, a second copy of the same
 * photograph, and anything unrecognised are rejected with the reason.
 * Accepted files are copied to media/originals under their required name and
 * their SHA-256 is recorded. Nothing is downloaded.
 */
export async function importOriginals(
  manifest: Manifest,
  {
    importDir = IMPORT_DIR,
    originalsDir = ORIGINALS,
    date = new Date().toISOString().slice(0, 10),
  }: { importDir?: string; originalsDir?: string; date?: string } = {},
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { imported: [], alreadyPresent: [], rejected: [], missing: [] };
  const bySha1 = new Map(manifest.assets.map((asset) => [asset.source.commonsSha1, asset]));
  const byRequiredName = new Map(manifest.assets.map((asset) => [requiredFileName(asset), asset]));
  const claimed = new Map<string, string>();
  mkdirSync(originalsDir, { recursive: true });
  const sources = readImportSources(importDir);

  const candidates = existsSync(importDir)
    ? readdirSync(importDir, { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isFile() &&
            !entry.name.startsWith(".") &&
            entry.name !== "README.md" &&
            entry.name !== IMPORT_SOURCES_FILE,
        )
        .map((entry) => entry.name)
        .sort()
    : [];

  for (const name of candidates) {
    const reject = (reason: string): void => {
      outcome.rejected.push({ file: name, reason });
    };
    const full = path.join(importDir, name);
    if (statSync(full).size > MAX_DOWNLOAD_BYTES) {
      reject("larger than 40 MB");
      continue;
    }
    const data = readFileSync(full);
    if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) {
      reject("not a JPEG file");
      continue;
    }
    let meta: Metadata;
    try {
      meta = await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      // Decode every pixel, not just the header, so a truncated download is caught here.
      await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS }).resize(64).raw().toBuffer();
    } catch {
      reject("does not decode as an image (damaged or incomplete download)");
      continue;
    }
    const sha1 = sha("sha1", data);
    const asset = bySha1.get(sha1);
    if (asset === undefined) {
      reject(
        "matches no recorded photograph: not the reviewed file (it may be edited, re-encoded or a different photograph)",
      );
      continue;
    }
    const namedFor = byRequiredName.get(name);
    if (namedFor !== undefined && namedFor !== asset) {
      reject(`named for "${namedFor.title}" but it is "${asset.title}"; rename or remove it`);
      continue;
    }
    const earlier = claimed.get(asset.key);
    if (earlier !== undefined) {
      reject(`a second copy of "${asset.title}" (already taken from ${earlier})`);
      continue;
    }
    if (meta.width !== asset.original.width || meta.height !== asset.original.height) {
      reject(
        `${meta.width}×${meta.height} px, but the reviewed file is ${asset.original.width}×${asset.original.height}`,
      );
      continue;
    }
    if (data.length !== asset.original.bytes) {
      reject(`${data.length} bytes, but the reviewed file is ${asset.original.bytes}`);
      continue;
    }
    if (asset.license.url === "" || asset.evidence.length === 0) {
      reject(`"${asset.title}" has no licence record in the manifest`);
      continue;
    }
    claimed.set(asset.key, name);
    if (isOriginalPresent(asset, originalsDir)) {
      outcome.alreadyPresent.push({ key: asset.key, file: name });
      continue;
    }
    writeFileSync(originalPath(asset, originalsDir), data);
    asset.original.sha256 = sha("sha256", data);
    const from = sources[name];
    asset.source.acquired =
      from === undefined
        ? {
            method:
              "Downloaded in a browser by the project owner and imported by checksum (SHA-1 equal to the Commons file)",
            date,
            file: name,
          }
        : {
            method: `Downloaded from ${from.platform}: ${from.description}; imported by checksum (SHA-1 equal to the Commons file)`,
            date,
            file: name,
            url: from.url,
            ...(from.captured === undefined ? {} : { captured: from.captured }),
          };
    outcome.imported.push({ key: asset.key, file: name, sha256: asset.original.sha256 });
  }

  outcome.missing = manifest.assets
    .filter((asset) => !isOriginalPresent(asset, originalsDir))
    .map((asset) => asset.key);
  return outcome;
}

/** The checklist a person follows to download the originals that are still needed. */
export function importChecklist(manifest: Manifest, originalsDir: string = ORIGINALS): string {
  const studio = manifest.assets.filter((asset) => asset.key.startsWith("studio/"));
  const rows = studio.map((asset, index) => {
    const have = isOriginalPresent(asset, originalsDir);
    const attribution = asset.license.attributionRequired
      ? "required"
      : "not required by the licence; the site credits the photographer anyway";
    return [
      `### ${index + 1}. ${asset.title}${have ? " — imported" : ""}`,
      "",
      `- **Required file name:** \`${requiredFileName(asset)}\``,
      `- **Source page:** [${asset.source.commonsTitle}](${asset.source.page}) (Wikimedia Commons; use "Original file")`,
      ...(asset.source.via?.photo === undefined
        ? []
        : [`- **Original platform:** ${asset.source.via.platform}, ${asset.source.via.photo}`]),
      `- **Creator:** ${asset.creator}`,
      `- **Licence:** [${asset.license.name}](${asset.license.url}); attribution ${attribution}`,
      `- **Used for:** ${asset.use.placement ?? "editorial"}`,
      `- **Expected file:** ${asset.original.width}×${asset.original.height} px, ${asset.original.bytes.toLocaleString("en")} bytes`,
      `- **Expected SHA-1** (published by Commons; the identity check): \`${asset.source.commonsSha1}\``,
      `- **SHA-256:** ${asset.original.sha256 === undefined ? "computed and recorded when the file is imported (not known in advance)" : `\`${asset.original.sha256}\``}`,
      "",
    ].join("\n");
  });
  const remaining = studio.filter((asset) => !isOriginalPresent(asset, originalsDir)).length;
  return [
    "# Import folder for studio photographs",
    "",
    "Generated by `npm run media:checklist --workspace Frontend` from `media/manifest.json`. Do not edit by hand.",
    "",
    `${remaining === 0 ? "All studio photographs are imported." : `**${remaining} of ${studio.length} studio photographs still need to be downloaded.**`} Each is a licensed photograph already reviewed and recorded in the manifest, with its licence evidence.`,
    "",
    "## How to add them",
    "",
    '1. Open each **source page** below and download the **"Original file"** in your browser. Any download name is fine: files are recognised by their checksum.',
    "2. Put the downloaded files in this folder (`Frontend/media/import/`). The required file names below are optional, but a file named for a different photograph is refused.",
    "3. From the repository root, run:",
    "",
    "```sh",
    "npm run media:import --workspace Frontend    # checks each file; copies accepted ones to media/originals",
    "npm run media:build --workspace Frontend -- studio/",
    "npm run media:verify --workspace Frontend",
    "```",
    "",
    "`media:import` accepts a file only if it decodes completely, its SHA-1 equals the one Commons publishes for the reviewed file, and its dimensions and size match. Anything else is reported and left untouched. A matching checksum proves the file is the one reviewed; the permission to use it is the licence and evidence recorded in the manifest.",
    "",
    "Files in this folder are not committed (they are re-downloadable); the built derivatives in `public/images` are.",
    "",
    "## Photographs",
    "",
    ...rows,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// build
// ---------------------------------------------------------------------------

/**
 * The largest region of the original with the target aspect, centred on the
 * focus point. A null aspect keeps the whole photograph.
 */
export function cropBox(
  width: number,
  height: number,
  aspect: [number, number] | null,
  [fx, fy]: [number, number],
): { left: number; top: number; width: number; height: number } {
  if (aspect === null) return { left: 0, top: 0, width, height };
  const [aw, ah] = aspect;
  const target = aw / ah;
  if (width / height > target) {
    const w = Math.round(height * target);
    const left = Math.min(Math.max(Math.round(fx * width - w / 2), 0), width - w);
    return { left, top: 0, width: w, height };
  }
  const h = Math.round(width / target);
  const top = Math.min(Math.max(Math.round(fy * height - h / 2), 0), height - h);
  return { left: 0, top, width, height: h };
}

async function buildAsset(asset: Asset): Promise<void> {
  if (!ASSET_KEY.test(asset.key)) throw new Error(`Invalid asset key ${asset.key}`);
  const source = readFileSync(originalPath(asset));
  if (sha("sha1", source) !== asset.source.commonsSha1) {
    throw new Error(`Original for ${asset.key} is missing or altered; run "fetch" first.`);
  }
  asset.original.sha256 = sha("sha256", source);
  asset.generated = await encode(asset, source);
}

/** Crops, resizes and encodes one image into public/images, replacing its earlier files. */
async function encode(
  asset: Pick<Asset, "key" | "crop" | "widths" | "alternates" | "formats"> & {
    original: { width: number; height: number };
  },
  source: Buffer,
): Promise<Generated> {
  const stem = stemOf(asset.key);
  const directory = path.join(PUBLIC_IMAGES, path.dirname(stem));
  mkdirSync(directory, { recursive: true });

  const avifMaxWidth = asset.formats?.avifMaxWidth ?? LARGEST_LAYOUT_WIDTH;
  const fallbackWidth = asset.formats?.fallbackWidth ?? JPEG_FALLBACK_WIDTH;
  if (!asset.widths.includes(fallbackWidth)) {
    throw new Error(`${asset.key}: the JPEG fallback width ${fallbackWidth} is not in widths`);
  }

  // The primary rendition, then each alternate crop. Only the primary has a JPEG fallback.
  const renditions = [
    { name: null, aspect: asset.crop.aspect, focus: asset.crop.focus, widths: asset.widths },
    ...(asset.alternates ?? []),
  ];
  const files: GeneratedFile[] = [];
  const variants: Record<string, { width: number; height: number }> = {};
  for (const rendition of renditions) {
    if (rendition.name !== null && !/^[a-z]+$/.test(rendition.name)) {
      throw new Error(`${asset.key}: alternate names are lowercase words, not "${rendition.name}"`);
    }
    const box = cropBox(
      asset.original.width,
      asset.original.height,
      rendition.aspect,
      rendition.focus,
    );
    const widths = rendition.widths.filter((width) => width <= box.width).sort((a, b) => a - b);
    if (widths.length !== rendition.widths.length) {
      throw new Error(
        `${asset.key}: widths ${rendition.widths.join(",")} exceed the crop width ${box.width}`,
      );
    }
    const prefix = rendition.name === null ? stem : `${stem}.${rendition.name}`;
    const before = files.length;
    for (const width of widths) {
      const height = Math.round((width * box.height) / box.width);
      // EXIF orientation applied, cropped, resized; output is sRGB with all metadata removed.
      const base = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .extract(box)
        .resize(width, height, { fit: "cover" });
      for (const format of ["avif", "webp", "jpg"] as const) {
        if (format === "jpg" && (rendition.name !== null || width !== fallbackWidth)) continue;
        if (format === "avif" && width > avifMaxWidth) continue;
        const data = await base
          .clone()
          .toFormat(format === "jpg" ? "jpeg" : format, ENCODERS[format])
          .toBuffer();
        const file = `${prefix}.w${width}.${format}`;
        writeFileSync(path.join(PUBLIC_IMAGES, file), data);
        files.push({
          file,
          format,
          width,
          height,
          bytes: data.length,
          sha256: sha("sha256", data),
        });
      }
    }
    const largest = files.slice(before).at(-1);
    if (rendition.name !== null && largest !== undefined) {
      variants[rendition.name] = { width: largest.width, height: largest.height };
    }
  }

  // Remove derivatives of this asset (any crop) that the current renditions no longer produce.
  const keep = new Set(files.map((file) => path.basename(file.file)));
  const base = path.basename(stem);
  const derivative = new RegExp(
    `^${base.replaceAll(".", "\\.")}(\\.[a-z]+)?\\.w\\d+\\.(avif|webp|jpg)$`,
  );
  for (const name of readdirSync(directory)) {
    if (derivative.test(name) && !keep.has(name)) unlinkSync(path.join(directory, name));
  }

  const primary = files.filter((file) => !/^\.[a-z]+\.w/.test(file.file.slice(stem.length)));
  const largest = primary.at(-1);
  if (largest === undefined) throw new Error(`No files generated for ${asset.key}`);
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(`built    ${asset.key}  ${files.length} files, ${(total / 1024).toFixed(0)} KiB`);
  return {
    width: largest.width,
    height: largest.height,
    files,
    ...(Object.keys(variants).length === 0 ? {} : { variants }),
  };
}

// ---------------------------------------------------------------------------
// renders: the demonstration pieces, made by media/renders
// ---------------------------------------------------------------------------

const RENDER_PREFIX = "demo/pieces/";
/** Every demonstration alt text begins this way, so nobody can take a picture for a product. */
export const RENDER_ALT = "Computer-generated demonstration image: ";

/** `demo-marl-sofa-oat-detail.jpg` → the piece, the colour and which view it is. */
export function parseRenderName(
  name: string,
  pieces: readonly string[],
): { piece: string; colour: string; detail: boolean } | null {
  const match = /^demo-([a-z0-9-]+?)(-detail)?\.jpg$/.exec(name);
  if (match === null) return null;
  const rest = match[1] ?? "";
  // The longest piece name that fits, so "moon-rug" is never read as "moon".
  const piece = pieces
    .filter((candidate) => rest.startsWith(`${candidate}-`))
    .sort((a, b) => b.length - a.length)[0];
  if (piece === undefined) return null;
  return { piece, colour: rest.slice(piece.length + 1), detail: match[2] !== undefined };
}

/** Takes finished renders into media/originals and records them. Existing records of the same file are kept. */
async function takeRenders(renders: RenderManifest, folder: string): Promise<void> {
  mkdirSync(ORIGINALS, { recursive: true });
  const names = readdirSync(folder)
    .filter((name) => name.endsWith(".jpg"))
    .sort();
  const known = new Map(renders.assets.map((asset) => [asset.key, asset]));
  for (const name of names) {
    const parsed = parseRenderName(name, Object.keys(renders.pieces));
    if (parsed === null) throw new Error(`${name}: not a render of a listed piece`);
    const { piece, colour, detail } = parsed;
    const shown = renders.pieces[piece];
    if (shown === undefined) throw new Error(`${name}: ${piece} has no description`);
    const data = readFileSync(path.join(folder, name));
    const meta = await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (meta.format !== "jpeg") throw new Error(`${name}: not a JPEG`);
    const key = `${RENDER_PREFIX}${piece}-${colour}${detail ? "-detail" : ""}.jpg`;
    if (!ASSET_KEY.test(key)) throw new Error(`Invalid asset key ${key}`);
    const sha256 = sha("sha256", data);
    const existing = known.get(key);
    const alt = `${RENDER_ALT}${detail ? shown.detail : shown.whole}, in ${colour.replaceAll("-", " ")}.`;
    if (existing?.original.sha256 === sha256) {
      existing.alt = alt;
      continue;
    }
    const asset: RenderAsset = {
      key,
      alt,
      original: { width: meta.width, height: meta.height, bytes: data.length, sha256 },
    };
    writeFileSync(originalPath(asset), data);
    known.set(key, asset);
  }
  renders.assets = [...known.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

async function buildRender(renders: RenderManifest, asset: RenderAsset): Promise<void> {
  const source = readFileSync(originalPath(asset));
  if (sha("sha256", source) !== asset.original.sha256) {
    throw new Error(`Original for ${asset.key} is missing or altered; run "renders" again.`);
  }
  asset.generated = await encode(
    { ...asset, crop: renders.crop, widths: renders.widths, formats: renders.formats },
    source,
  );
}

/** One image to a line: there are many, and the file is only ever read by machines. */
export function rendersJson(renders: RenderManifest): string {
  const { assets, ...rest } = renders;
  const head = JSON.stringify(rest, null, 2).replace(/\n\}$/, "");
  const lines = assets.map((asset) => `    ${JSON.stringify(asset)}`).join(",\n");
  return `${head},\n  "assets": [${lines === "" ? "" : `\n${lines}\n  `}]\n}\n`;
}

/** How the served files differ from the original, for the licensing record. */
function changesMade(asset: Asset): string {
  const primary =
    asset.crop.aspect === null
      ? `resized without cropping to ${asset.widths.join(", ")} px wide`
      : `cropped to ${asset.crop.aspect.join(":")}, resized to ${asset.widths.join(", ")} px wide`;
  const alternates = (asset.alternates ?? []).map(
    (alternate) => `a ${alternate.aspect.join(":")} crop at ${alternate.widths.join(", ")} px wide`,
  );
  const avifMax = asset.formats?.avifMaxWidth ?? LARGEST_LAYOUT_WIDTH;
  const fallback = asset.formats?.fallbackWidth ?? JPEG_FALLBACK_WIDTH;
  const avifNote = avifMax === LARGEST_LAYOUT_WIDTH ? "WebP only above 1600 px, for zoom; " : "";
  return `${primary}${alternates.length === 0 ? "" : `, plus ${alternates.join(" and ")}`}, re-encoded as AVIF and WebP (${avifNote}one ${fallback} px JPEG fallback), metadata removed.`;
}

export function creditsMarkdown(manifest: Manifest, renders: RenderManifest): string {
  const rows = manifest.assets.map((asset) => {
    const via = asset.source.via ? ` (originally published on ${asset.source.via.platform})` : "";
    return [
      `### ${asset.title}`,
      "",
      `- **Asset key:** \`${asset.key}\` (${asset.category === "demo" ? "demonstration image for synthetic test products, not a photograph of any product" : asset.category})`,
      `- **Creator:** ${asset.creator}`,
      `- **Source:** [${asset.source.commonsTitle}](${asset.source.page}) on ${asset.source.platform}${via}`,
      `- **Licence:** [${asset.license.name}](${asset.license.url})${asset.license.attributionRequired ? ", attribution required" : ""}${asset.license.shareAlike ? ", share-alike" : ""}`,
      `- **Evidence:** ${asset.evidence.join(" ")}`,
      `- **Retrieved:** ${asset.retrieved}; original ${asset.original.width}×${asset.original.height}, SHA-256 \`${asset.original.sha256 ?? "not yet fetched"}\``,
      ...(asset.source.acquired?.url === undefined
        ? []
        : [
            `- **Downloaded from:** [${asset.source.acquired.url}](${asset.source.acquired.url}) on ${asset.source.acquired.date}; ${asset.source.acquired.method}. The licence source is the Commons page above.`,
          ]),
      `- **Changes made:** ${changesMade(asset)}${asset.license.shareAlike ? " These adapted versions are shared under the same licence." : ""}`,
      `- **Used for:** ${asset.use.placement ?? (asset.use.products ?? []).map((use) => `product \`${use.slug}\` (position ${use.position})`).join(", ")}`,
      "",
    ].join("\n");
  });
  return [
    "# Image credits and licensing record",
    "",
    "Generated by `npm run media:build` from `media/manifest.json`. Do not edit by hand.",
    "",
    "No photograph listed here shows a product sold by this business or a space designed by the studio. Studio photographs (`studio/…`) are licensed reference images of other spaces, used to illustrate concept studies and editorial pages. Images marked as demonstration images appear only on synthetic test products in development.",
    "",
    ...rows,
    "## Computer-generated images of demonstration pieces",
    "",
    `${renders.assets.length} images under \`${RENDER_PREFIX}\`, recorded one by one, with checksums, in \`media/renders.json\`. ${renders.provenance.statement}`,
    "",
    `- **Creator:** ${renders.provenance.creator}`,
    `- **Made:** ${renders.provenance.made}, with ${renders.provenance.tool}`,
    `- **Rights:** ${renders.provenance.rights}`,
    `- **Served as:** ${renders.widths.join(", ")} px wide, re-encoded as AVIF and WebP (one ${renders.formats.fallbackWidth} px JPEG fallback), metadata removed`,
    "- **Used for:** the demonstration shop only (`demo-` products), in the isolated demonstration database",
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// verify
// ---------------------------------------------------------------------------

/** Every problem with the served images, or an empty list. */
export async function verifyManifest(
  manifest: Manifest,
  renders: RenderManifest,
  imagesDir: string = PUBLIC_IMAGES,
): Promise<string[]> {
  const problems: string[] = [];
  const keys = new Set<string>();
  const expected = new Set<string>();

  async function checkFiles(files: readonly GeneratedFile[]): Promise<void> {
    for (const file of files) {
      expected.add(file.file);
      const full = path.join(imagesDir, file.file);
      if (!existsSync(full)) {
        problems.push(`${file.file}: missing`);
        continue;
      }
      const data = readFileSync(full);
      if (data.length === 0 || data.length !== file.bytes)
        problems.push(`${file.file}: size differs`);
      if (sha("sha256", data) !== file.sha256) problems.push(`${file.file}: checksum differs`);
      const meta = await sharp(data).metadata();
      const format = meta.format === "heif" ? "avif" : meta.format === "jpeg" ? "jpg" : meta.format;
      if (format !== file.format || meta.width !== file.width || meta.height !== file.height) {
        problems.push(`${file.file}: decodes as ${meta.format} ${meta.width}×${meta.height}`);
      }
      if (meta.exif !== undefined || meta.xmp !== undefined)
        problems.push(`${file.file}: metadata not removed`);
    }
  }

  for (const asset of manifest.assets) {
    if (!ASSET_KEY.test(asset.key)) problems.push(`${asset.key}: invalid key`);
    if (keys.has(asset.key)) problems.push(`${asset.key}: duplicate key`);
    keys.add(asset.key);
    if (!asset.alt.trim()) problems.push(`${asset.key}: missing alt text`);
    if (
      asset.category === "demo" &&
      !asset.alt.startsWith("Demonstration image, not this product:")
    ) {
      problems.push(`${asset.key}: demonstration alt text must say it is not the product`);
    }
    if (asset.license.attributionRequired && !asset.creator.trim())
      problems.push(`${asset.key}: attribution required but no creator`);
    // Reference and demonstration images come from Commons; the studio's own
    // photography points to its record of the photographer's written permission.
    const expectedSource =
      asset.category === "project" ? "https://" : "https://commons.wikimedia.org/";
    if (
      !asset.license.url.startsWith("https://") ||
      !asset.source.page.startsWith(expectedSource)
    ) {
      problems.push(
        `${asset.key}: licence or source URL is not an https link to the expected site`,
      );
    }
    if (asset.evidence.length === 0) problems.push(`${asset.key}: no licence evidence recorded`);
    if (asset.generated === undefined) {
      problems.push(`${asset.key}: not built`);
      continue;
    }
    await checkFiles(asset.generated.files);
  }

  for (const asset of renders.assets) {
    if (!ASSET_KEY.test(asset.key) || !asset.key.startsWith(RENDER_PREFIX)) {
      problems.push(`${asset.key}: invalid key for a render`);
    }
    if (keys.has(asset.key)) problems.push(`${asset.key}: duplicate key`);
    keys.add(asset.key);
    if (!asset.alt.startsWith(RENDER_ALT)) {
      problems.push(`${asset.key}: alt text must say it is a computer-generated demonstration`);
    }
    if (asset.generated === undefined) {
      problems.push(`${asset.key}: not built`);
      continue;
    }
    await checkFiles(asset.generated.files);
  }
  if (renders.assets.length > 0 && renders.provenance.rights.trim() === "") {
    problems.push("renders.json: no rights statement");
  }

  // Nothing may be served from /images without a manifest entry.
  if (existsSync(imagesDir)) {
    for (const entry of readdirSync(imagesDir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const relative = path
        .relative(imagesDir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/");
      if (!expected.has(relative)) problems.push(`${relative}: served file with no manifest entry`);
    }
  }
  return problems;
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const manifest = readManifest();
  const renders = readRenders();
  if (command === "fetch") {
    await fetchOriginals(manifest);
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  } else if (command === "build") {
    // Optional prefixes (`build studio/`) rebuild only those assets; the others keep their files.
    const only = process.argv.slice(3);
    for (const asset of manifest.assets) {
      if (only.length === 0 || only.some((prefix) => asset.key.startsWith(prefix))) {
        await buildAsset(asset);
      }
    }
    for (const asset of renders.assets) {
      if (only.length === 0 || only.some((prefix) => asset.key.startsWith(prefix))) {
        await buildRender(renders, asset);
      }
    }
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(RENDERS_PATH, rendersJson(renders));
    writeFileSync(CREDITS_PATH, creditsMarkdown(manifest, renders));
    console.log(`wrote    ${path.relative(FRONTEND, CREDITS_PATH)}`);
  } else if (command === "renders") {
    const folder = process.argv[3];
    if (folder === undefined) throw new Error("Usage: node scripts/media.ts renders <folder>");
    await takeRenders(renders, folder);
    const unbuilt = renders.assets.filter((asset) => asset.generated === undefined);
    // Encoding is slow and each picture is independent. Saved as it goes, so it can be resumed.
    const waiting = [...unbuilt];
    const worker = async () => {
      for (let asset = waiting.shift(); asset !== undefined; asset = waiting.shift()) {
        await buildRender(renders, asset);
        console.log(asset.key);
        writeFileSync(RENDERS_PATH, rendersJson(renders));
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    writeFileSync(RENDERS_PATH, rendersJson(renders));
    writeFileSync(CREDITS_PATH, creditsMarkdown(manifest, renders));
    console.log(`${renders.assets.length} renders recorded, ${unbuilt.length} built now.`);
  } else if (command === "import") {
    const outcome = await importOriginals(manifest);
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(IMPORT_CHECKLIST_PATH, importChecklist(manifest));
    for (const item of outcome.imported) console.log(`imported ${item.key}  ← ${item.file}`);
    for (const item of outcome.alreadyPresent)
      console.log(`have     ${item.key}  (${item.file} is the same file)`);
    for (const item of outcome.rejected) console.error(`REJECTED ${item.file}: ${item.reason}`);
    console.log(
      `${outcome.imported.length} imported, ${outcome.rejected.length} rejected, ${outcome.missing.length} still missing${
        outcome.missing.length === 0 ? "" : `: ${outcome.missing.join(", ")}`
      }`,
    );
    if (outcome.rejected.length > 0) process.exitCode = 1;
  } else if (command === "checklist") {
    writeFileSync(IMPORT_CHECKLIST_PATH, importChecklist(manifest));
    console.log(`wrote    ${path.relative(FRONTEND, IMPORT_CHECKLIST_PATH)}`);
  } else if (command === "verify") {
    const problems = await verifyManifest(manifest, renders);
    const assets = [...manifest.assets, ...renders.assets];
    const files = assets.reduce((sum, asset) => sum + (asset.generated?.files.length ?? 0), 0);
    if (problems.length > 0) {
      for (const problem of problems) console.error(`  ${problem}`);
      process.exitCode = 1;
    } else {
      console.log(
        `${assets.length} assets (${renders.assets.length} of them renders), ${files} files: all present, decodable and matching the manifest.`,
      );
    }
  } else {
    console.error("Usage: node scripts/media.ts <fetch|import|checklist|renders|build|verify>");
    process.exitCode = 1;
  }
  if (!statSync(MANIFEST_PATH).isFile()) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
