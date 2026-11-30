"use client";

import { createContext, Fragment, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, BridgeMark, Check, ChevronDown, Copy, FileDown, FileText, ResearchMark, RotateCcw } from "@/components/icons";
import { downloadAtlasExport } from "@/lib/atlas/export-client";
import { AtlasMemoCard } from "./AtlasMemoCard";
import { AtlasChart, AtlasChartPending } from "./AtlasChart";
import { ReportBlock, ReportBlockPending } from "./ReportBlocks";
import { CitationRef } from "./CitationHovercard";
import { SourcesPanel } from "./SourcesPanel";
import { ReportCover } from "./ReportCover";
import {
  ReportOutlineBar,
  ReportOutlineRail,
  jumpToSection,
  sectionDomId,
  useReportReading,
  type OutlineItem,
} from "./ReportOutline";
import { AnswerFollowUps, ReportNextSteps } from "./AnswerNextSteps";
import { AnswerFeedbackBar, type FeedbackContext } from "./AnswerFeedback";
import { reportBlockKind, replaceReportBlocksWithTables } from "@/lib/atlas/report-blocks";
import {
  REPORT_NEXT_STEPS,
  evidenceStrength,
  extractCover,
  formatAnswerMeta,
  groupSources,
  isFigure,
  looksLikeReport,
  parseReport,
  selectFollowUps,
  stripSectionLead,
  type AnswerAction,
  type AnswerFeedback,
  type AnswerMeta,
  type CitableSource,
  type EvidenceStrength,
  type ParsedReport,
  type ReportMeta,
  type ReportSection,
} from "@/lib/atlas/answer-view";
import { PRODUCT_NAME } from "@/lib/product";
import { RECEIPT } from "@/lib/brand";

export type { AnswerAction, AnswerFeedback, AnswerMeta, CitableSource, ReportMeta } from "@/lib/atlas/answer-view";

/** Sources for the message being rendered, so inline [n] markers can link to them. */
const SourcesContext = createContext<CitableSource[]>([]);

export interface AtlasChatMessageProps {
  role: "user" | "assistant";
  content: string;
  /** Research sources; run sources may carry a ledger quote, date and domain. */
  sources?: CitableSource[];
  memo?: { mode: string; query: string; confidence: string; createdAt: string };
  /** Legacy: runs a slash command ("/challenge") or sends text. Used when onAction is absent. */
  onCommand?: (command: string) => void;
  isStreaming?: boolean;
  isHidden?: boolean;
  isRevealing?: boolean;
  reportMode?: "market" | "company";
  reportQuery?: string;
  onAction?: (action: AnswerAction) => void;
  /** Chat answers: the muted line above the answer. */
  meta?: AnswerMeta;
  /** Finished reports: the cover. */
  reportMeta?: ReportMeta;
  /** Follow-up chips and the next-step bar show only on the last assistant message. */
  isLast?: boolean;
  /** Shown on the last chat answer. */
  onRegenerate?: () => void;
  onFeedback?: (feedback: AnswerFeedback) => void;
}

const MEMO_TITLE_SUFFIX = /\s+[-–]\s+(?:PE Market Research Memo|Private Company Research Memo)$/i;
const pad = (n: number) => String(n).padStart(2, "0");

export function AtlasChatMessage(props: AtlasChatMessageProps) {
  if (props.role === "user") {
    return (
      <div className="atlas-user-message flex justify-end mb-6">
        <div className="atlas-user-bubble max-w-[85%] px-4 py-3 rounded-2xl text-[15px] leading-relaxed font-geist">
          {props.content}
        </div>
      </div>
    );
  }
  return <AssistantMessage {...props} />;
}

function AssistantMessage({
  content,
  sources,
  memo,
  onCommand,
  isStreaming,
  isHidden,
  isRevealing,
  reportMode,
  reportQuery,
  onAction,
  meta,
  reportMeta,
  isLast,
  onRegenerate,
  onFeedback,
}: AtlasChatMessageProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState(false);

  const wrapperClass = isHidden
    ? "atlas-assistant-message mb-6 group/msg atlas-report-hidden"
    : isRevealing
      ? "atlas-assistant-message mb-6 group/msg atlas-report-reveal"
      : "atlas-assistant-message mb-6 group/msg";
  const visibleContent =
    !isStreaming && !isHidden && content.trim().length === 0
      ? `No text came back from ${PRODUCT_NAME}. Regenerate, or rephrase the question.`
      : content;

  const citable = useMemo(() => (sources ?? []).filter((s) => s.type !== "placeholder"), [sources]);
  const isReport = !memo && (Boolean(reportMeta) || Boolean(reportMode) || looksLikeReport(visibleContent));
  const parsed = useMemo(() => (isReport ? parseReport(visibleContent) : null), [isReport, visibleContent]);
  const exportMode = reportMeta?.mode ?? reportMode;
  const exportQuery = reportMeta?.subject ?? reportQuery;
  const done = !isStreaming && !isHidden;
  // Without isLast, the legacy signal is onCommand (passed only to the last answer); a lone finished report is last too.
  const last = isLast ?? (Boolean(onCommand) || Boolean(reportMeta));
  const canAct = Boolean(onAction || onCommand);
  const showNextBar = isReport && done && last && (canAct || Boolean(exportMode && exportQuery));

  const exportLocal = useCallback(
    async (format: "pdf" | "docx", label: string) => {
      if (!exportMode || !exportQuery) return;
      setExporting(label);
      setExportError(false);
      try {
        await downloadAtlasExport({ mode: exportMode, query: exportQuery, markdown: visibleContent }, format);
      } catch {
        setExportError(true);
      } finally {
        setExporting(null);
      }
    },
    [exportMode, exportQuery, visibleContent]
  );

  const emit = useCallback(
    (action: AnswerAction, label = "") => {
      if (onAction) return onAction(action);
      if (action.type === "ask") return onCommand?.(action.text);
      if ((action.command === "pdf" || action.command === "word") && exportMode && exportQuery) {
        return void exportLocal(action.command === "pdf" ? "pdf" : "docx", label);
      }
      onCommand?.(`/${action.command}`);
    },
    [onAction, onCommand, exportMode, exportQuery, exportLocal]
  );

  const nextSteps = useMemo(
    () => (canAct ? REPORT_NEXT_STEPS : REPORT_NEXT_STEPS.filter((s) => s.action.type === "command" && ["pdf", "word"].includes(s.action.command))),
    [canAct]
  );
  const followUps = useMemo(
    () => (!isReport && done && last && canAct ? selectFollowUps(visibleContent) : []),
    [isReport, done, last, canAct, visibleContent]
  );
  const sourceGroups = useMemo(
    () => (sourcesOpen ? groupSources(citable, parsed?.sections ?? [{ title: "Answer", body: visibleContent }]) : []),
    [sourcesOpen, citable, parsed, visibleContent]
  );

  const revealSection = useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      requestAnimationFrame(() => jumpToSection(id));
    },
    []
  );

  const feedbackContext: FeedbackContext = {
    kind: isReport ? "report" : "chat",
    mode: exportMode,
    subject: exportQuery,
    excerpt: visibleContent.slice(0, 400),
  };
  const metaLine = formatAnswerMeta(meta, citable.length);

  return (
    <div className={wrapperClass}>
      <div className="atlas-response-body min-w-0">
        <SourcesContext.Provider value={citable}>
          {memo && sources ? (
            <AtlasMemoCard
              mode={memo.mode}
              query={memo.query}
              content={content}
              sources={sources}
              confidence={memo.confidence}
              createdAt={memo.createdAt}
            />
          ) : isReport && parsed ? (
            <ReportView
              parsed={parsed}
              sources={citable}
              reportMeta={reportMeta}
              reportMode={reportMode}
              reportQuery={reportQuery}
              isStreaming={Boolean(isStreaming)}
              collapsed={collapsed}
              setCollapsed={setCollapsed}
              onJump={revealSection}
              onOpenSources={citable.length > 0 ? () => setSourcesOpen(true) : undefined}
            />
          ) : (
            <div className="ans">
              <p className="ans-presence">
                <span className="ans-presence__mark" aria-hidden="true">
                  <ResearchMark size={12} />
                </span>
                <span className="ans-presence__name">{PRODUCT_NAME}</span>
                {done && metaLine && (
                  <span className="ans-presence__meta" title={meta?.model}>
                    {metaLine}
                  </span>
                )}
              </p>
              <div className="atlas-prose ans-prose text-[15.5px] leading-[1.72] text-ink/90 font-geist">
                <MarkdownContent content={visibleContent} />
                {isStreaming && <StreamingCursor />}
              </div>
            </div>
          )}
        </SourcesContext.Provider>

        {!memo && !isReport && done && citable.length > 0 && <SourceList sources={citable} />}

        {/* Response actions */}
        {done && visibleContent.length > 20 && (
          <div className="atlas-msg-actions ans-actions">
            <CopyButton text={replaceReportBlocksWithTables(visibleContent)} />
            {exportMode && exportQuery && !showNextBar && (
              <>
                <ExportButton format="pdf" content={visibleContent} mode={exportMode} query={exportQuery} />
                <ExportButton format="docx" content={visibleContent} mode={exportMode} query={exportQuery} />
              </>
            )}
            {isReport && citable.length > 0 && (
              <button type="button" className="ans-action" onClick={() => setSourcesOpen(true)}>
                <BookOpen size={13} aria-hidden="true" />
                <span>{RECEIPT.title} ({citable.length})</span>
              </button>
            )}
            {!isReport && last && onRegenerate && (
              <button type="button" className="ans-action" onClick={onRegenerate} title="Write this answer again">
                <RotateCcw size={13} aria-hidden="true" />
                <span>Regenerate</span>
              </button>
            )}
            <span className="ans-actions__spacer" />
            <AnswerFeedbackBar context={feedbackContext} onFeedback={onFeedback} />
          </div>
        )}

        {followUps.length > 0 && <AnswerFollowUps chips={followUps} onAction={(a) => emit(a)} />}

        {showNextBar && (
          <ReportNextSteps
            steps={nextSteps}
            busy={exporting}
            onAction={(action) => emit(action, nextSteps.find((s) => s.action === action)?.label)}
          />
        )}
        {exportError && (
          <p className="ans-error" role="status">
            The export did not finish. Run it again, or copy the text.
          </p>
        )}
      </div>

      <SourcesPanel
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        groups={sourceGroups}
        onJump={
          parsed
            ? (title) => {
                const section = parsed.sections.find((s) => s.title === title);
                if (!section) return;
                setSourcesOpen(false);
                revealSection(section.id);
              }
            : undefined
        }
      />
    </div>
  );
}

/** A report as a document: cover, numbered sections with evidence markers, and an outline. */
function ReportView({
  parsed,
  sources,
  reportMeta,
  reportMode,
  reportQuery,
  isStreaming,
  collapsed,
  setCollapsed,
  onJump,
  onOpenSources,
}: {
  parsed: ParsedReport;
  sources: CitableSource[];
  reportMeta?: ReportMeta;
  reportMode?: "market" | "company";
  reportQuery?: string;
  isStreaming: boolean;
  collapsed: Set<string>;
  setCollapsed: (update: (prev: Set<string>) => Set<string>) => void;
  onJump: (id: string) => void;
  onOpenSources?: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const showCover = !isStreaming && Boolean(reportMeta || reportMode);
  const exec = parsed.sections[0] && /executive read/i.test(parsed.sections[0].title) ? parsed.sections[0] : null;
  const cover = useMemo(() => (showCover && exec ? extractCover(exec.body) : null), [showCover, exec]);

  const sections: ReportSection[] = useMemo(
    () =>
      parsed.sections.map((s) => ({
        ...s,
        body: stripSectionLead(cover && s === exec ? cover.rest : s.body, s.title),
      })),
    [parsed, cover, exec]
  );
  const strengths = useMemo(() => {
    const map = new Map<string, EvidenceStrength | null>();
    if (isStreaming || sources.length === 0) return map;
    for (const s of parsed.sections) map.set(s.id, evidenceStrength(s.title, s.body, sources));
    return map;
  }, [parsed, sources, isStreaming]);

  const items: OutlineItem[] = sections.map((s) => ({ id: s.id, title: s.title, number: s.number, strength: strengths.get(s.id) }));
  const ids = useMemo(() => sections.map((s) => s.id), [sections]);
  const reading = useReportReading(frameRef, ids);
  const showOutline = !isStreaming && sections.length >= 3;

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const outlineProps = {
    items,
    activeId: reading.activeId,
    progress: reading.progress,
    collapsedCount: collapsed.size,
    onJump,
    onSetAll: (all: boolean) => setCollapsed(() => (all ? new Set(ids) : new Set())),
    onOpenSources,
    sourceCount: sources.length,
  };

  const title =
    reportMeta?.subject ?? reportQuery ?? parsed.title?.replace(MEMO_TITLE_SUFFIX, "") ?? "Research report";

  return (
    <div className={showOutline ? "rpt-frame has-outline" : "rpt-frame"} ref={frameRef}>
      <article className="rpt-doc" aria-label={title}>
        {showCover ? (
          <ReportCover
            title={title}
            mode={reportMode}
            meta={reportMeta}
            sourceCount={sources.length}
            verdict={cover?.verdict ? <InlineMarkdown text={cover.verdict} /> : undefined}
            kpis={
              cover?.kpis ? (
                <ReportBlock kind="kpis" source={cover.kpis} renderInline={(text) => <InlineMarkdown text={text} />} />
              ) : undefined
            }
            onOpenSources={onOpenSources}
          />
        ) : (
          parsed.title && <h2 className="rpt-title">{parsed.title}</h2>
        )}
        {showOutline && <ReportOutlineBar {...outlineProps} />}
        <div className="atlas-prose rpt-prose">
          {parsed.preamble && <MarkdownContent content={parsed.preamble} />}
          {sections.map((section, i) => (
            <Fragment key={section.id}>
              {i > 0 && <SectionDivider />}
              <ReportSectionView
                section={section}
                strength={strengths.get(section.id) ?? null}
                collapsed={collapsed.has(section.id)}
                onToggle={() => toggle(section.id)}
              />
            </Fragment>
          ))}
          {isStreaming && <StreamingCursor />}
        </div>
      </article>
      {showOutline && (
        <aside className="rpt-rail">
          <ReportOutlineRail {...outlineProps} />
        </aside>
      )}
    </div>
  );
}

/** The bridge rule between top-level report sections: a hairline with the small bridge mark. */
function SectionDivider() {
  return (
    <div className="rpt-divider" aria-hidden="true">
      <BridgeMark size={12} />
    </div>
  );
}

function ReportSectionView({
  section,
  strength,
  collapsed,
  onToggle,
}: {
  section: ReportSection;
  strength: EvidenceStrength | null;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const domId = sectionDomId(section.id);
  return (
    <section id={domId} className={collapsed ? "rpt-section is-collapsed" : "rpt-section"} aria-labelledby={`${domId}-h`}>
      <div className="rpt-section__head">
        <h3 id={`${domId}-h`} tabIndex={-1}>
          <span className="rpt-section__num">{pad(section.number)}</span>
          <span>{section.title}</span>
        </h3>
        {strength && <EvidenceMarker strength={strength} />}
        <button
          type="button"
          className="rpt-section__toggle"
          aria-expanded={!collapsed}
          aria-controls={`${domId}-body`}
          aria-label={`${collapsed ? "Expand" : "Collapse"} ${section.title}`}
          onClick={onToggle}
        >
          <ChevronDown size={14} />
        </button>
      </div>
      <div id={`${domId}-body`} className="rpt-section__body" hidden={collapsed}>
        <MarkdownContent content={section.body} />
      </div>
    </section>
  );
}

const EVIDENCE_LABEL = { strong: "Strong", moderate: "Moderate", thin: "Thin" } as const;

/** Strong / moderate / thin, from how many distinct sources and filings the section cites. */
function EvidenceMarker({ strength }: { strength: EvidenceStrength }) {
  return (
    <span className={`rpt-ev rpt-ev--${strength.level}`} tabIndex={0}>
      <span className="rpt-ev__bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="rpt-ev__label">{EVIDENCE_LABEL[strength.level]}</span>
      <span className="rpt-ev__tip">{strength.reason}</span>
    </span>
  );
}

/** Collapsible list of the sources a chat answer drew on */
function SourceList({ sources }: { sources: CitableSource[] }) {
  return (
    <details className="atlas-source-list mt-3 pl-1 font-geist text-[13px] text-stone">
      <summary className="cursor-pointer select-none font-medium">
        {RECEIPT.title} ({sources.length})
      </summary>
      <ol className="mt-2 space-y-1">
        {sources.map((source) => (
          <li key={`${source.rank}-${source.url || source.title}`} className="flex gap-2">
            <span className="shrink-0 tabular-nums text-stone/60">[{source.rank}]</span>
            {source.url ? (
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 truncate hover:text-accent"
                title={source.url}
              >
                {source.title}
              </a>
            ) : (
              <span className="min-w-0 truncate">{source.title}</span>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** A single caret at the end of streaming text */
function StreamingCursor() {
  return <span className="ans-caret" aria-hidden="true" />;
}

/** Clipboard actions report both success and browser permission failures. */
function CopyButton({ text, table = false }: { text: string; table?: boolean }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const [copying, setCopying] = useState(false);
  const label = table ? "Copy table" : "Copy response";

  const handleCopy = async () => {
    setCopying(true);
    setStatus("idle");
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("error");
    } finally {
      setCopying(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        disabled={copying}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-stone/60 hover:text-stone hover:bg-stone/6 transition-colors disabled:opacity-40"
        title={label}
        aria-label={label}
      >
        {status === "copied" ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.5} />}
        {table && <span className="text-xs">{copying ? "Copying…" : status === "copied" ? "Copied" : label}</span>}
      </button>
      <span role="status" aria-live="polite" className={status === "error" ? "text-xs text-stone" : "sr-only"}>
        {status === "copied" ? `${table ? "Table" : "Response"} copied to clipboard.` : status === "error" ? "Could not copy. Check clipboard permissions and try again." : ""}
      </span>
    </>
  );
}

/** Preserve cell boundaries when pasting into a spreadsheet. */
function tableAsTsv(headers: string[], rows: string[][]): string {
  return [headers, ...rows].map((row) => row.map((cell) => {
    const plain = cell.replace(/\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g, (_match, bold, italic, code) => bold ?? italic ?? code);
    return /[\t\n\r"]/.test(plain) ? `"${plain.replace(/"/g, '""')}"` : plain;
  }).join("\t")).join("\n");
}

/** Parse a pipe-delimited markdown table row into trimmed cells */
function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function isTableRow(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line) || /\|/.test(line.trim());
}

/** Inline markdown renderer: handles headings, bold, bullets, rules, paragraphs, tables, blockquotes */
function MarkdownContent({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: ReactNode[] = [];
  let listBuffer: { text: string; ordered: boolean }[] = [];
  let key = 0;

  const flushList = () => {
    if (listBuffer.length === 0) return;
    const ordered = listBuffer[0].ordered;
    const Tag = ordered ? "ol" : "ul";
    elements.push(
      <Tag key={key++} className={`space-y-1.5 my-3 ${ordered ? "list-decimal" : "list-disc"} ml-5`}>
        {listBuffer.map((item, i) => (
          <li key={i} className="text-ink/80 pl-0.5 leading-relaxed">
            <InlineMarkdown text={item.text} lead />
          </li>
        ))}
      </Tag>
    );
    listBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced block: ```vega-lite renders a chart; ```kpis, ```bullbear and ```risks render report blocks; any other language renders as code.
    if (trimmed.startsWith("```")) {
      flushList();
      const lang = trimmed.slice(3).trim().toLowerCase();
      const body: string[] = [];
      let closed = false;
      for (i += 1; i < lines.length; i++) {
        if (lines[i].trim() === "```") {
          closed = true;
          break;
        }
        body.push(lines[i]);
      }
      if (lang === "vega-lite" || lang === "vegalite") {
        elements.push(
          closed ? (
            <AtlasChart
              key={key++}
              source={body.join("\n")}
              renderTitle={(title) => <InlineMarkdown text={title} />}
            />
          ) : (
            <AtlasChartPending key={key++} />
          )
        );
      } else if (reportBlockKind(lang)) {
        const kind = reportBlockKind(lang)!;
        elements.push(
          closed ? (
            <ReportBlock
              key={key++}
              kind={kind}
              source={body.join("\n")}
              renderInline={(text) => <InlineMarkdown text={text} />}
            />
          ) : (
            <ReportBlockPending key={key++} kind={kind} source={body.join("\n")} />
          )
        );
      } else {
        elements.push(
          <pre key={key++} className="my-4 overflow-x-auto rounded-lg bg-[oklch(95%_0.006_240)] px-4 py-3 text-[13px] text-ink/80">
            <code>{body.join("\n")}</code>
          </pre>
        );
      }
      continue;
    }

    // Table: header row + separator + data rows
    if (
      isTableRow(line) &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      flushList();
      const headers = parseTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i]) && !isTableSeparator(lines[i])) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      i--; // Outer loop will increment
      elements.push(
        <div key={key++} className="atlas-table-wrap my-5">
          <div className="atlas-table-toolbar flex items-center justify-end gap-2 mb-1">
            <CopyButton text={tableAsTsv(headers, rows)} table />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px] font-geist">
              <thead>
                <tr className="border-b border-line/40">
                  {headers.map((h, j) => (
                    <th
                      key={j}
                      scope="col"
                      className="text-left font-semibold text-stone/70 text-[13.5px] px-3 py-2"
                    >
                      <InlineMarkdown text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr
                    key={ri}
                    className="border-b border-line/15 last:border-b-0 hover:bg-accent/3 transition-colors"
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className="px-3 py-2.5 align-top text-ink/85 leading-relaxed"
                      >
                        <InlineMarkdown text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (trimmed === "---" || trimmed === "***" || trimmed === "___") {
      flushList();
      elements.push(<hr key={key++} className="border-line/20 my-6" />);
      continue;
    }

    // Blockquote / callout
    if (trimmed.startsWith("> ")) {
      flushList();
      elements.push(
        <blockquote
          key={key++}
          className="my-4 rounded-lg border border-line/30 bg-accent/5 px-4 py-3 text-[14px] text-ink/85 leading-relaxed"
        >
          <InlineMarkdown text={trimmed.slice(2)} />
        </blockquote>
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith("#### ")) {
      flushList();
      elements.push(
        <h5 key={key++} className="text-xs font-semibold text-stone/60 mt-5 mb-1.5 font-geist">
          {trimmed.replace("#### ", "")}
        </h5>
      );
      continue;
    }
    if (trimmed.startsWith("### ")) {
      flushList();
      elements.push(
        <h4 key={key++} className="ans-h3 font-geist text-[16px] text-ink font-semibold">
          {trimmed.replace("### ", "")}
        </h4>
      );
      continue;
    }
    if (trimmed.startsWith("## ")) {
      flushList();
      elements.push(
        <h3 key={key++} className="font-geist text-[20px] text-ink font-semibold mt-8 mb-3 pb-1.5 border-b border-line/30">
          {trimmed.replace("## ", "")}
        </h3>
      );
      continue;
    }
    if (trimmed.startsWith("# ")) {
      flushList();
      elements.push(
        <h2 key={key++} className="font-geist text-[24px] text-ink font-semibold mt-2 mb-4 leading-tight">
          {trimmed.replace("# ", "")}
        </h2>
      );
      continue;
    }

    // Numbered list
    const numberedMatch = trimmed.match(/^(\d+)\.\s(.+)/);
    if (numberedMatch) {
      listBuffer.push({ text: numberedMatch[2], ordered: true });
      continue;
    }

    // Bullet points
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const bulletBody = trimmed.slice(2).trim();
      // Defense: if the bullet body is just **bold text** with no following
      // prose, it's a pseudo-heading the model emitted by mistake. Promote it
      // to a subheading so it doesn't sit at the same hierarchy as real items.
      const headingMatch = bulletBody.match(/^\*\*([^*]+?)\*\*[.:]?$/);
      if (headingMatch) {
        flushList();
        elements.push(
          <h5
            key={key++}
            className="text-[11px] font-semibold text-stone/60 mt-5 mb-2 font-geist"
          >
            {headingMatch[1].replace(/[.:]$/, "")}
          </h5>
        );
        continue;
      }
      listBuffer.push({ text: bulletBody, ordered: false });
      continue;
    }

    // Empty line
    if (!trimmed) {
      flushList();
      continue;
    }

    // Paragraph
    flushList();
    elements.push(
      <p key={key++} className="mb-3 leading-[inherit]">
        <InlineMarkdown text={trimmed} lead />
      </p>
    );
  }

  flushList();
  return <>{elements}</>;
}

/** Export to PDF or DOCX */
function ExportButton({
  format,
  content,
  mode,
  query,
}: {
  format: "pdf" | "docx";
  content: string;
  mode: "market" | "company";
  query: string;
}) {
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setFailed(false);
    try {
      await downloadAtlasExport({ mode, query, markdown: content }, format);
    } catch {
      setFailed(true);
    } finally {
      setExporting(false);
    }
  }, [exporting, format, content, mode, query]);

  const Icon = format === "pdf" ? FileText : FileDown;
  const label = format === "pdf" ? "PDF" : "Word";

  return (
    <>
      <button
        type="button"
        onClick={handleExport}
        disabled={exporting}
        className="ans-action"
        title={`Export as ${label}`}
        aria-label={`Export as ${label}`}
      >
        <Icon size={13} aria-hidden="true" />
        <span>{exporting ? "Exporting…" : label}</span>
      </button>
      {failed && (
        <span role="status" className="ans-error">
          The {label} export did not finish. Run it again, or copy the text.
        </span>
      )}
    </>
  );
}

/** Turns [3] or [3, 5] markers into citation links with a source card, when they match a known rank. */
function CitedText({ text }: { text: string }) {
  const sources = useContext(SourcesContext);
  if (sources.length === 0) return <>{text}</>;

  const parts = text.split(/(\[\d+(?:\s*[,;]\s*\d+)*\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const match = part.match(/^\[(\d+(?:\s*[,;]\s*\d+)*)\]$/);
        if (!match) return part;

        const ranks = match[1].split(/\s*[,;]\s*/).map(Number);
        const cited = ranks.map((rank) => sources.find((s) => s.rank === rank));
        if (cited.some((source) => !source)) return part;

        return (
          <sup key={i} className="atlas-citation">
            {cited.map((source, j) => (
              <span key={`${source!.rank}-${j}`}>
                {j > 0 && <span className="atlas-citation__sep">,</span>}
                <CitationRef source={source!} />
              </span>
            ))}
          </sup>
        );
      })}
    </>
  );
}

/**
 * Inline **bold**, *italic*, `code` and [n] citations. Bold is kept for what it should mark: a
 * figure (cobalt, tabular) or the lead phrase of a bullet or paragraph. Bold elsewhere in a
 * sentence is toned down to medium weight so answers do not read as bold soup.
 */
function InlineMarkdown({ text, lead = false }: { text: string; lead?: boolean }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  const first = parts.findIndex((p) => p.trim() !== "");
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          const inner = part.slice(2, -2);
          const className = isFigure(inner) ? "ans-fig" : lead && i === first ? "ans-lead" : "ans-em";
          return (
            <strong key={i} className={className}>
              <CitedText text={inner} />
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*") && !part.startsWith("**") && part.length > 2) {
          return <em key={i} className="italic"><CitedText text={part.slice(1, -1)} /></em>;
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
          return (
            <code key={i} className="px-1.5 py-0.5 bg-[oklch(95%_0.006_240)] rounded-md text-[13px] text-ink/75">
              {part.slice(1, -1)}
            </code>
          );
        }
        return <span key={i}><CitedText text={part} /></span>;
      })}
    </>
  );
}
