import type { Metadata } from "next";
import { IBM_Plex_Mono, Rethink_Sans } from "next/font/google";
import localFont from "next/font/local";
import { AppShell } from "@/components/AppShell";
import { AtlasSidebar } from "@/components/AtlasSidebar";
import { siteDescription, siteName, siteUrl } from "@/lib/seo";
import "./globals.css";
import "./atlas-chat.css";
import "./site.css";

const displayFace = Rethink_Sans({
  subsets: ["latin"],
  weight: "variable",
  display: "swap",
  variable: "--font-face-display",
});

const bodyFace = localFont({
  src: [
    { path: "../public/fonts/ibm-plex-sans/400.ttf", weight: "400", style: "normal" },
    { path: "../public/fonts/ibm-plex-sans/500.ttf", weight: "500", style: "normal" },
    { path: "../public/fonts/ibm-plex-sans/600.ttf", weight: "600", style: "normal" },
  ],
  display: "swap",
  variable: "--font-face-body",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

const dataFace = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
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
  icons: {
    icon: "/brand/ops2ebitda-logo-linkedin.png",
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
    <html lang="en" className={`${displayFace.variable} ${bodyFace.variable} ${dataFace.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
        <AtlasSidebar />
      </body>
    </html>
  );
}
