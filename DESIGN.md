# Design: Ops2EBITDA

The locked system. Every page and every Hallmark run reads this first. Change it on purpose; the file is the rule. Tokens live in `app/globals.css` (`@theme`); composition lives in `app/site.css`.

## Visual position

An operating terminal for private equity: technical, institutional, current. Atlas IQ is the main attraction; the paid toolkit is secondary and stays quiet (a plain nav link, a compact price table). Precision over ornament. Deep navy ink on cool white, one cobalt signal, dense indexes of real content, and the product (Atlas IQ) shown working rather than described. Every claim on a marketing page is paired with proof beside it.

## System
- Genre: modern-minimal · Theme: brand (navy and slate kept, sharpened)
- Shape: Split Studio. Text on the left, proof on the right (an Atlas answer, an index of briefings, a price table), the proof keeping its side.
- Hero: Corridor (one centred column, display head, two actions). Nav: edge-aligned bar. Footer: a navy statement over the links.
- Axes: light / grotesk-sans / chromatic blue · posture: restrained, with navy field bands.

## Colour
- Canvas `--color-bone` oklch(98.4% 0.004 255); surfaces `--color-paper`; wells `--color-paper-2`, `--color-paper-3`.
- Ink `--color-ink` oklch(19% 0.032 258), secondary `--color-ink-2`, muted `--color-stone`. Rules `--color-line`, `--color-rule`.
- Signal `--color-accent` oklch(50% 0.19 260), cobalt taken from the blue 2 in the wordmark. Links, focus, active states, numerals. Never a large fill.
- Navy field `--color-navy` for the Atlas band, the footer and the primary button; `--color-on-navy`, `--color-on-navy-muted`, `--color-signal` on it.
- Subtle ambient grids (4 to 9% accent, masked to fade) behind the hero and the navy band are part of the brand; keep them. No gradients, glows or stacked shadows on components.

## Type
- Display: Rethink Sans 600, tracking -0.025 to -0.045em, tight leading. All headings.
- Body: IBM Plex Sans 400/500/600 (self-hosted in `public/fonts`). Body 16px minimum, reading copy 17px at 1.75.
- Data: IBM Plex Mono, only for figures, prices, step and chapter numerals, and source tags.
- Labels, table heads, nav links and meta: the body face, a step smaller, sentence case, untracked. No uppercase tracked labels and no eyebrows over headings; a label that adds information becomes a bold lead-in of the paragraph instead.

## Layout
- One container: `.wrap`, 1440px max, 64px gutters (24px under 60rem, 16px under 40rem).
- Sections part by 120px; bands change paper edge to edge. Splits run 5/7 or 6/6 and stack under 60rem.
- Knowledge base items are tiles: a grid of 3 (2 beside other content), 12px radius, one border, a cobalt tag only where it tells items apart (playbook category, KPI function; none on fundamentals or industries), title, three-line summary, "Open briefing" foot with playbook difficulty. Hover darkens the border, no lift. Search results and short link lists are ruled rows.
- Articles: a sticky contents rail beside a 72ch column; chapters numbered by CSS counters.

## Interaction
- One filled primary per page (navy, cobalt on hover); secondaries outlined or text links. Pills for controls only. The nav's one action is Atlas IQ (a small filled navy pill); Toolkit is a plain nav link.
- Focus is a 2px `--color-focus` outline, instant. Motion is colour and a 2px arrow nudge, 120 to 220ms, `transform` and `opacity` only, off under reduced motion.

## Atlas IQ full-page research chat

Atlas IQ inherits the site tokens and faces from `app/globals.css` rather than defining a separate palette. The desk has a navy sidebar (signal-blue active marks), a bone canvas with the masked grid behind the empty state, a display-face welcome, a white composer with an ink focus border and a navy send button, and suggested questions as three tiles. Keep the open answer layout, rounded composer, copyable tables and compact research progress. Labels inside Atlas follow the same sentence-case rule.

The shared site header stays visible in chat, with access to the knowledge base and Atlas IQ on desktop and mobile. Document Studio is deferred: keep its unfinished implementation out of current navigation and chat rendering until it is explicitly reintroduced.
