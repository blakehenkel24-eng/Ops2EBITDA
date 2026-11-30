import type { AnyContent } from "./types";

export function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function labelForType(type: string) {
  const labels: Record<string, string> = {
    fundamental: "PE Fundamental",
    playbook: "Value Creation",
    industry: "Industry",
    "industry-project": "Industry Project",
    kpi: "KPI",
  };

  return labels[type] ?? type;
}

/** A tile label that tells items apart within one collection; none when every item would share it. */
export function tagFor(item: AnyContent) {
  if (item.type === "playbook") return item.category;
  if (item.type === "kpi") return item.function;
  return undefined;
}

/** A secondary fact for the tile foot, where the collection has one. */
export function metaFor(item: AnyContent) {
  return item.type === "playbook" ? item.difficulty : undefined;
}
