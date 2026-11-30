import { streamAtlasText, type AtlasReasoningEffort } from "./llm";
import {
  JUDGMENT_SECTIONS,
  buildReportPrompt,
  getReportTitle,
  getRequiredSections,
} from "./prompts";

type ReportMode = "market" | "company";
type ChatMessage = { role: string; content: string };

/**
 * "minimal" reasoning trims flash reports ~30% in time and cost. Pro models behave the other way
 * (minimal made pro-0813 think 8k+ tokens and run ~290s), so only flash gets it by default.
 */
export function getReportReasoning(model: string): AtlasReasoningEffort | undefined {
  const override = process.env.ATLAS_REPORT_REASONING as AtlasReasoningEffort | undefined;
  if (override) return override;
  return /flash/i.test(model) ? "minimal" : undefined;
}

function normalizeHeading(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Split markdown into `## ` sections keyed by normalized heading. Text before the first heading is dropped. */
export function splitSections(markdown: string): Map<string, string> {
  const sections = new Map<string, string>();
  let current: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (current && !sections.has(current)) sections.set(current, buffer.join("\n").trim());
  };

  for (const line of markdown.split("\n")) {
    const match = line.match(/^##\s+(.+?)\s*$/);
    if (match) {
      flush();
      current = normalizeHeading(match[1]);
      buffer = [line.trim()];
    } else if (current) {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

/**
 * Stitch the judgment and body drafts into one memo in the canonical section order.
 * Sections a model added that are not in the template are kept at the end rather than lost.
 */
export function assembleReport(title: string, order: string[], drafts: string[]): string {
  const merged = new Map<string, string>();
  for (const draft of drafts) {
    for (const [key, text] of splitSections(draft)) {
      if (!merged.has(key) && text) merged.set(key, text);
    }
  }

  const parts = [`# ${title}`];
  for (const section of order) {
    const key = normalizeHeading(section);
    const text = merged.get(key);
    if (text) {
      parts.push(text);
      merged.delete(key);
    }
  }
  parts.push(...merged.values());
  return parts.join("\n\n");
}

/** Drain a model stream; on failure keep what arrived so a slow second pass does not lose the first. */
async function collect(stream: AsyncIterable<string>): Promise<{ text: string; error?: unknown }> {
  let text = "";
  try {
    for await (const chunk of stream) text += chunk;
    return { text };
  } catch (error) {
    return { text, error };
  }
}

/**
 * Split body sections into `groups` contiguous runs of near-equal size, in canonical order,
 * so related sections stay with the same writer. Any remainder goes to the last groups: they hold
 * the short closing sections (Diligence Agenda, Source Notes, the EBITDA bridge), so the slowest
 * group stays a long-section group of the usual size and total latency stays flat.
 */
export function groupSections(sections: string[], groups: number): string[][] {
  const count = Math.max(1, Math.min(Math.floor(groups) || 1, sections.length));
  const result: string[][] = [];
  let start = 0;
  for (let i = 0; i < count; i += 1) {
    const size = Math.floor((sections.length - start) / (count - i));
    result.push(sections.slice(start, start + size));
    start += size;
  }
  return result;
}

const DEFAULT_BODY_GROUPS = 3;
const MAX_BODY_GROUPS = 3;

function getBodyGroupCount(): number {
  const value = Number(process.env.ATLAS_BODY_GROUPS);
  return Number.isFinite(value) && value >= 1 ? Math.min(MAX_BODY_GROUPS, Math.floor(value)) : DEFAULT_BODY_GROUPS;
}

export type ReportStageGroup = { index: number; count: number; sections: string[] };

export interface SplitReportOptions {
  mode: ReportMode;
  query: string;
  sourceDigest: string;
  sourceCount: number;
  /** Verified facts grouped by section; passed to every pass when present. */
  factLedger?: string;
  system: string;
  messages: ChatMessage[];
  judgmentModel: string;
  bodyModel: string;
  maxOutputTokens: number;
  signal: AbortSignal;
  /** Body stages report their group; groups run concurrently, so "done" events arrive in any order. */
  onStage?: (stage: "judgment" | "body", status: "active" | "done", group?: ReportStageGroup) => void;
}

/**
 * Two-pass report: the stronger model writes the judgment sections first, then the faster model
 * writes the evidence sections in parallel groups (ATLAS_BODY_GROUPS, default 3), each briefed with
 * the same judgment draft. Returns the assembled memo in canonical section order.
 */
export async function writeSplitReport(options: SplitReportOptions): Promise<string> {
  const { mode, query, sourceDigest, sourceCount, factLedger, system, messages, signal, onStage } = options;
  const judgmentSections = JUDGMENT_SECTIONS[mode];
  const bodySections = getRequiredSections(mode).filter((s) => !judgmentSections.includes(s));
  const withPrompt = (content: string) => [...messages.slice(0, -1), { role: "user", content }];

  onStage?.("judgment", "active");
  const judgment = await collect(
    streamAtlasText({
      system,
      messages: withPrompt(
        buildReportPrompt(
          mode,
          query,
          sourceDigest,
          sourceCount,
          { kind: "judgment", sections: judgmentSections },
          factLedger
        )
      ),
      temperature: 0.3,
      maxOutputTokens: options.maxOutputTokens,
      model: options.judgmentModel,
      reasoningEffort: getReportReasoning(options.judgmentModel),
      signal,
    })
  );
  if (judgment.error && !judgment.text.trim()) throw judgment.error;
  onStage?.("judgment", "done");

  const groups = groupSections(bodySections, getBodyGroupCount());
  const bodies = await Promise.all(
    groups.map(async (sections, index) => {
      const group = { index, count: groups.length, sections };
      onStage?.("body", "active", group);
      const result = await collect(
        streamAtlasText({
          system,
          messages: withPrompt(
            buildReportPrompt(
              mode,
              query,
              sourceDigest,
              sourceCount,
              { kind: "body", sections, judgmentDraft: judgment.text, parallel: groups.length > 1 },
              factLedger
            )
          ),
          temperature: 0.3,
          maxOutputTokens: options.maxOutputTokens,
          model: options.bodyModel,
          reasoningEffort: getReportReasoning(options.bodyModel),
          signal,
        })
      );
      onStage?.("body", "done", group);
      return result;
    })
  );

  const memo = assembleReport(getReportTitle(mode, query), getRequiredSections(mode), [
    judgment.text,
    ...bodies.map((b) => b.text),
  ]);

  const failed = judgment.error ?? bodies.find((b) => b.error)?.error;
  if (failed) {
    const timedOut =
      failed instanceof Error && (failed.name === "TimeoutError" || failed.name === "AbortError");
    return `${memo}\n\n*${
      timedOut
        ? "The report ran out of time before every section was written. Re-run it for the missing sections."
        : "Part of this report failed to generate. Re-run it for the missing sections."
    }*`;
  }
  return memo;
}
