import fs from "node:fs";
import path from "node:path";
import type { CitableSource, ReportMeta } from "@/lib/atlas/answer-view";
import type { CitedSource } from "@/lib/atlas/research-run";

/**
 * Sample memos: finished Bridge runs frozen as JSON in content/samples. Nothing here calls a
 * model; the pages render the stored report with the product's own renderer.
 */
export type SampleMemo = {
  slug: string;
  subject: string;
  mode: "market" | "company";
  createdAt: number;
  durationMs: number;
  /** "YYYY-MM-DD" the run was copied out of the run store. */
  snapshotAt: string;
  stats: { sourceCount: number; factCount?: number; gapsFilled?: number };
  report: string;
  sources: CitedSource[];
};

const samplesRoot = path.join(process.cwd(), "content", "samples");

export function getSamples(): SampleMemo[] {
  if (!fs.existsSync(samplesRoot)) return [];
  return fs
    .readdirSync(samplesRoot)
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(fs.readFileSync(path.join(samplesRoot, file), "utf8")) as SampleMemo)
    .sort((a, b) => (a.mode === b.mode ? a.subject.localeCompare(b.subject) : a.mode === "market" ? -1 : 1));
}

export function getSample(slug: string): SampleMemo | undefined {
  return getSamples().find((sample) => sample.slug === slug);
}

export function sampleReportMeta(sample: SampleMemo): ReportMeta {
  return {
    subject: sample.subject,
    mode: sample.mode,
    createdAt: sample.createdAt,
    durationMs: sample.durationMs,
    sourceCount: sample.stats.sourceCount,
    factCount: sample.stats.factCount,
    gapsFilled: sample.stats.gapsFilled,
  };
}

/** The renderer's source shape; snapshots drop page text, so snippet and query are empty. */
export function sampleSources(sample: SampleMemo): CitableSource[] {
  return sample.sources.map((source) => ({ ...source, snippet: "", query: "" }));
}

/** The Executive Read's verdict line, unformatted, for the index. */
export function sampleVerdict(sample: SampleMemo): string | undefined {
  const match = sample.report.match(/>\s*\*\*Executive Read:\*\*\s*([^\n]+)/);
  if (!match) return undefined;
  return match[1]
    .replace(/\s*\[\d+\]/g, "")
    .replace(/\*\*|__|`/g, "")
    .trim();
}
