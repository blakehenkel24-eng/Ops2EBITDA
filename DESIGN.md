# Design: Ops2EBITDA

The locked system: **Brand Guidelines Vol. 02** (Nov 2026). It replaces Vol. 01 (Newsreader, Geist, JetBrains Mono, ochre 2), the Rethink Sans display and the navy/teal/plum chart set. Every page and every Hallmark run reads this first. Change it on purpose; the file is the rule. Tokens live in `app/globals.css` (`@theme`); composition lives in `app/site.css`; chart tokens in `lib/atlas/chart-spec.ts`. Rationale: `docs/brand-study.md`.

## Foundation
- **Thesis:** Operations become EBITDA.
- **Onliness:** the only PE research desk that turns operating evidence into an EBITDA view, with a receipt for every claim.
- **Enemy:** conviction without receipts (slideware, uncited AI summaries, consultant boilerplate).
- **Personality:** authoritative (earned, not announced), operator-grade, editorial.
- **Two distinctive assets, used the same way every time:**
  1. **The operator "2"**: the bold italic cobalt 2 in the wordmark, the pivot from operations to EBITDA.
  2. **The bridge**: a four-step EBITDA bridge glyph (`BridgeMark` in `components/icons.tsx`: start bar, two lifts, the result). The product mark, launcher, chat brand and, next, progress and section dividers.
- **Signature feature: Receipts.** Every figure carries its verbatim quote, source and date. The companion sans (Libre Franklin) sets every receipt.

## Visual position

An operating terminal for private equity: technical, institutional, current. Bridge is the main attraction. The paid toolkit was removed (Nov 2026); a blog may take its place later. Precision over ornament. Deep navy ink on cool white, one cobalt signal, dense indexes of real content, and the product (Bridge) shown working rather than described. Every claim on a marketing page is paired with proof beside it.

## System
- Genre: modern-minimal · Theme: brand (navy and slate kept, sharpened)
- Shape: Split Studio. Text on the left, proof on the right (an Atlas answer, briefing tiles, the operating steps), the proof keeping its side.
- Hero: Corridor (one centred column, display head, two actions). Nav: edge-aligned bar. Footer: a navy statement over the links.
- Axes: light / editorial serif / chromatic blue · posture: restrained, with navy field bands.

## Colour
- Canvas `--color-bone` oklch(98.4% 0.004 255); surfaces `--color-paper`; wells `--color-paper-2`, `--color-paper-3`.
- Ink `--color-ink` oklch(19% 0.032 258), secondary `--color-ink-2`, muted `--color-stone`. Rules `--color-line`, `--color-rule`.
- Paper stays cool (hue 255, chroma under 0.01). Never cream: cream + serif + orange is the default AI look, and navy-everywhere is the default finance look.
- Signal `--color-accent` oklch(50% 0.19 260), cobalt taken from the blue 2 in the wordmark. Links, focus, active states, numerals. Never a large fill.
- Ochre (`--color-amber`) survives only inside data: deltas, KPI change, the line over bars. Never chrome, never a brand fill.
- Charts: cobalt, navy, ochre, light cobalt, slate, then muted teal and plum (`ATLAS_CHART_COLORS`). Same order in the app, PNG export and workbooks.
- Navy field `--color-navy` for the Atlas band, the footer and the primary button; `--color-on-navy`, `--color-on-navy-muted`, `--color-signal` on it.
- Subtle ambient grids (4 to 9% accent, masked to fade) behind the hero and the navy band are part of the brand; keep them. No gradients, glows or stacked shadows on components.

## Type
- Wordmark: the original logo, kept as is. "Ops2EBITDA" in Cambria/Georgia at 500 with the 2 in bold italic `--color-wordmark-two` oklch(60% 0.21 248) and its faint same-colour halo. On navy, the letters turn `--color-on-navy` and the 2 stays blue.
- **One serif family.** Cambria sets the wordmark, every heading and the body; Caladea (its metric-compatible open twin, via next/font) loads for machines without Cambria. No sans display face.
- Display: Cambria 700, tracking 0 to -0.015em (serif needs less than a grotesk), tight leading. All headings.
- Body: Cambria 400/700. Body 16px minimum, reading copy 17px at 1.75. Medium weights render as regular; use 700 for emphasis.
- Companion sans: Libre Franklin (open Franklin Gothic, via next/font), for figures, prices, step and chapter numerals, receipts, source tags and small meta, with tabular figures in tables. No monospace anywhere on the site (IBM Plex Mono cut Nov 2026: it read as generated).
- Excel and Word deliverables: Cambria for text, Franklin Gothic for figures (Helvetica in PDF), Vol. 02 colours. The `ops2ebitda-brand` workbook skill still carries Vol. 01 (ochre, Calibri) and needs updating to match.
- Labels, table heads, nav links and meta: the body face, a step smaller, sentence case, untracked. No uppercase tracked labels and no eyebrows over headings; a label that adds information becomes a bold lead-in of the paragraph instead.

## Layout
- One container: `.wrap`, 1440px max, 64px gutters (24px under 60rem, 16px under 40rem).
- Sections part by 120px; bands change paper edge to edge. Splits run 5/7 or 6/6 and stack under 60rem.
- Knowledge base items are tiles: a grid of 3 (2 beside other content), 12px radius, one border, a cobalt tag only where it tells items apart (playbook category, KPI function; none on fundamentals or industries), title, three-line summary, "Open briefing" foot with playbook difficulty. Hover darkens the border, no lift. Search results and short link lists are ruled rows.
- Articles: a sticky contents rail beside a 72ch column; chapters numbered by CSS counters.

## Icons
- Phosphor at light weight, through `components/icons.tsx` only. No sparkles, circuit brains, orbs or stacked layers. The product mark is the bridge glyph (`BridgeMark`, exported as `ResearchMark` too); AI for PE is a compass. No floating AI bubbles: the site launcher is a small "Ask Bridge" text control with the glyph.

## Interaction
- One filled primary per page (navy, cobalt on hover); secondaries outlined or text links. Pills for controls only. The nav's one action is Bridge (a small filled navy pill).
- Focus is a 2px `--color-focus` outline, instant. Motion is colour and a 2px arrow nudge, 120 to 220ms, `transform` and `opacity` only, off under reduced motion.

## Bridge full-page research chat

The research product is **Bridge**; the endorsed form is **Bridge by Ops2EBITDA** (`PRODUCT_ENDORSED`) for titles, covers and first mentions. Renamed from Atlas IQ, then BridgeIQ (Nov 2026), to keep the EBITDA-bridge meaning and drop the Capital IQ echo. `/atlas-iq` and `/bridgeiq` redirect permanently to `/bridge`. Name, slug and path live in `lib/product.ts`; never hard-code them. Old localStorage keys keep their `bridgeiq-` prefix so saved history survives.

Bridge inherits the site tokens and faces from `app/globals.css` rather than defining a separate palette. Keep the open answer layout, rounded composer, copyable tables and compact research progress. Labels follow the same sentence-case rule.

**Chat chrome (settled in Vol. 02, matching the build):** on `/bridge/chat` the site header steps aside and one chat header carries the wordmark, the bridge mark, the thread title and thread actions. History lives in a light `--color-paper-2` drawer, not a navy sidebar. Focus is the cobalt `--color-focus` ring; the composer is white with a cobalt focus border. The masked grid stays behind the empty state only. Elsewhere on the site the header stays visible with Bridge as the nav action. Document Studio is deferred: keep its unfinished implementation out of current navigation and chat rendering until it is explicitly reintroduced.

## Brand system in the product (Vol. 02 build, Nov 2026)
- **Shared copy** lives in `lib/brand.ts`: `BRAND_THESIS`, `BRAND_ONLINESS`, `RECEIPT` labels, `receiptCount`, `BRIDGE_SECTION_TITLE`, `memoNumber`/`memoLabel`. Never retype them in components.
- **Report cover:** the wordmark, report type and date, the title and the receipt count. No memo serial numbers, type tags or taglines on covers or tiles (cut Nov 2026: they read as generated; the bar is McKinsey or BCG restraint). A small bridge-mark rule divides top-level sections.
- **Receipts:** citation chips read "Receipt N", the hovercard header is "Receipt · verified quote", the sources panel is "Receipts". Never "Sources" or "Citations" in product chrome.
- **EBITDA bridge:** every report ends with "From operations to EBITDA", a fenced ```bridge block rendered as a flat waterfall: start and end bars navy, lifts cobalt, drags ochre, values in the sans, tagged "Sourced" or "Illustrative". Unsourced levers are always labelled illustrative.
- **Progress:** stages draw as bars stepping up (done cobalt, current pulsing in opacity, pending line colour); static under reduced motion. Status lines in the operator voice, using real counts only.
- **Site proof:** `/samples` (frozen real memos, receipts on) and `/method` (how a memo is built, what is verified vs inferred). Knowledge base tiles carry title, summary and read time (no "Briefing NN" serials); detail pages keep one pull-quote from the briefing's own text.
- **Distribution:** favicon and app icons are the operator "2" (`public/brand/`); share cards are `/api/og/site`, `/api/og/bridge`, `/api/og/briefing`; LinkedIn, email signature and the Vol. 02 workbook skill live in `docs/brand/`.
- **Constraint:** do not add `opengraph-image`, `icon`, `apple-icon`, `sitemap` or `robots` metadata files. Next 16's metadata-route loader breaks on the apostrophe in this checkout's path; use `/api/og/*` routes through metadata, static icons, and the route handlers at `app/sitemap.xml/` and `app/robots.txt/`.

