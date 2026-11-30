/**
 * Steps of the durable report workflow (lib/atlas/workflows/research-run.ts). Each pipeline stage
 * is one "use step" function: it announces itself on the run's stream, does its work under its own
 * time budget, records the result in the run snapshot, and returns serializable data for the next.
 */
import { getWorkflowMetadata, getWritable } from "workflow";
import { streamAtlasText, TRUNCATION_NOTICE } from "./llm";
import { assembleReport, getReportReasoning, groupSections, splitSections } from "./report-writer";
import {
  JUDGMENT_SECTIONS,
  buildCompanyPrompt,
  buildMarketPrompt,
  buildReportPrompt,
  getEvidenceSections,
  getReportTitle,
  getRequiredSections,
  getSystemPrompt,
} from "./prompts";
import { buildLibraryContext, buildReportLibraryQuery, searchOperatingLibrary } from "./library";
import { buildDealContext } from "./deal";
import { fetchPageText, gatherSources, searchEdgarCompany } from "./research";
import { buildSourceDigest, rankSources } from "./scoring";
import { planQueries } from "./query-planner";
import {
  appendNewSources,
  buildFactLedger,
  findThinSections,
  formatLedger,
  planGapQueries,
  untilAborted,
  type EvidenceFact,
  type ExtractOptions,
} from "./evidence";
import { gatherStructuredData, resolveExhibitCitations } from "./structured-data";
import { toCitedSources } from "./cited-sources";
import { recordRunEvents } from "./research-run-store";
import { defaultPlan, type CitedSource, type ReportMode, type RunEvent } from "./research-run";
import type { ResearchSource } from "./types";
import { PRODUCT_NAME } from "@/lib/product";
import { receiptCount } from "@/lib/brand";

export interface ResearchRunInput {
  mode: ReportMode;
  subject: string;
  dealId: string | null;
  /** Earlier turns of the conversation, if the report was asked mid-thread. */
  history: { role: string; content: string }[];
  createdAt: number;
}

export interface WriterContext {
  digest: string;
  factLedger: string;
  sourceCount: number;
  /** Body section groups, in canonical order (split mode only). */
  groups: string[][];
}

const DEFAULT_SEARCH_RESULTS_PER_QUERY = 8;
const DEFAULT_MAX_ENRICHED_SOURCES = 40;
const DEFAULT_EDGAR_QUERY_LIMIT = 5;
const DEFAULT_EDGAR_RESULTS_PER_QUERY = 4;
const DEFAULT_COMPANY_EDGAR_RESULTS = 5;
const DEFAULT_DIGEST_SOURCE_LIMIT = 40;
const DEFAULT_DIGEST_EXCERPT_CHARS = 2500;
// With a fact ledger carrying the key figures, the digest only needs context.
const DEFAULT_LEDGER_DIGEST_EXCERPT_CHARS = 1200;
const DEFAULT_EXTRACT_SOURCES = 30;
const DEFAULT_EXTRACT_TIMEOUT_MS = 20_000;
const DEFAULT_EXTRACT_BUDGET_MS = 45_000;
const DEFAULT_GAP_MIN_FACTS = 2;
const DEFAULT_GAP_MAX_QUERIES = 8;
const DEFAULT_GAP_MAX_SOURCES = 12;
const DEFAULT_GAP_BUDGET_MS = 60_000;
const DEFAULT_STRUCTURED_BUDGET_MS = 40_000;
const DEFAULT_PAGE_BUDGET_MS = 45_000;
// Each writer step stays well under a function's limit; the run itself has no overall cap.
const DEFAULT_WRITER_TIMEOUT_MS = 240_000;
const DEFAULT_BODY_GROUPS = 3;
const MAX_BODY_GROUPS = 3;

export const EXHIBITS_HEADING = "Data exhibits (place verbatim in the most relevant section):";

function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/**
 * Status lines on the run's progress timeline, in the operator voice: what is happening, with the
 * real count where there is one. Stage ids stay fixed (clients and stored runs key on them); only
 * these labels change.
 */
export const STEP_COPY = {
  planActive: "Planning the searches.",
  planDone: (queries: number) => `${plural(queries, "search", "searches")} planned.`,
  gatherActive: "Searching the web, SEC filings and public data.",
  gatherDone: (candidates: number, exhibits: number) =>
    exhibits > 0
      ? `Found ${plural(candidates, "candidate source")} and ${plural(exhibits, "data exhibit")}.`
      : `Found ${plural(candidates, "candidate source")}.`,
  readActive: (pages: number) => `Reading ${plural(pages, "page")}.`,
  readDone: (pages: number) => `Read ${plural(pages, "page")}.`,
  rankActive: "Ranking sources by quality and relevance.",
  rankDone: (kept: number, read: number) =>
    kept < read ? `Keeping the ${kept.toLocaleString("en-US")} worth citing.` : `Keeping all ${plural(kept, "source")}.`,
  factsActive: (sources: number) => `Pulling figures from the top ${plural(sources, "source")}.`,
  factsDone: (facts: number) =>
    facts > 0 ? `Filed ${receiptCount(facts)}, each checked word for word.` : "No figures survived the word-for-word check.",
  gapNone: "Every section has evidence. No second search needed.",
  gapActive: (thin: number) =>
    thin === 1 ? "1 section is thin. Searching again for it." : `${thin} sections are thin. Searching again for them.`,
  gapDone: (sources: number, facts: number) => `Added ${plural(sources, "source")} and ${receiptCount(facts)}.`,
  libraryActive: "Checking the operating library.",
  libraryDone: (notes: number) =>
    notes === 0 ? "Nothing in the operating library applies." : `${plural(notes, "operating note")} ${notes === 1 ? "applies" : "apply"}.`,
  judgmentActive: "Writing the IC view.",
  judgmentDone: "IC view written.",
  evidenceActive: "Writing the evidence sections.",
  evidenceProgress: (done: number, total: number) =>
    total > 1 ? `Evidence sections: ${done} of ${total} groups written.` : "Writing the evidence sections.",
  synthesisActive: (sources: number) => `Writing the memo from ${plural(sources, "source")}.`,
  memoDone: "Memo written.",
} as const;

function envInt(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function runId() {
  return getWorkflowMetadata().workflowRunId;
}

/** Append events to the run's durable stream and fold them into the stored snapshot. */
async function publish(input: ResearchRunInput, ...events: RunEvent[]) {
  const writer = getWritable<RunEvent>().getWriter();
  try {
    for (const event of events) await writer.write(event);
  } finally {
    writer.releaseLock();
  }
  try {
    await recordRunEvents(
      { id: runId(), mode: input.mode, subject: input.subject, dealId: input.dealId, createdAt: input.createdAt },
      events
    );
  } catch (error) {
    console.warn("[research-runs] snapshot write failed", error instanceof Error ? error.message : error);
  }
}

function stage(
  stageId: string,
  label: string,
  status: "active" | "done",
  counts?: Extract<RunEvent, { type: "stage" }>["counts"]
): RunEvent {
  return { type: "stage", stage: stageId, label, status, at: Date.now(), ...(counts ? { counts } : {}) };
}

function isSplitMode() {
  return Boolean(process.env.OPENROUTER_JUDGMENT_MODEL);
}

function reportModel() {
  return process.env.OPENROUTER_REPORT_MODEL || "deepseek/deepseek-v4-pro";
}

function writerSignal() {
  return AbortSignal.timeout(envInt("ATLAS_WRITER_STEP_TIMEOUT_MS", DEFAULT_WRITER_TIMEOUT_MS));
}

function realSources(sources: ResearchSource[]) {
  return sources.filter((s) => s.type !== "placeholder");
}

/** Fetch full page text for sources whose search snippet is too short to be useful. */
async function enrichSources(sources: ResearchSource[], signal?: AbortSignal): Promise<ResearchSource[]> {
  return Promise.all(
    sources.map(async (source) => {
      if (source.snippet.length < 600 && source.url) {
        const fetched = fetchPageText(source.url);
        const pageText = signal ? await untilAborted(fetched, signal, "") : await fetched;
        if (pageText.length > source.snippet.length) {
          return { ...source, snippet: pageText };
        }
      }
      return source;
    })
  );
}

function getExtractOptions(mode: ReportMode, subject: string, signal: AbortSignal): ExtractOptions {
  return {
    mode,
    subject,
    sections: getEvidenceSections(mode),
    signal,
    model: process.env.OPENROUTER_EXTRACT_MODEL || process.env.OPENROUTER_MODEL,
    timeoutMs: envInt("ATLAS_EXTRACT_TIMEOUT_MS", DEFAULT_EXTRACT_TIMEOUT_MS),
  };
}

// ── 1. Search plan ─────────────────────────────────────────────────────────

export async function planStep(input: ResearchRunInput): Promise<{ queries: string[]; split: boolean }> {
  "use step";
  const split = isSplitMode();
  await publish(
    input,
    { type: "status", status: "running", plan: defaultPlan(split), at: Date.now() },
    stage("search_plan", STEP_COPY.planActive, "active")
  );
  const { queries } = await planQueries(input.mode, input.subject);
  await publish(input, stage("search_plan", STEP_COPY.planDone(queries.length), "done"));
  return { queries, split };
}

// ── 2. Gather: web search, SEC EDGAR and structured data in parallel ───────

export async function gatherStep(
  input: ResearchRunInput,
  queries: string[]
): Promise<{ sources: ResearchSource[]; exhibits: string[] }> {
  "use step";
  await publish(input, stage("source_gathering", STEP_COPY.gatherActive, "active"));
  const [webSources, edgarCompanySources, structured] = await Promise.all([
    gatherSources(queries, process.env.TAVILY_API_KEY, input.mode, {
      searchLimit: envInt("ATLAS_SEARCH_RESULTS_PER_QUERY", DEFAULT_SEARCH_RESULTS_PER_QUERY),
      edgarQueryLimit: envInt("ATLAS_EDGAR_QUERY_LIMIT", DEFAULT_EDGAR_QUERY_LIMIT),
      edgarResultLimit: envInt("ATLAS_EDGAR_RESULTS_PER_QUERY", DEFAULT_EDGAR_RESULTS_PER_QUERY),
    }),
    input.mode === "company"
      ? searchEdgarCompany(input.subject, envInt("ATLAS_COMPANY_EDGAR_RESULTS", DEFAULT_COMPANY_EDGAR_RESULTS))
      : Promise.resolve([]),
    gatherStructuredData({
      mode: input.mode,
      subject: input.subject,
      signal: AbortSignal.timeout(envInt("ATLAS_STRUCTURED_BUDGET_MS", DEFAULT_STRUCTURED_BUDGET_MS)),
    }).catch(() => ({ sources: [] as ResearchSource[], exhibits: [] as string[] })),
  ]);
  const sources = [...webSources, ...edgarCompanySources, ...structured.sources];
  await publish(
    input,
    stage(
      "source_gathering",
      STEP_COPY.gatherDone(sources.length, structured.exhibits.length),
      "done",
      { candidates: sources.length, exhibits: structured.exhibits.length }
    )
  );
  return { sources, exhibits: structured.exhibits };
}

// ── 3. Read the best pages, then rank ──────────────────────────────────────

export async function enrichStep(input: ResearchRunInput, rawSources: ResearchSource[]): Promise<ResearchSource[]> {
  "use step";
  // Pre-rank on search snippets so page fetches go to the best candidates.
  const candidates = rankSources(rawSources).slice(0, envInt("ATLAS_MAX_ENRICHED_SOURCES", DEFAULT_MAX_ENRICHED_SOURCES));
  await publish(input, stage("page_extraction", STEP_COPY.readActive(candidates.length), "active"));
  const enriched = await enrichSources(candidates, AbortSignal.timeout(envInt("ATLAS_PAGE_BUDGET_MS", DEFAULT_PAGE_BUDGET_MS)));
  await publish(
    input,
    stage("page_extraction", STEP_COPY.readDone(enriched.length), "done"),
    stage("source_ranking", STEP_COPY.rankActive, "active")
  );
  const ranked = rankSources(enriched).slice(0, envInt("ATLAS_DIGEST_SOURCE_LIMIT", DEFAULT_DIGEST_SOURCE_LIMIT));
  const count = realSources(ranked).length;
  await publish(input, stage("source_ranking", STEP_COPY.rankDone(count, enriched.length), "done", { sources: count }));
  return ranked;
}

// ── 4. Fact ledger ─────────────────────────────────────────────────────────

export async function factStep(input: ResearchRunInput, ranked: ResearchSource[]): Promise<EvidenceFact[]> {
  "use step";
  const top = ranked.slice(0, envInt("ATLAS_EXTRACT_SOURCES", DEFAULT_EXTRACT_SOURCES));
  await publish(input, stage("fact_ledger", STEP_COPY.factsActive(realSources(top).length), "active"));
  const facts = await buildFactLedger(
    top,
    getExtractOptions(
      input.mode,
      input.subject,
      AbortSignal.timeout(envInt("ATLAS_EXTRACT_BUDGET_MS", DEFAULT_EXTRACT_BUDGET_MS))
    )
  );
  await publish(input, stage("fact_ledger", STEP_COPY.factsDone(facts.length), "done", { facts: facts.length }));
  return facts;
}

// ── 5. Gap round ───────────────────────────────────────────────────────────

/**
 * One follow-up search for sections the ledger left thin. New sources are numbered after the
 * ranked ones, so earlier citations stay valid. Bounded by its own budget.
 */
export async function gapStep(
  input: ResearchRunInput,
  ranked: ResearchSource[],
  facts: EvidenceFact[],
  queries: string[]
): Promise<{ sources: ResearchSource[]; facts: EvidenceFact[] }> {
  "use step";
  const sections = getEvidenceSections(input.mode);
  const thin =
    facts.length > 0 ? findThinSections(facts, sections, envInt("ATLAS_GAP_MIN_FACTS", DEFAULT_GAP_MIN_FACTS)) : [];
  if (thin.length === 0) {
    await publish(input, stage("gap_filling", STEP_COPY.gapNone, "done", { thinSections: 0, gapsFilled: 0 }));
    return { sources: ranked, facts };
  }

  await publish(
    input,
    stage("gap_filling", STEP_COPY.gapActive(thin.length), "active", { thinSections: thin.length })
  );
  const signal = AbortSignal.timeout(envInt("ATLAS_GAP_BUDGET_MS", DEFAULT_GAP_BUDGET_MS));
  const gapQueries = await planGapQueries({
    mode: input.mode,
    subject: input.subject,
    thinSections: thin,
    existingQueries: queries,
    maxQueries: envInt("ATLAS_GAP_MAX_QUERIES", DEFAULT_GAP_MAX_QUERIES),
    signal,
  });
  let added: ResearchSource[] = [];
  let addedFacts: EvidenceFact[] = [];
  if (gapQueries.length > 0 && !signal.aborted) {
    const found = await untilAborted(
      gatherSources(gapQueries, process.env.TAVILY_API_KEY, input.mode, {
        searchLimit: 5,
        edgarQueryLimit: 2,
        edgarResultLimit: 2,
      }),
      signal,
      []
    );
    const candidates = rankSources(appendNewSources(ranked, found)).slice(
      0,
      envInt("ATLAS_GAP_MAX_SOURCES", DEFAULT_GAP_MAX_SOURCES)
    );
    added = appendNewSources(ranked, rankSources(await enrichSources(candidates, signal)));
    addedFacts = await buildFactLedger(added, getExtractOptions(input.mode, input.subject, signal));
  }
  const allFacts = [...facts, ...addedFacts];
  const stillThin = findThinSections(allFacts, sections, envInt("ATLAS_GAP_MIN_FACTS", DEFAULT_GAP_MIN_FACTS));
  const filled = thin.filter((s) => !stillThin.includes(s)).length;
  const sources = [...ranked, ...added];
  await publish(
    input,
    stage("gap_filling", STEP_COPY.gapDone(added.length, addedFacts.length), "done", {
      sources: realSources(sources).length,
      facts: allFacts.length,
      gapsFilled: filled,
    })
  );
  return { sources, facts: allFacts };
}

// ── 6. Writer context: sources, exhibits, operating library, deal ──────────

export function appendExhibits(digest: string, exhibits: string[]): string {
  if (exhibits.length === 0) return digest;
  return `${digest}\n\n${EXHIBITS_HEADING}\n\n${exhibits.join("\n\n")}`;
}

export async function contextStep(
  input: ResearchRunInput,
  sources: ResearchSource[],
  facts: EvidenceFact[],
  exhibits: string[]
): Promise<WriterContext> {
  "use step";
  const evidenceSections = getEvidenceSections(input.mode);
  const factLedger = formatLedger(facts, evidenceSections);
  let digest = buildSourceDigest(sources, {
    maxSources: sources.length,
    maxExcerptChars: factLedger
      ? envInt("ATLAS_LEDGER_DIGEST_EXCERPT_CHARS", DEFAULT_LEDGER_DIGEST_EXCERPT_CHARS)
      : envInt("ATLAS_DIGEST_EXCERPT_CHARS", DEFAULT_DIGEST_EXCERPT_CHARS),
  });
  // Exhibit titles carry source tokens; resolve them against the final numbering.
  digest = appendExhibits(digest, resolveExhibitCitations(exhibits, sources));

  // Each cited source carries its best grounded ledger quote, domain and date for the citation card.
  const cited: CitedSource[] = toCitedSources(sources, facts);
  await publish(
    input,
    { type: "sources", sources: cited, at: Date.now() },
    stage("operating_library", STEP_COPY.libraryActive, "active")
  );

  const [libraryChunks, dealContext] = await Promise.all([
    searchOperatingLibrary(buildReportLibraryQuery(input.mode, input.subject), 8).catch(() => []),
    buildDealContext(input.dealId).catch(() => ""),
  ]);
  const libraryContext = buildLibraryContext(libraryChunks);
  if (libraryContext) digest += `\n\nOperating library context (private, do not cite as a source):\n${libraryContext}`;
  if (dealContext) digest += `\n\n${dealContext}`;
  await publish(
    input,
    stage(
      "operating_library",
      STEP_COPY.libraryDone(libraryChunks.length),
      "done",
      { insights: libraryChunks.length }
    )
  );

  const judgment = JUDGMENT_SECTIONS[input.mode];
  const body = getRequiredSections(input.mode).filter((s) => !judgment.includes(s));
  const groupCount = Math.min(MAX_BODY_GROUPS, envInt("ATLAS_BODY_GROUPS", DEFAULT_BODY_GROUPS));
  return { digest, factLedger, sourceCount: cited.length, groups: groupSections(body, groupCount) };
}

// ── 7. Writers ─────────────────────────────────────────────────────────────

function withPrompt(input: ResearchRunInput, content: string) {
  return [...input.history, { role: "user", content }];
}

/** Drain a model stream; on failure keep what arrived. */
async function collect(stream: AsyncIterable<string>, onText?: (text: string) => Promise<void>) {
  let text = "";
  let lastFlush = Date.now();
  try {
    for await (const chunk of stream) {
      text += chunk;
      if (onText && Date.now() - lastFlush > 4_000) {
        lastFlush = Date.now();
        await onText(text);
      }
    }
    return { text };
  } catch (error) {
    return { text, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
  }
}

function draft(input: ResearchRunInput, parts: string[], drafts: string[]): RunEvent {
  return {
    type: "draft",
    markdown: assembleReport(getReportTitle(input.mode, input.subject), getRequiredSections(input.mode), drafts),
    parts,
    at: Date.now(),
  };
}

/** True when `text` carries at least one of the judgment section headings (truncation notices alone do not count). */
export function hasJudgmentSections(text: string, sections: string[]): boolean {
  const found = splitSections(text.split(TRUNCATION_NOTICE).join(""));
  return sections.some((section) => found.has(section.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()));
}

/** Split mode, pass 1: the judgment model writes the IC view. Published as soon as it lands. */
export async function judgmentStep(input: ResearchRunInput, ctx: WriterContext): Promise<string> {
  "use step";
  await publish(input, stage("judgment", STEP_COPY.judgmentActive, "active"));
  const sections = JUDGMENT_SECTIONS[input.mode];
  const write = (model: string) =>
    collect(
      streamAtlasText({
        system: getSystemPrompt(input.mode),
        messages: withPrompt(
          input,
          buildReportPrompt(
            input.mode,
            input.subject,
            ctx.digest,
            ctx.sourceCount,
            { kind: "judgment", sections },
            ctx.factLedger || undefined
          )
        ),
        temperature: 0.3,
        maxOutputTokens: envInt("ATLAS_JUDGMENT_MAX_TOKENS", envInt("ATLAS_REPORT_MAX_TOKENS", 40000)),
        model,
        reasoningEffort: getReportReasoning(model),
        signal: writerSignal(),
      })
    );
  const judgmentModel = process.env.OPENROUTER_JUDGMENT_MODEL || reportModel();
  let result = await write(judgmentModel);
  if (!hasJudgmentSections(result.text, sections) && judgmentModel !== reportModel()) {
    // Reasoning models can spend the whole output budget thinking and write nothing; the
    // faster report model still produces a usable IC view rather than a memo missing it.
    console.warn(`[atlas] ${judgmentModel} wrote no judgment sections; falling back to ${reportModel()}`);
    result = await write(reportModel());
  }
  if (!hasJudgmentSections(result.text, sections)) {
    // Retried once by the workflow runtime; no sections twice is a real failure.
    throw new Error(result.error || "The judgment model returned no usable sections.");
  }
  await publish(
    input,
    stage("judgment", STEP_COPY.judgmentDone, "done"),
    draft(input, ["judgment"], [result.text]),
    stage("evidence", STEP_COPY.evidenceActive, "active", { groupsDone: 0, groupsTotal: ctx.groups.length })
  );
  return result.text;
}
judgmentStep.maxRetries = 1;

/** Split mode, pass 2: one evidence group, briefed with the judgment draft. Never throws. */
export async function bodyStep(
  input: ResearchRunInput,
  ctx: WriterContext,
  judgment: string,
  index: number
): Promise<{ text: string; error?: string }> {
  "use step";
  const sections = ctx.groups[index];
  const model = reportModel();
  return collect(
    streamAtlasText({
      system: getSystemPrompt(input.mode),
      messages: withPrompt(
        input,
        buildReportPrompt(
          input.mode,
          input.subject,
          ctx.digest,
          ctx.sourceCount,
          { kind: "body", sections, judgmentDraft: judgment, parallel: ctx.groups.length > 1 },
          ctx.factLedger || undefined
        )
      ),
      temperature: 0.3,
      maxOutputTokens: envInt("ATLAS_REPORT_MAX_TOKENS", 24000),
      model,
      reasoningEffort: getReportReasoning(model),
      signal: writerSignal(),
    })
  );
}
bodyStep.maxRetries = 0;

/** Publish the memo so far after a body group lands: IC view plus every finished group. */
export async function draftStep(
  input: ResearchRunInput,
  judgment: string,
  bodies: { index: number; text: string }[],
  groupsTotal: number
): Promise<void> {
  "use step";
  const done = [...bodies].sort((a, b) => a.index - b.index);
  await publish(
    input,
    draft(input, ["judgment", ...done.map((b) => `body-${b.index + 1}`)], [judgment, ...done.map((b) => b.text)]),
    stage(
      "evidence",
      STEP_COPY.evidenceProgress(done.length, groupsTotal),
      "active",
      { groupsDone: done.length, groupsTotal }
    )
  );
}

/** Single-model mode: one pass writes the whole memo, published as a draft every few seconds. */
export async function singleWriterStep(input: ResearchRunInput, ctx: WriterContext): Promise<{ text: string; error?: string }> {
  "use step";
  await publish(input, stage("synthesis", STEP_COPY.synthesisActive(ctx.sourceCount), "active"));
  const model = reportModel();
  const ledger = ctx.factLedger || undefined;
  const prompt =
    input.mode === "market"
      ? buildMarketPrompt(input.subject, ctx.digest, ctx.sourceCount, ledger)
      : buildCompanyPrompt(input.subject, ctx.digest, ctx.sourceCount, ledger);
  return collect(
    streamAtlasText({
      system: getSystemPrompt(input.mode),
      messages: withPrompt(input, prompt),
      temperature: 0.3,
      maxOutputTokens: envInt("ATLAS_REPORT_MAX_TOKENS", 24000),
      model,
      reasoningEffort: getReportReasoning(model),
      signal: writerSignal(),
    }),
    (text) => publish(input, { type: "draft", markdown: text, parts: ["synthesis"], at: Date.now() })
  );
}
singleWriterStep.maxRetries = 0;

// ── 8. Finish ──────────────────────────────────────────────────────────────

export function finishNotice(errors: string[]): string {
  if (errors.length === 0) return "";
  const timedOut = errors.some((e) => /TimeoutError|AbortError/.test(e));
  return `\n\n*${
    timedOut
      ? "Part of this report ran out of time before every section was written. Re-run it for the missing sections."
      : "Part of this report failed to generate. Re-run it for the missing sections."
  }*`;
}

/** Assemble the memo in canonical order, publish it, mark the run done and close the stream. */
export async function finishStep(
  input: ResearchRunInput,
  drafts: string[],
  errors: string[],
  split: boolean
): Promise<void> {
  "use step";
  const text = split
    ? assembleReport(getReportTitle(input.mode, input.subject), getRequiredSections(input.mode), drafts)
    : drafts.join("");
  const memo = text.trim()
    ? `${text}${finishNotice(errors)}`
    : `${PRODUCT_NAME} did not receive any visible text from the configured model. Check the model setting and try again.`;
  await publish(
    input,
    stage(split ? "evidence" : "synthesis", STEP_COPY.memoDone, "done"),
    { type: "memo", markdown: memo, at: Date.now() },
    { type: "status", status: "done", at: Date.now() }
  );
  await getWritable().close();
}

export async function failStep(input: ResearchRunInput, message: string): Promise<void> {
  "use step";
  await publish(input, { type: "status", status: "failed", error: message, at: Date.now() });
  await getWritable().close();
}

