import type { Metadata } from "next";

export const siteUrl = new URL(
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://ops2ebitda.com",
);

export const siteName = "Ops2EBITDA";

export const siteDescription =
  "Operating research for private equity. Playbooks, KPI logic and industry briefings for value creation, and Bridge, which writes PE research memos with a receipt for every claim.";

export const defaultKeywords = [
  "private equity operations",
  "PE value creation",
  "operating partner playbooks",
  "EBITDA improvement",
  "portfolio company operations",
  "AI for private equity",
];

export function absoluteUrl(path = "/") {
  return new URL(path, siteUrl).toString();
}

export function pageMetadata({
  title,
  description,
  path,
  keywords = [],
  image = "/api/og/site",
}: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  /** Social card path. Cards are plain routes under /api/og, not opengraph-image files: Next's
   *  metadata-route loader breaks on the apostrophe in this checkout's path. */
  image?: string;
}): Metadata {
  const url = absoluteUrl(path);
  const images = [{ url: absoluteUrl(image), width: 1200, height: 630 }];

  return {
    title,
    description,
    keywords: [...defaultKeywords, ...keywords],
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName,
      type: "website",
      locale: "en_US",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images,
    },
  };
}
