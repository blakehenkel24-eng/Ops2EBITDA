/**
 * Shared kit for every generated brand image (favicons, OG cards, LinkedIn banner and post cards).
 * Brand Vol. 02, flat: cool paper, ink, navy, one cobalt signal, ochre only inside data.
 *
 * Fonts: next/og cannot use the system Cambria, and the site's Caladea ships only as woff2 (which
 * satori cannot read). Drop Caladea TTFs into public/brand/fonts/caladea/ and they are used
 * automatically; until then the serif is KaTeX Main (Computer Modern, MIT, copied from the katex
 * package into public/brand/fonts/) and the sans is Libre Franklin if its TTF is in public/brand/fonts/, else KaTeX Sans Serif.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReactNode } from "react";

export const OG_SIZE = { width: 1200, height: 630 } as const;

export const PALETTE = {
  paper: "#f6f8fb",
  tint: "#eef2f6",
  rule: "#d2d8df",
  ink: "#0b1422",
  stone: "#58616d",
  navy: "#1b345e",
  navyField: "#0c182d",
  onNavy: "#eef2f7",
  onNavyMuted: "#a9b5c6",
  cobalt: "#115bcd",
  two: "#0082f5",
  ochre: "#b98935",
} as const;

export const SERIF = "BrandSerif";
export const MONO = "BrandMono";

type FontEntry = { name: string; data: Buffer; weight: 400 | 700; style: "normal" | "italic" };

const fontDir = path.join(process.cwd(), "public", "brand", "fonts");
let fontCache: Promise<FontEntry[]> | null = null;

function pick(caladea: string, fallback: string) {
  const preferred = path.join(fontDir, "caladea", caladea);
  return existsSync(preferred) ? preferred : path.join(fontDir, fallback);
}

/** Libre Franklin TTF in public/brand/fonts/ wins; otherwise KaTeX Sans Serif stands in. */
function sans(preferred: string, fallback: string) {
  const file = path.join(fontDir, preferred);
  return existsSync(file) ? file : path.join(fontDir, fallback);
}

export function brandFonts(): Promise<FontEntry[]> {
  fontCache ??= (async () => {
    const files: Array<[string, 400 | 700, "normal" | "italic", string]> = [
      [SERIF, 400, "normal", pick("Caladea-Regular.ttf", "KaTeX_Main-Regular.ttf")],
      [SERIF, 700, "normal", pick("Caladea-Bold.ttf", "KaTeX_Main-Bold.ttf")],
      [SERIF, 400, "italic", pick("Caladea-Italic.ttf", "KaTeX_Main-Italic.ttf")],
      [SERIF, 700, "italic", pick("Caladea-BoldItalic.ttf", "KaTeX_Main-BoldItalic.ttf")],
      [MONO, 400, "normal", sans("LibreFranklin-Regular.ttf", "KaTeX_SansSerif-Regular.ttf")],
    ];
    return Promise.all(
      files.map(async ([name, weight, style, file]) => ({ name, weight, style, data: await readFile(file) })),
    );
  })();
  return fontCache;
}

/** The original wordmark: serif letters, the 2 in bold italic wordmark blue. */
export function Wordmark({ size, color = PALETTE.ink }: { size: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", fontFamily: SERIF, fontSize: size, color, lineHeight: 1 }}>
      <span>Ops</span>
      <span style={{ color: PALETTE.two, fontStyle: "italic", fontWeight: 700, padding: `0 ${size * 0.03}px` }}>2</span>
      <span>EBITDA</span>
    </div>
  );
}

/**
 * The bridge glyph as four rects (start bar, two lifts, the result), on the BridgeMark 24-unit grid.
 * Start and result take the navy; the lifts take cobalt, like the report waterfall.
 */
export function BridgeGlyph({
  size,
  base = PALETTE.navy,
  lift = PALETTE.cobalt,
}: {
  size: number;
  base?: string;
  lift?: string;
}) {
  const u = size / 24;
  const bars: Array<[number, number, number, string]> = [
    [2.5, 13, 8.5, base],
    [7.5, 9, 4, lift],
    [12.5, 5.5, 3.5, lift],
    [17.5, 3, 18.5, base],
  ];
  return (
    <div style={{ display: "flex", position: "relative", width: size, height: size }}>
      {bars.map(([x, y, h, fill]) => (
        <div
          key={x}
          style={{
            position: "absolute",
            left: x * u,
            top: y * u,
            width: 4 * u,
            height: h * u,
            backgroundColor: fill,
            borderRadius: 0.6 * u,
          }}
        />
      ))}
    </div>
  );
}

/** The receipt line every shared asset ends with, in the companion sans. */
export function ReceiptLine({ children, color = PALETTE.stone, size = 22 }: { children: ReactNode; color?: string; size?: number }) {
  return (
    <div style={{ display: "flex", fontFamily: MONO, fontSize: size, color, letterSpacing: 0 }}>{children}</div>
  );
}

export function clampText(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}...`;
}

/** A title sized to fit the card: long KB titles step down instead of overflowing. */
export function titleSize(text: string, large: number) {
  if (text.length > 70) return Math.round(large * 0.66);
  if (text.length > 44) return Math.round(large * 0.8);
  return large;
}

/**
 * The "Briefing" card shared by KB OG images and the LinkedIn post card.
 * Flat paper, a cobalt rule at the head, the collection and optional issue number in the sans.
 */
export function BriefingCard({
  title,
  collection,
  number,
  summary,
  footer,
  width = OG_SIZE.width,
  height = OG_SIZE.height,
}: {
  title: string;
  collection: string;
  number?: string;
  summary?: string;
  footer?: string;
  width?: number;
  height?: number;
}) {
  const heading = clampText(title, 110);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        height,
        backgroundColor: PALETTE.paper,
        color: PALETTE.ink,
        fontFamily: SERIF,
        padding: "64px 80px 56px",
        borderTop: `10px solid ${PALETTE.navy}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <BridgeGlyph size={34} />
          <ReceiptLine color={PALETTE.cobalt} size={24}>
            {number ? `Briefing ${number}` : "Briefing"}
          </ReceiptLine>
          <div style={{ display: "flex", width: 1, height: 26, backgroundColor: PALETTE.rule }} />
          <div style={{ display: "flex", fontSize: 26, color: PALETTE.stone }}>{collection}</div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", maxWidth: width - 220 }}>
        <div style={{ display: "flex", fontSize: titleSize(heading, 76), fontWeight: 700, lineHeight: 1.08, letterSpacing: -0.5 }}>
          {heading}
        </div>
        {summary ? (
          <div style={{ display: "flex", marginTop: 26, fontSize: 28, lineHeight: 1.4, color: PALETTE.stone }}>
            {clampText(summary, 150)}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `2px solid ${PALETTE.rule}`,
          paddingTop: 26,
        }}
      >
        <Wordmark size={38} />
        <ReceiptLine>{footer ?? "Operating research for private equity"}</ReceiptLine>
      </div>
    </div>
  );
}

/** The favicon and app icon: the operator "2", bold italic wordmark blue on the navy field. */
export function OperatorTwo({ size, radius = Math.round(size * 0.18) }: { size: number; radius?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: PALETTE.navyField,
        color: PALETTE.two,
        fontFamily: SERIF,
        fontStyle: "italic",
        fontWeight: 700,
        fontSize: size * (size <= 32 ? 1.08 : 0.98),
        lineHeight: 1,
        paddingTop: size * 0.04,
      }}
    >
      2
    </div>
  );
}

/** Site card: wordmark, the thesis, the bridge glyph. */
export function SiteCard({ thesis, line }: { thesis: string; line: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        backgroundColor: PALETTE.paper,
        color: PALETTE.ink,
        fontFamily: SERIF,
        padding: "72px 80px 60px",
        borderTop: `10px solid ${PALETTE.navy}`,
      }}
    >
      <Wordmark size={44} />
      <div style={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 780 }}>
          <div style={{ display: "flex", fontSize: 86, fontWeight: 700, lineHeight: 1.04, letterSpacing: -1 }}>{thesis}</div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 30, lineHeight: 1.4, color: PALETTE.stone }}>{line}</div>
        </div>
        <BridgeGlyph size={230} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", borderTop: `2px solid ${PALETTE.rule}`, paddingTop: 24 }}>
        <ReceiptLine>ops2ebitda.com</ReceiptLine>
        <ReceiptLine color={PALETTE.cobalt}>Every claim has a receipt.</ReceiptLine>
      </div>
    </div>
  );
}

/** Product card: the endorsed name, the promise, one receipt as proof. */
export function ProductCard({ name, promise, receipt }: { name: string; promise: string; receipt: string }) {
  // The endorsed lockup sets the parent as the wordmark, so the operator 2 keeps its blue.
  const [product, parent] = name.split(" by ");
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        backgroundColor: PALETTE.paper,
        color: PALETTE.ink,
        fontFamily: SERIF,
        padding: "72px 80px 60px",
        borderTop: `10px solid ${PALETTE.navy}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <BridgeGlyph size={56} />
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, fontSize: 44 }}>
          <span style={{ fontWeight: 700 }}>{product}</span>
          {parent ? <span style={{ fontSize: 30, color: PALETTE.stone }}>by</span> : null}
          {parent ? <Wordmark size={34} /> : null}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center" }}>
        <div style={{ display: "flex", fontSize: 100, fontWeight: 700, lineHeight: 1.02, letterSpacing: -1 }}>{promise}</div>
        <div
          style={{
            display: "flex",
            marginTop: 40,
            padding: "18px 24px",
            backgroundColor: PALETTE.tint,
            borderLeft: `4px solid ${PALETTE.cobalt}`,
            maxWidth: 980,
          }}
        >
          <ReceiptLine color={PALETTE.ink} size={24}>{receipt}</ReceiptLine>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${PALETTE.rule}`, paddingTop: 24 }}>
        <Wordmark size={36} />
        <ReceiptLine>PE research memos, sourced to the line</ReceiptLine>
      </div>
    </div>
  );
}

/** LinkedIn company banner, 1584x396. LinkedIn covers the lower left with the logo, so content sits right. */
export const BANNER_SIZE = { width: 1584, height: 396 } as const;

export function LinkedInBanner({ thesis, line }: { thesis: string; line: string }) {
  return (
    <div
      style={{
        display: "flex",
        width: BANNER_SIZE.width,
        height: BANNER_SIZE.height,
        backgroundColor: PALETTE.navyField,
        color: PALETTE.onNavy,
        fontFamily: SERIF,
        padding: "0 120px 0 520px",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 64,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <Wordmark size={34} color={PALETTE.onNavy} />
        <div style={{ display: "flex", marginTop: 22, fontSize: 56, fontWeight: 700, lineHeight: 1.04 }}>{thesis}</div>
        <div style={{ display: "flex", marginTop: 18 }}>
          <ReceiptLine color={PALETTE.onNavyMuted} size={22}>{line}</ReceiptLine>
        </div>
      </div>
      <BridgeGlyph size={150} base={PALETTE.onNavy} lift={PALETTE.two} />
    </div>
  );
}

export const COLLECTION_LABELS = {
  fundamentals: "PE Fundamentals",
  playbooks: "Value Creation Playbooks",
  industries: "Industry Intelligence",
  kpis: "KPI Library",
} as const;

export type CollectionKey = keyof typeof COLLECTION_LABELS;

export function isCollection(value: string | null): value is CollectionKey {
  return value !== null && value in COLLECTION_LABELS;
}
