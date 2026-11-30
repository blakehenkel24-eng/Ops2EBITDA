import { absoluteUrl } from "@/lib/seo";

// A plain route handler rather than app/robots.ts: Next's metadata-route loader breaks on the
// apostrophe in this checkout's path ("Blake's-Vault").
export const dynamic = "force-static";

const AI_CRAWLERS = ["GPTBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "Bingbot"];

export function GET() {
  const body = [
    "User-Agent: *",
    "Allow: /",
    "",
    ...AI_CRAWLERS.map((agent) => `User-Agent: ${agent}`),
    "Allow: /",
    "",
    `Host: ${absoluteUrl("/")}`,
    `Sitemap: ${absoluteUrl("/sitemap.xml")}`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
