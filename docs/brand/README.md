# Brand assets (Vol. 02)

The rule is `DESIGN.md`; the rationale is `docs/brand-study.md`; shared copy is `lib/brand.ts` and product names are `lib/product.ts`. This page lists where each asset lives.

| Asset | Where | Notes |
|---|---|---|
| Favicon and app icons | `public/brand/icon-32.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180, full bleed) | The operator "2", bold italic wordmark blue `#0082f5` on navy `#0c182d`. Re-render any size at `/api/og/icon?size=<px>` (`&bleed=1` for square corners) |
| LinkedIn / square logo | `public/brand/ops2ebitda-logo-linkedin.png` (1024) | Same mark, full bleed. Replaced the Vol. 01 gradient logo; the old SVG was deleted |
| Site share image | `/api/og/site` (default og:image via `app/layout.tsx` and `pageMetadata`) | Wordmark, "Operations become EBITDA.", the bridge glyph |
| Bridge share image | `/api/og/bridge` (og:image of `/bridge/chat`) | "Bridge by Ops2EBITDA", "Every claim has a receipt." |
| Knowledge base share images | `generateMetadata` in each KB detail page → `/api/og/briefing?collection=<c>&slug=<slug>` | "Briefing" card: title, collection, wordmark |
| LinkedIn banner | `public/brand/linkedin-banner.png`, route `/api/og/linkedin-banner` | 1584 x 396 |
| LinkedIn post card | `/api/og/briefing?title=&n=&collection=` | "Briefing NN"; see `linkedin.md` |
| LinkedIn system | `docs/brand/linkedin.md` | Banner spec, post card, receipt line, three post skeletons |
| Email signature | `docs/brand/email-signature.html` | Table-based, inline styles, text wordmark, no images |
| Workbook skill v2 | `docs/brand/ops2ebitda-brand-skill-v2.md` | Drop-in `SKILL.md` for the `ops2ebitda-brand` Excel skill |
| Image kit | `app/api/og/_kit/` | Palette, wordmark, bridge glyph, receipt line and card layouts shared by every generated image |
| Image fonts | `public/brand/fonts/` | next/og cannot read system Cambria or the woff2 Caladea, so images use KaTeX Main (MIT) as the serif and KaTeX Typewriter as the receipt face. Drop `Caladea-{Regular,Bold,Italic,BoldItalic}.ttf` into `public/brand/fonts/caladea/` to switch the serif with no code change |

## Colour reference

| Token | Hex | Use |
|---|---|---|
| Cool paper | `#f6f8fb` / tint `#eef2f6` | Surfaces |
| Ink | `#0b1422` | Type |
| Stone | `#58616d` | Secondary type |
| Navy | `#1b345e` / field `#0c182d` | Headers, bands, the icon field |
| Cobalt | `#115bcd` | Links, numerals, marks. Never a large fill |
| Wordmark 2 | `#0082f5` (oklch 60% 0.21 248) | The operator "2" only |
| Ochre | `#b98935` | Deltas inside data only |
| Line | `#d2d8df` | Rules and borders |


**Why no `opengraph-image.tsx`, `icon.tsx`, `sitemap.ts` or `robots.ts`:** Next 16's metadata-route loader quotes the file path, and the apostrophe in `Blake's-Vault` breaks it (dev and local builds). Social cards are plain `/api/og/*` routes set through metadata, icons are static PNGs in `public/brand/`, and sitemap/robots are route handlers at `app/sitemap.xml/route.ts` and `app/robots.txt/route.ts`.
