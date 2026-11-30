# LinkedIn system (Brand Vol. 02)

LinkedIn is where operating partners and deal teams meet the brand first. The system is three parts used the same way every time: the banner, the "Briefing NN" post card, and the receipt line that ends every post. Rules come from `DESIGN.md`; copy constants from `lib/brand.ts`.

## 1. Banner

| Spec | Value |
|---|---|
| Size | 1584 x 396 px, PNG |
| File | `public/brand/linkedin-banner.png` (rendered copy) |
| Route | `/api/og/linkedin-banner` (renders it live; re-save the PNG after a copy change) |
| Field | Navy `#0c182d`, flat. No gradient, photo or texture |
| Content | Wordmark (letters on-navy `#eef2f7`, the 2 in wordmark blue `#0082f5`), the thesis "Operations become EBITDA." in bold serif, one mono line "PE operating research. Every claim has a receipt.", the bridge glyph at right (on-navy start and result bars, blue lifts) |
| Safe zone | Everything sits right of x = 520 px. LinkedIn lays the logo or profile photo over the lower left, and crops the edges on mobile; keep 96 px clear at the right and nothing important in the bottom 80 px |

Company page logo: `public/brand/ops2ebitda-logo-linkedin.png` (1024 x 1024, the operator "2" on navy, full bleed; LinkedIn masks it to a rounded square).

## 2. Post card: "Briefing NN"

The same card as the knowledge base share images, so a post and the page it links to look like one publication.

| Spec | Value |
|---|---|
| Size | 1200 x 630 px, PNG (LinkedIn's link and image post ratio) |
| Route | `/api/og/briefing?title=<headline>&n=<issue>&collection=<fundamentals\|playbooks\|industries\|kpis>` |
| From a KB page | `/api/og/briefing?collection=kpis&slug=<slug>` reads the title from `content/` |
| Layout | Cool paper `#f6f8fb`, navy head rule, bridge glyph + "Briefing 04" in mono cobalt + collection name, the headline in bold serif, wordmark and a mono footer under a hairline |

Headline rules: make a point, not a category label. "Most add-ons miss synergy in month four, not month one", not "Add-on integration". Sentence case, no exclamation marks, no em dashes, under 80 characters so it holds two lines. Number briefings in posting order and never reuse a number (`n=4` renders "Briefing 04").

Download a card: open the route URL in a browser and save the image, or `curl -o briefing-04.png "https://ops2ebitda.com/api/og/briefing?title=...&n=4&collection=playbooks"`.

## 3. The receipt line

Every post ends with one line, its own paragraph, nothing after it but the link:

```
Receipt: <source>, <date>
```

- `<source>` is the named document, filing or dataset the post's figure comes from ("Company 10-K FY2025", "BLS Producer Price Index", "Bain Global PE Report 2026"). Name it the way someone could find it.
- `<date>` is the source's publication or period date, not the post date: `Mar 2026`, `FY2025`, `Q3 2026`.
- Two sources: `Receipt: <source>, <date>; <source>, <date>`. More than two means the post is doing too much.
- A post with no figure has no receipt line. Never invent one, and never cite Ops2EBITDA itself as the source of a market figure.
- On screen and in images the receipt is set in mono; in the LinkedIn text box it is plain text.

## Voice

Operator-grade and direct. Lead with the claim, give the number, say what an operator does about it. No "unlock", "supercharge", "AI-powered", "seamless", "game-changer", no emoji, no exclamation marks, no hashtag walls (two at most, at the end, only if they help discovery). Short paragraphs, one idea each.

## Example post skeletons

Placeholders are in angle brackets. Replace every figure with a sourced one before posting.

### A. The counterintuitive point (KB briefing)

```
Most add-ons miss synergy in month four, not month one.

Day-one plans are tight. The slip comes when the integration team rolls off and <function> still runs on two systems. In the deals we reviewed, <x of y> missed the cost synergy case by <n>% at the first quarterly review.

What holds it: one owner per synergy line past day 100, and a monthly <metric> check against the model, not the plan.

Briefing <NN>: <briefing title>
<link to the KB page>

Receipt: <source>, <date>
```

Image: `/api/og/briefing?collection=playbooks&slug=<slug>&n=<NN>` (or the page's own share card).

### B. The number that moves EBITDA

```
<Metric> is the cheapest EBITDA lever in <sector> and the least watched.

A <n> point move in <metric> is worth about <n> bps of margin for a <$X>M revenue business. Most boards see it quarterly. The operators who move it see it weekly, by <cut>.

Three questions for the next operating review:
1. Who owns <metric>, by name?
2. What is the weekly number, not the quarterly one?
3. What changed in the last 30 days, and why?

Receipt: <source>, <date>
```

Image: `/api/og/briefing?title=<headline>&n=<NN>&collection=kpis`

### C. Bridge memo excerpt

```
We asked Bridge for the value creation case in <market>. The memo came back with <n> receipts and one uncomfortable line: <one-sentence finding>.

The bridge from entry to exit EBITDA leans on <lever>, worth <$X>M of the <$Y>M lift. That lever depends on <condition>, which <source> puts at <figure>.

Every figure in the memo carries the verbatim quote, its source and its date. That is the point.

Read the sample memo: <link to /samples or /bridge>

Receipt: <source>, <date>
```

Image: the Bridge share card at `/api/og/bridge`, or a screenshot of the memo's bridge section on cool paper.
