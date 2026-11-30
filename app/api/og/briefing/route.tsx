import type { NextRequest } from "next/server";
import { briefingImage } from "../_kit/images";
import { isCollection } from "../_kit/og";

/**
 * "Briefing NN" card for knowledge base pages and LinkedIn posts.
 *   /api/og/briefing?collection=kpis&slug=<slug>         a KB briefing, title from content/
 *   /api/og/briefing?title=<text>&n=04&collection=kpis   a free-form post card
 */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const collection = params.get("collection");
  return briefingImage({
    collection: isCollection(collection) ? collection : "playbooks",
    slug: params.get("slug") ?? undefined,
    title: params.get("title")?.slice(0, 160) ?? undefined,
    n: params.get("n") ?? undefined,
  });
}
