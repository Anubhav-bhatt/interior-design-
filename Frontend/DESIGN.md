# Design system: Spatial Cinema (Phase 08)

How the site's visual language is built, and the rules that keep it consistent. The direction is described in [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md). The values live only in [`app/styles/tokens.css`](app/styles/tokens.css).

**The idea.** The site behaves like a calm architectural exhibition. Photography of space, light and material carries the identity; typography is a quiet light serif set large; the interface recedes. Motion exists to say where things come from and where they go, never to decorate.

**Three tests for every change.**

1. Does it make the studio's work easier to see or to enquire about?
2. Would it still look considered with one more element removed?
3. Is it true? (See "Rules that must not be broken".)

## Colour

Measured against WCAG 2.2 (normal text 4.5:1; large text and interface marks 3:1).

| Token           | Value     | Role                                                  |
| --------------- | --------- | ----------------------------------------------------- |
| `ivory`         | `#F3F0EA` | Page background (Architectural Ivory)                 |
| `gallery`       | `#FBFAF7` | Raised surfaces, form fields, notices (Gallery White) |
| `stone`         | `#D6D0C6` | Image beds and placeholders, the enquiry band         |
| `graphite`      | `#20211F` | Text, dark sections, primary buttons                  |
| `graphite-soft` | `#2A2B28` | Raised surfaces on dark                               |
| `mist`          | `#5F5E58` | Secondary text on light                               |
| `dim`           | `#AEAAA1` | Secondary text on dark only                           |
| `olive`         | `#596158` | The one accent: focus, hover, current page, selection |
| `bronze`        | `#A3917B` | Hairlines and ornament on light; text only on dark    |
| `alert`         | `#8B3A2F` | Errors and problems only                              |
| `line`          | `#D9D4CB` | Hairlines on light (decorative)                       |
| `line-dark`     | 16% ivory | Hairlines on dark (decorative)                        |
| `rule`          | `#85827B` | Form field lines and checkboxes                       |

| Foreground → background |     Ratio | Allowed use                       |
| ----------------------- | --------: | --------------------------------- |
| graphite → ivory        |      14.2 | All text                          |
| graphite → stone        |      10.6 | All text (the enquiry band)       |
| mist → ivory            |       5.7 | Secondary text, captions, credits |
| olive → ivory           |       5.6 | Accent text, focus ring           |
| alert → ivory / gallery | 6.7 / 7.3 | Error text and borders            |
| ivory → graphite        |      14.2 | Text on dark                      |
| dim → graphite          |       7.0 | Secondary text on dark            |
| bronze → graphite       |       5.3 | Accent text on dark               |
| rule → ivory            |       3.4 | Control outlines, never text      |
| bronze → ivory          |       2.7 | Decorative only                   |
| mist → stone            |       4.2 | Not for text: use graphite there  |

**Proportions.** About 85% ivory and gallery, 10–15% graphite (one dark band per long page, the footer), accents under 2%. Never two accent colours in one view. No gradients except the two dark shades that keep text legible over the homepage photograph (see "Text over photographs").

### Text over photographs

A photograph has no fixed colour, so text set over one is checked by measurement, not by eye. Only the homepage sets text over a photograph. Both shades are near-black, `#121311` at the opacities given.

- **Hero scrim (phones):** falling from 55% at the top (behind the header) to clear at 18%, then rising through 50% (at 38%) and 86% (at 64%) to 92% at the foot, where the text sits.
- **Hero scrim (768px and wider):** a shade from the left edge, 62% → 40% (at 36%) → clear (at 58%), behind the text column, over a vertical shade: 50% at the top, clear from 24% to 42%, 84% at the foot. The right of the photograph stays clear.
- **Header over the photograph:** its own shade, 62% → 34% → clear, plus a soft text shadow, so its links read even where the photograph is bright. Drawn inside the border box, so no line shows beneath it.
- **Text colours:** everything over the photograph is solid ivory, including the label and the credit (`Credit tone="photo"`). `dim` is not used there: over a photograph it fell below 4.5:1.
- **Measured (Phase 08.1)** at the eight test viewports, 320×568 to 1920×1080, plus an upright tablet (834×1194). Method: the boxes of each line of text are recorded, all text is hidden (no colour, shadow or underline), and the 95th-percentile luminance of the photograph inside those boxes is taken as the background. Worst cases: label 6.0:1 (upright tablet), headline 10.3:1, "Explore projects" 14.7:1, credit 7.0:1, navigation links 5.8:1, "Menu" 14.5:1. All pass AA (4.5:1; 3:1 for the headline).
- **Changing the hero photograph** means measuring again the same way; a darker or busier photograph can need a different scrim.

**Legacy names.** The shop and account components (Phases 04–07) use the earlier names `porcelain`, `paper`, `sand`, `espresso`, `charcoal`, `muted`, `oxblood`, `brass`, `taupe` and `sage`. They are aliases of the new palette in `tokens.css`, so the secondary shop shares the studio's identity without being rewritten. New code uses the new names. The shop's error messages use `alert`, not the old accent.

## Type

Two families, both already self-hosted: **Newsreader** (variable serif) for anything editorial, set light (300) at display sizes; **Manrope** for the interface. No third family.

| Token            | Size (phone → wide)     | Use                                                  |
| ---------------- | ----------------------- | ---------------------------------------------------- |
| `text-hero`      | 46 → 120px              | The homepage headline only                           |
| `text-h1`        | 42 → 96px               | Page titles                                          |
| `text-h2`        | 32 → 60px               | Section headings, discipline names, "Next" project   |
| `text-statement` | 24 → 42px               | Editorial statements and project introductions       |
| `text-h3`        | 20 → 26px               | Project and list titles                              |
| `text-lead`      | 17 → 20px               | One-paragraph introductions                          |
| `text-body`      | 16px                    | Running text                                         |
| `text-small`     | 14px                    | Interface text, navigation, captions                 |
| `text-label`     | 12px                    | Credits, hints, legal                                |
| `meta` utility   | 12px, uppercase, 0.14em | Section labels and project metadata, never sentences |

The shop keeps its own scale (`text-title`, `text-product`, `text-price`, `text-card`, `text-display`).

- **Leading** tightens as size grows (0.94 for the hero, 1.65 for body).
- **Measure:** statements at most 58rem (`max-w-statement`), paragraphs about 34–44ch.
- **Balance:** headings use `text-balance`, long statements `text-pretty`.
- **Uppercase** only in the wordmark and the `meta` labels.

## Space and layout

- **Frames:** `shell` (1440px, the shop) and `shell-wide` (1760px, the studio), both with the responsive gutter (16 → 64px).
- **Chapters:** studio sections are separated by `py-chapter` (80 → 176px). Inside a section, spacing is tight; the generosity is between sections.
- **Grid:** 12 columns from 768px. Editorial layouts are asymmetric: a wide image (7 columns) against a narrow one (4 columns) set lower, then the reverse (`components/studio/grid.ts`). On phones every card is full width, in reading order.
- **Header:** 56px on phones, 64px from 768px.

## Navigation

- **Desktop:** the wordmark on the left; Projects · Expertise · Studio · Contact on the right; a hairline; then "Shop" in a lighter weight. The current page is underlined. On shop pages Search, Account and Bag follow; on studio pages the bag appears only when it holds something.
- **Over the homepage photograph:** the header shows the photograph through a graphite shade, with ivory text, and becomes solid ivory once the photograph has scrolled beneath it (an IntersectionObserver on a sentinel; no scroll listener). Without JavaScript it is solid from the start.
- **Phones:** wordmark and a "Menu" text button. The menu is a right-hand drawer (native popover): the four destinations in 20–26px serif rows, then Shop, Collections, Account (and Search on shop pages), then a solid "Discuss a project" button and Image credits. It opens and closes with a short slide and fade; Escape, an outside tap or following a link closes it and returns focus.

## Studio components

| Component                   | Pattern                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Picture`                   | Every studio photograph: reserved frame, AVIF/WebP/JPEG sources, optional phone crop (art direction), `priority` preload, stone placeholder if a file is missing                                                                                                                                                                                                                                                                |
| `ProjectCard`               | Photograph (3:2 or 4:5), serif title, one `meta` line ("Residential · Concept study"). Nothing hidden until hover                                                                                                                                                                                                                                                                                                               |
| `TextAction`                | The one call-to-action style: text on a hairline that retracts and redraws, arrow that moves 4px. 44px target                                                                                                                                                                                                                                                                                                                   |
| `SectionLabel`              | `meta` text above a heading                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Credit`                    | "Reference photograph by {name}, {licence}" for licensed reference photography; "Photograph by {name}" for the studio's own project photography. Links to /image-credits. Tone `light` (mist), `dark` (dim) or `photo` (ivory, over a photograph)                                                                                                                                                                               |
| `ConceptNotice`             | Olive rule, one sentence: concept studies are not completed projects                                                                                                                                                                                                                                                                                                                                                            |
| `DraftNote`                 | Shown while `site.draftContent` is true on pages whose copy awaits the studio's confirmation                                                                                                                                                                                                                                                                                                                                    |
| `EnquiryBand`               | Stone band at the foot of studio pages: a question in `text-h2` and "Request a consultation", or the page's own invitation (a studio appointment, a property visit)                                                                                                                                                                                                                                                             |
| Project page spreads        | `full` (one landscape across the gallery), `offset` (image to one side, text beside it), `pair` (two portraits, the second set lower), `text`                                                                                                                                                                                                                                                                                   |
| Disciplines list (homepage) | Dark band; rows of serif names with one-line summaries; on pointer devices a preview panel shows the hovered row's photograph (CSS `:has()`)                                                                                                                                                                                                                                                                                    |
| Contact form                | One page, no panel (Phase 11A). Left: label, `text-h1`, one sentence, one photograph that meets the page edge. Right: labels in `mist` above fields drawn as a single hairline, which a 2px line crosses on focus; square checkboxes for interests; budget, size and date behind one quiet line; consent; one solid button. Errors are a sentence under the field. Photograph beside the title on tablets, a 3:2 band on phones |
| Legal reading page          | /privacy, /terms, /cookies: a narrow title column (label, title, one-line summary, Draft note while unapproved) beside one column of `text-h3` headings and body text; tables only where the content is tabular (cookies); a quiet row of links to the other documents                                                                                                                                                          |

**Buttons.** Only two solid buttons exist on studio pages: "Request a Consultation" and the menu's "Discuss a project". Everything else is a `TextAction` or a plain link. Corners are square (2px radius at most); there are no shadows.

## Motion

All motion is CSS (transitions, keyframes, IntersectionObserver for timing), plus the View Transitions API for project navigation. No animation library is loaded.

| Moment                 | What moves                                                                                                                                | Duration, easing                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Hero entrance          | The photograph's aperture widens (clip-path) while it settles from 110%; headline lines rise within their masks; label and action fade up | 1.6–2.4s image, 1.1s lines, `ease-cinema`; never blocks interaction |
| Scroll reveal (text)   | Opacity and a 2rem rise                                                                                                                   | 1.0–1.2s, `ease-cinema`, staggered 80–120ms                         |
| Scroll reveal (images) | Opens from its lower edge (clip-path) while the image settles from 108%                                                                   | 1.4–1.8s, `ease-cinema`                                             |
| Project hover          | The photograph approaches 3.5%; the title's underline draws                                                                               | 1.4s / 0.4s; pointer devices only                                   |
| Project navigation     | The card's photograph morphs into the project's cover (shared element); the page crossfades                                               | 0.7s / 0.36s                                                        |
| Header                 | Background and colour change over the hero                                                                                                | 0.5s                                                                |
| Menu drawer            | Slides 24px and fades, in and out                                                                                                         | 0.4s                                                                |
| Links and actions      | Underline draws; arrow nudges                                                                                                             | 0.4–0.6s                                                            |

Rules:

- **Nothing waits for motion.** The hero photograph is visible from the first frame (only its aperture changes); the headline is real text in the HTML; navigation works immediately.
- **Nothing is hidden without JavaScript.** Reveal states apply only after hydration (`html.reveal-ready`), only to content below the first screen, and are applied instantly; only the reveal animates. Printing shows everything.
- **Reduced motion** (`prefers-reduced-motion: reduce`) removes all of it: no reveal hiding, no hero animation, no view transitions, no smooth scrolling.
- **No scroll-jacking, no smooth-scroll engine, no cursor followers, no loaders, no WebGL.**
- **View transitions** use React Router's `viewTransition` option, confined to `components/studio/transitions.ts`. React Router 8.5 deprecates it in favour of React's `<ViewTransition>`, which needs the router's `useTransitions` mode; that switch affects every navigation in the shop too, so it is left for a phase that can regression-test it.

## Photography

- **Only licensed photographs**, each listed in `media/manifest.json` with its source, creator, licence evidence and checksums, and credited on `/image-credits`.
- **Every reference photograph on a studio page carries its credit** ("Reference photograph by …") as a caption, or on cards through the projects page's notice and the project page's captions.
- **Crops:** the pipeline keeps each photograph's own proportions and makes named alternates where a layout needs them (`portrait` 4:5 for cards, the expertise panels and paired photographs in project pages; `tall` 3:4 for the hero on phones and on tablets held upright). Layouts crop further with `object-fit`, anchored with `focus`. A frame of a different proportion from its file is cut from the file's middle and enlarged, so a layout that frames a landscape as a portrait uses the `portrait` crop; `Picture`'s `narrowWhen="narrow-or-portrait"` applies a crop to upright screens too.
- **Sharpness:** each photograph is checked at every test viewport for the file the browser actually chose against its displayed size (at 2× on phones and 1440px and wider). Accepted softness, by choice: the phone hero (about 1.3× enlarged, to keep the first image light) and full-width photographs on 1920px screens at 2× (1.4×; a sharp file would be 3,520px wide).
- **Loading:** exactly one `priority` image per page (the hero, the first project card, the project cover), preloaded with mutually exclusive media queries when art-directed; the rest lazy.
- **Placeholders:** a missing file shows a stone panel of the same proportion, never a broken image or an invented picture.

## Shop components (Phases 04–07, unchanged in function)

The shop keeps its components and rules, re-skinned by the token aliases: compact product cards (4:5, serif name, price), the discovery toolbar and filter drawer, the product gallery with zoom, variant chips, Add to bag, the bag drawer and `/cart`, and the account forms. Their detailed rules (control heights, working states, the bag's subtotal wording, the no-checkout rule) are unchanged from Phase 07; see PHASE_LOG.md, Phases 05.1–07.

**Phase 11A.** "Shop" opens with a line of category names and a three-column grid with more air; collections show a staggered cover each; a product ends with up to four pieces from its collection. Demonstration pieces are announced once per page in a sentence, not by badges.

## Homepage sequence (Phase 09)

Five sections, in this order, and no more:

1. **Hero:** one photograph, the studio's discipline, the headline (the profile's tagline, in two balanced lines) and one action, "Explore projects". Enquiring is reached from the header's "Contact" and further down.
2. **Selected studies:** the work first.
3. **The studio:** one statement of philosophy, with "About the studio".
4. **Expertise:** the dark band. Its preview rests on a photograph not already shown on the page.
5. **Enquiry band.**

Then the footer. A new section must replace one of these, not add to them.

## Rules that must not be broken

- **Every business fact comes from the business profile** (`lib/business/profile.ts`). A missing fact is never shown or guessed; a draft is shown only where the page marks drafts. No component hard-codes the studio's name, contact details or people.

- **No invented work.** The portfolio shows only `concept_study` entries until a completed commission is supplied with the studio's own photography and the client's approval. A concept study never carries a year, a location or a client; the content schema refuses them.
- **Reference photography is labelled as such** wherever it appears. Nothing implies a photograph shows the studio's work.
- **No invented credentials:** no awards, clients, testimonials, ratings, team members, years of practice, addresses or phone numbers. Structured data states only what the page states.
- **Draft copy is marked** while `site.draftContent` is true (Expertise and Studio).
- **"Received" means stored.** The contact form says an enquiry was received only when the API has stored it; nothing claims an email was sent.
- **Demonstration images** (the shop's synthetic products) never appear on studio pages; `photos.server.ts` accepts only `editorial` images.
- **The shop stays secondary:** never in the hero, never in the primary group of the navigation.
- **Accent discipline:** olive for interaction states, alert for errors, bronze only on dark.
