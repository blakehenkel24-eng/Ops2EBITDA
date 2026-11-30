import { getAllContent } from "@/lib/content";
import { hrefFor } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";
import { getSamples } from "../samples/samples";

// A plain route handler rather than app/sitemap.ts: Next's metadata-route loader breaks on the
// apostrophe in this checkout's path ("Blake's-Vault"). Output matches what sitemap.ts produced.
export const dynamic = "force-static";

const staticRoutes = [
  "/",
  "/fundamentals",
  "/playbooks",
  "/industries",
  "/kpis",
  "/samples",
  "/method",
  "/ai-for-pe-professionals",
  "/ai-for-pe-professionals/use-cases",
  "/ai-for-pe-professionals/tool-landscape",
  "/ai-for-pe-professionals/guardrails",
];

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function GET() {
  const lastModified = new Date().toISOString();
  const routes = [
    ...staticRoutes,
    ...getAllContent().map((item) => hrefFor(item)),
    ...getSamples().map((sample) => `/samples/${sample.slug}`),
  ];
  const urls = routes
    .map((route) => {
      const home = route === "/";
      return `<url><loc>${escapeXml(absoluteUrl(route))}</loc><lastmod>${lastModified}</lastmod><changefreq>${home ? "weekly" : "monthly"}</changefreq><priority>${home ? 1 : 0.7}</priority></url>`;
    })
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
