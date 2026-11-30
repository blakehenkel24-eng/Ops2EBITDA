import { ImageResponse } from "next/og";
import { BRAND_THESIS, RECEIPT } from "@/lib/brand";
import { PRODUCT_ENDORSED, PRODUCT_NAME } from "@/lib/product";
import { findBriefing } from "./briefing";
import { brandFonts, BriefingCard, COLLECTION_LABELS, type CollectionKey, OG_SIZE, ProductCard, SiteCard } from "./og";

/** Site share card: served at /api/og/site; set as the default og:image in app/layout.tsx and lib/seo.ts. */
export async function siteImage() {
  return new ImageResponse(
    <SiteCard thesis={BRAND_THESIS} line={`Operating research for private equity, and ${PRODUCT_NAME}, the memo desk that cites every figure.`} />,
    { ...OG_SIZE, fonts: await brandFonts() },
  );
}

/** Product share card: served at /api/og/bridge; og:image of /bridge/chat. */
export async function bridgeImage() {
  return new ImageResponse(
    <ProductCard
      name={PRODUCT_ENDORSED}
      promise={`Every claim has a ${RECEIPT.singular}.`}
      receipt={`${RECEIPT.label}: the verbatim quote, its source, its date. On every figure.`}
    />,
    { ...OG_SIZE, fonts: await brandFonts() },
  );
}

/**
 * "Briefing" card: a KB briefing by slug (title read from content/), or a free-form post card by title.
 * n is the issue number, shown as "Briefing 04"; omitted, the card reads "Briefing".
 */
export async function briefingImage(input: { collection: CollectionKey; slug?: string; title?: string; n?: string }) {
  const found = input.slug ? findBriefing(input.collection, input.slug) : null;
  const title = found?.title ?? input.title ?? COLLECTION_LABELS[input.collection];
  const number = input.n && /^\d{1,4}$/.test(input.n) ? input.n.padStart(2, "0") : undefined;
  return new ImageResponse(
    <BriefingCard
      title={title}
      collection={COLLECTION_LABELS[input.collection]}
      number={number}
      footer={found ? `ops2ebitda.com${found.path}` : undefined}
    />,
    { ...OG_SIZE, fonts: await brandFonts() },
  );
}
