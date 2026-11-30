import type { AnyContent } from "@/lib/types";
import { getBySlug, getFundamentals, getIndustries, getKpis, getPlaybooks } from "@/lib/content";
import { COLLECTION_LABELS, type CollectionKey } from "./og";

const loaders: Record<CollectionKey, () => AnyContent[]> = {
  fundamentals: getFundamentals,
  playbooks: getPlaybooks,
  industries: getIndustries,
  kpis: getKpis,
};

/** Title, summary and collection label for one knowledge base briefing, or null if the slug is unknown. */
export function findBriefing(collection: CollectionKey, slug: string) {
  const item = getBySlug(loaders[collection](), slug);
  if (!item) return null;
  return { title: item.title, summary: item.summary, collection: COLLECTION_LABELS[collection], path: `/${collection}/${slug}` };
}
