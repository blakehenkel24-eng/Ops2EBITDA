import type { Metadata } from "next";
import { Caladea, Libre_Franklin } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { AtlasSidebar } from "@/components/AtlasSidebar";
import { siteDescription, siteName, siteUrl } from "@/lib/seo";
import "./globals.css";
import "./atlas-chat.css";
import "./site.css";

// One serif family (Brand Vol. 02): Cambria sets the wordmark, headings and body. Caladea is its metric-compatible open twin, loaded for the many
// machines (most Macs, all iPhones) that do not have Cambria installed.
const bodyFace = Caladea({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-face-body",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

// The companion sans: Libre Franklin (open Franklin Gothic) for figures, labels and source lines. A classic
// partner to a transitional serif; tabular figures line up in tables.
const dataFace = Libre_Franklin({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-face-data",
});

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: siteName,
  title: {
    default: "Ops2EBITDA | Private Equity Operations Knowledge Base",
    template: `%s | ${siteName}`,
  },
  description: siteDescription,
  authors: [{ name: siteName }],
  creator: siteName,
  publisher: siteName,
  // Default share card; pages using pageMetadata set their own.
  openGraph: { images: [{ url: "/api/og/site", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/api/og/site"] },
  // Static PNGs, not app/icon.tsx: Next's metadata-route loader breaks on the apostrophe in this
  // checkout's path ("Blake's-Vault"), and browsers request icons on every page.
  icons: {
    icon: [
      { url: "/brand/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: { url: "/brand/apple-touch-icon.png", sizes: "180x180" },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bodyFace.variable} ${dataFace.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
        <AtlasSidebar />
      </body>
    </html>
  );
}
