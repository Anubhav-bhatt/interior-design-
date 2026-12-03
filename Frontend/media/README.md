# Media

Every image the site serves from `/images/` is listed in `manifest.json`. Nothing else may be served there: `npm run media:verify` and the test suite fail on any file without an entry.

| File                | What it is                                                                                                                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`     | Source of truth. Per image: storage key, category, alt text, source page and file, Commons SHA-1, creator, licence, licence evidence, retrieval date, crop, widths, uses, and (written by the build) every generated file with its size and SHA-256 |
| `CREDITS.md`        | Human-readable licensing record, generated from the manifest. Do not edit by hand                                                                                                                                                                   |
| `originals/`        | Full-size downloads. Git-ignored; re-downloadable and checksum-verified from the manifest                                                                                                                                                           |
| `../public/images/` | The served derivatives. Committed, so the site builds without network access                                                                                                                                                                        |

## Categories

| Category    | Meaning                                                                                                                                 | Where it may appear                                                                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editorial` | Reference photography of other spaces, light and materials (Phase 08: `studio/…`). Never presented as the studio's work or as a product | The studio's pages, always with the credit "Reference photograph by …"; concept studies; the only category `lib/studio/photos.server.ts` accepts                        |
| `demo`      | Licensed example imagery for **synthetic test products** in development. Never a photograph of the product                              | Only on products whose slug starts with `synthetic-`. Always labelled "Demonstration image" on screen, and its alt text begins "Demonstration image, not this product:" |
| `project`   | The studio's own photography of a completed commission, with the photographer's written permission (Phase 09)                           | Only that commission's pages, credited "Photograph by …"; never a concept study                                                                                         |
| `product`   | Photography of the actual merchandise, supplied or authorised by the owner                                                              | Product galleries (none yet)                                                                                                                                            |

## Naming

- Storage keys are lowercase words with `/`, `-`, `_` or `.` separators, for example `demo/woven-jute.jpg`. They match the pattern PostgreSQL enforces on `product_media.storage_key`.
- Derivatives are `<key without extension>.w<width>.<avif|webp|jpg>`, for example `demo/woven-jute.w800.avif`.

## Derivatives

**Product and demonstration images** are cropped to 4:5, the proportion of every shop image box, around the manifest's focus point.

**Editorial images** (Phase 08) keep their own proportions (`crop.aspect: null`); layouts crop them with `object-fit`. Where a layout needs a different proportion at a much smaller size, the asset lists **alternates**, each a named crop with its own focus and widths, served as `<stem>.<name>.w<width>.<format>`:

| Alternate  | Proportion | Used by                                                                                                 |
| ---------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| `portrait` | 4:5        | Portrait project cards, the expertise panels, phone project covers, paired photographs on project pages |
| `tall`     | 3:4        | The homepage photograph on phones and on tablets held upright                                           |

Editorial widths: 640, 1024, 1600 and 2048 px for landscapes, plus 2560 for the homepage photograph (960–2560) and for photographs shown across a project page (covers and full spreads); 480–1600 for portrait originals; 480–1200 for alternates, 1600 where an alternate fills a large frame (paired portraits, the upright hero). `formats.avifMaxWidth` and `formats.fallbackWidth` set the AVIF ceiling and the single JPEG per asset.

Shop widths, each because a layout uses it:

| Width     | Used by                                                               |
| --------- | --------------------------------------------------------------------- |
| 240       | Gallery thumbnails (5 rem at up to 3×)                                |
| 480       | Product cards on phones                                               |
| 800       | Cards on desktop, galleries on phones at 2×; the single JPEG fallback |
| 1200      | Galleries and the hero on phones at 3×                                |
| 1600      | Desktop galleries and the hero at 2×                                  |
| 2000–2400 | Zoom view only, in WebP (the zoom view does not use AVIF)             |

Formats: AVIF (quality 52) and WebP (quality 76) at every layout width (AVIF up to `formats.avifMaxWidth`, 1,600 px by default, above which the shop's zoom files are WebP only), plus one JPEG fallback (800 px by default) for browsers without either. All metadata is removed and colours are converted to sRGB. Nothing is upscaled; widths larger than the crop are refused.

## Commands

```sh
npm run media:fetch     --workspace Frontend   # download originals listed in the manifest
npm run media:import    --workspace Frontend   # check originals a person downloaded into media/import
npm run media:checklist --workspace Frontend   # rewrite media/import/README.md (what is still needed)
npm run media:build     --workspace Frontend   # crop, resize, encode; update manifest and CREDITS.md
npm run media:verify    --workspace Frontend   # check every served file against the manifest
```

### Importing originals downloaded by a person

When automated downloads are refused (Wikimedia rate-limited this network in Phase 08), the originals can be downloaded in a browser instead:

1. `media/import/README.md` lists every studio photograph still needed: source page, required file name, creator, licence, use, expected dimensions and size, and the SHA-1 Commons publishes.
2. Save each original (the Commons "Original file") into `media/import/`, under any name.
3. Run `media:import`. It identifies each file by SHA-1 and accepts it only if it decodes completely and matches the recorded dimensions, size and licence record. It rejects, with the reason:
   - re-encoded or edited copies;
   - damaged downloads;
   - non-JPEG files;
   - a file named for one photograph that is another;
   - a second copy of the same photograph.

   Accepted files are copied to `media/originals/`; their SHA-256 and `source.acquired` (method, date, downloaded file name) are recorded in the manifest. Missing photographs are listed, never reported as imported.

4. Run `media:build -- studio/`, then `media:verify` and the tests.

Commons publishes SHA-1, not SHA-256. The checklist therefore states the SHA-1 as the identity check, and the SHA-256 is computed from the verified file at import; no checksum is ever written in advance. A matching checksum proves the file is the one reviewed; the right to use it is the licence and evidence recorded with each entry.

### Downloads from somewhere other than Commons

A byte-identical copy of the reviewed file may come from elsewhere: the photograph's first publisher, or an archive of it. The SHA-1 check is what makes this safe; a copy that differs by a single byte is rejected. Where the files came from is recorded in `media/import/sources.json`, keyed by file name:

```json
{
  "studio__dark-window-dining.jpg": {
    "platform": "Internet Archive (Wayback Machine)",
    "description": "the archived Unsplash original (photo-…), captured 20170708023430",
    "url": "https://web.archive.org/web/20170708023430id_/https://images.unsplash.com/photo-…",
    "captured": "20170708023430"
  }
}
```

`media:import` writes it to `source.acquired` (`method`, `url`, `captured`), separately from `source.page`, which stays the licence source. CREDITS.md shows both: "Downloaded from" and the Commons page that grants the licence.

**Phase 08.1:** with the project owner's authorisation, 22 of the 23 studio originals were downloaded from the Internet Archive's captures of the Unsplash originals (`id_` URLs return the archived bytes unmodified), each kept only if its SHA-1 and size equal the Commons record: 21 from the plain image URL, one (`wall-light-blue-plaster`) from a capture whose only parameter was an analytics tag, which the image service passes through unprocessed. The 23rd (`chairs-in-striped-light`), of which the archive held only resized copies, was downloaded from Commons itself in a single request once Wikimedia's rate limit had lifted. The Internet Archive was used for these files only, at one request every 3 seconds, stopping on any rate limit; the download scripts were one-off tools, not part of this pipeline, and every file entered it through `media:import`.

`fetch` downloads only:

- over HTTPS from `upload.wikimedia.org`, with no redirects;
- from hosts resolving to public addresses;
- JPEGs up to 40 MB, checked by content type and file signature;
- the exact file reviewed, matched against the SHA-1 Commons publishes.

It waits between requests and honours `Retry-After`. Downloaded files are only ever decoded as images.

## Development database

```sh
npm run db:demo-media --workspace Backend -- --confirm
```

Attaches the `demo` images to the synthetic test products in the local `carpet_commerce_dev`, as rows in `product_media`. It:

- refuses production, any other database, products not named `synthetic-…`, and images that are not `demo`;
- runs in one transaction and never deletes;
- moves the fixtures' own records (which point at files that were never created) behind the demonstration images;
- changes nothing when run again.

## Computer-generated demonstration pieces (Phase 11A)

The 48 demonstration pieces are shown by original pictures, not photographs. `media/renders/render.py` models each shape and renders it; `media/renders.json` records where the pictures come from, what they show and their checksums.

```sh
python render.py <folder> --samples 56                    # Blender's bpy module; resumable, about 16 s a picture
npm run media:renders --workspace Frontend -- <folder>    # records, crops to 4:5 and encodes them
npm run media:verify  --workspace Frontend
```

- **Rights:** every shape, surface and light comes from the scripts here: no downloaded model, texture, photograph or brand design. A person should confirm Blender's licence wording on output before the pictures are used beyond a demonstration.
- **Labelled:** every alt text begins "Computer-generated demonstration image:"; every page that shows one says so.
- **Never** replace real product photography with these, and never attach one to a product that can be bought.
- Originals stay in `media/originals` (not committed), and can be rendered again.

## Adding an image

1. Confirm the licence on the source page, and record the evidence. For anything imported to Commons from another site, check that site's licence at the time of publication.
2. Add an entry to `manifest.json` with the Commons file URL and SHA-1 (from the Commons API), creator, licence, evidence, crop focus, widths and use.
3. Run `media:fetch`, then `media:build`. Look at the crop, adjust `crop.focus` if needed, and rebuild.
4. Run `media:verify` and the tests.

Sources: only Wikimedia Commons is automated. Pexels and Unsplash forbid scripted access to their sites outside their APIs (checked 2026-11-14). Images from them need an API key used within their API terms, or a manual download by a person, recorded here like any other source.

**Unsplash photographs imported to Commons** (all the Phase 08 studio photographs) are CC0 only if they were published on Unsplash before **5 June 2017**, when Unsplash changed its licence. Each entry records the evidence:

- the archived Unsplash licence page (2017-04-23) stating CC0;
- an Internet Archive capture of the photo's own page dated before the change, where one exists;
- otherwise, the upload time encoded in the Unsplash image id (`photo-<milliseconds>-…`), and a note that the later Unsplash License would also permit this use.

Photographs uploaded within a few weeks of the change, or with no evidence, were not used. Commons marks most of these imports "review needed"; the evidence above is the project's own check, recorded per file.

**Rate limits.** `fetch` waits 10 seconds between downloads, honours `Retry-After` once, and stops (saying when to retry) rather than retrying repeatedly. Wikimedia asks automated clients to identify themselves with contact details in the User-Agent; this pipeline does not carry any, because none were authorised for sharing, and it can therefore be rate-limited for long periods (Phase 08 waited over two hours). Add a project contact to `USER_AGENT` in `scripts/media.ts` before fetching at scale.

## The studio's own project photography (Phase 09)

Photographs of a completed commission are recorded as `category: "project"`. They are the only photographs a commission may show, and a concept study may never show them (the portfolio's validation refuses both mixes). They are credited "Photograph by …", not "Reference photograph by …".

To add them:

1. **Rights first.** Obtain written permission from the photographer (and, where people or private homes are recognisable, from them) to publish the photographs on the studio's website, and keep it with the studio's records.
2. **Record each photograph** in `manifest.json` like any other entry, with these differences:
   - `category: "project"`, and a key under `projects/<project-slug>/`, for example `projects/house-by-the-lake/living-room.jpg`;
   - `source.platform`: who supplied it (for example "Commissioned photography");
   - `source.page` and `license.url`: an https link to where the studio keeps the written permission. These may be private links; they are not published;
   - `source.commonsSha1`: the SHA-1 of the file the photographer delivered (`shasum -a 1 file.jpg`; the field keeps its historical name), so `media:import` can identify it;
   - `creator` (the photographer), `license.name` (for example "All rights reserved; published with permission"), and `evidence` (what the permission says and when it was given).
3. **Import and build:** save the delivered files in `media/import/`, then run `media:import`, `media:build -- projects/` and `media:verify`.
4. **Publish:** add the project to `app/lib/portfolio/content.server.ts` as a `commission`, with its `publication` record (who approved it, when, and the photography rights), the services delivered, and a year and location only if verified. Then run the tests.

`media:verify` accepts a `project` entry's source link anywhere on https; every other category must point to Commons.

## Real product photography (future)

Images of merchandise for sale must be photographs of that exact product, supplied by the business or its suppliers with written rights to use them. Record them as `category: "product"`, with the owner as the source, and attach them to the product, or to the specific variant they show, through the admin tooling of a later phase. Never use a `demo`, `editorial` or `project` image for a real product.
