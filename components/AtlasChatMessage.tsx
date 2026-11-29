"use client";

import { createContext, useContext, useState, useCallback } from "react";
import { Check, Copy, FileText, FileDown } from "@/components/icons";
import type { ResearchSource } from "@/lib/atlas/types";
import { downloadAtlasExport } from "@/lib/atlas/export-client";
import { AtlasMemoCard } from "./AtlasMemoCard";
import { AtlasCommandBar } from "./AtlasCommandBar";
import { AtlasChart, AtlasChartPending } from "./AtlasChart";
import { PRODUCT_NAME } from "@/lib/product";

/** Sources for the message being rendered, so inline [n] markers can link to them. */
const SourcesContext = createContext<ResearchSource[]>([]);

interface AtlasChatMessageProps {
  role: "user" | "assistant";
  content: string;
  sources?: ResearchSource[];
  memo?: { mode: string; query: string; confidence: string; createdAt: string };
  onCommand?: (command: string) => void;
  isStreaming?: boolean;
  isHidden?: boolean;
  isRevealing?: boolean;
  reportMode?: "market" | "company";
  reportQuery?: string;
}

export function AtlasChatMessage({
  role,
  content,
  sources,
  memo,
  onCommand,
  isStreaming,
  isHidden,
  isRevealing,
  reportMode,
  reportQuery,
}: AtlasChatMessageProps) {
  if (role === "user") {
    return (
      <div className="atlas-user-message flex justify-end mb-6">
        <div className="atlas-user-bubble max-w-[85%] px-4 py-3 rounded-2xl text-[15px] leading-relaxed font-geist">
          {content}
        </div>
      </div>
    );
  }

  const wrapperClass = isHidden
    ? "atlas-assistant-message mb-6 group/msg atlas-report-hidden"
    : isRevealing
      ? "atlas-assistant-message mb-6 group/msg atlas-report-reveal"
      : "atlas-assistant-message mb-6 group/msg";
  const visibleContent =
    !isStreaming && !isHidden && content.trim().length === 0
      ? `${PRODUCT_NAME} did not return any visible text. Check the model setting and try again.`
      : content;

  return (
    <div className={wrapperClass}>
      <div className="atlas-response-body min-w-0">
        {memo && sources ? (
          <AtlasMemoCard
            mode={memo.mode}
            query={memo.query}
            content={content}
            sources={sources}
            confidence={memo.confidence}
            createdAt={memo.createdAt}
          />
        ) : (
          <div className="relative">
            <div className="atlas-prose text-[15.5px] leading-[1.72] text-ink/90 font-geist">
              <SourcesContext.Provider value={sources ?? []}>
                <MarkdownContent content={visibleContent} />
              </SourcesContext.Provider>
              {isStreaming && <StreamingCursor />}
            </div>
          </div>
        )}

        {!memo && !isStreaming && !isHidden && sources && sources.length > 0 && (
          <SourceList sources={sources} />
        )}

        {/* Response actions */}
        {!isStreaming && !isHidden && visibleContent.length > 20 && (
          <div className="atlas-msg-actions mt-1 flex items-center gap-0.5 pl-1">
            <CopyButton text={visibleContent} />
            {reportMode && reportQuery && (
              <>
                <ExportButton format="pdf" content={visibleContent} mode={reportMode} query={reportQuery} />
                <ExportButton format="docx" content={visibleContent} mode={reportMode} query={reportQuery} />
              </>
            )}
          </div>
        )}

        {/* Command bar */}
        {onCommand && !isStreaming && !isHidden && (
          <div className="mt-2.5 pl-1">
            <AtlasCommandBar onCommand={onCommand} compact />
          </div>
        )}
      </div>
    </div>
  );
}

/** Collapsible list of the sources a report was built from */
function SourceList({ sources }: { sources: ResearchSource[] }) {
  return (
    <details className="atlas-source-list mt-3 pl-1 font-geist text-[13px] text-stone">
      <summary className="cursor-pointer select-none font-medium">
        Sources ({sources.length})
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

/** Shimmer dot at end of streaming text */
function StreamingCursor() {
  return (
    <span className="inline-flex items-center gap-0.5 ml-1.5 -mb-0.5">
      <span className="atlas-streaming-dot inline-block w-1.5 h-1.5 rounded-full bg-accent/50" />
    </span>
  );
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
  const elements: React.ReactNode[] = [];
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
            <InlineMarkdown text={item.text} />
          </li>
        ))}
      </Tag>
    );
    listBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced block: ```vega-lite renders a chart; any other language renders as code.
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
        <h4 key={key++} className="font-geist text-[16px] text-ink font-medium mt-6 mb-2">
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
        <InlineMarkdown text={trimmed} />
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

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadAtlasExport({
        mode,
        query,
        markdown: content,
      }, format);
    } catch {
      // Export errors are non-critical
    } finally {
      setExporting(false);
    }
  }, [exporting, format, content, mode, query]);

  const Icon = format === "pdf" ? FileText : FileDown;
  const label = format.toUpperCase();

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={exporting}
      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-stone/40 hover:text-stone/70 hover:bg-stone/6 transition-colors disabled:opacity-40"
      title={`Export as ${label}`}
      aria-label={`Export response as ${label}`}
    >
      <Icon size={13} strokeWidth={1.5} />
      <span className="text-[10px] font-geist font-medium">{label}</span>
    </button>
  );
}

/** Turns [3] or [3, 5] markers into superscript links when they match a known source rank. */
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
          <sup key={i} className="atlas-citation ml-0.5 text-[10.5px] font-medium">
            [
            {cited.map((source, j) => (
              <span key={source!.rank}>
                {j > 0 && ", "}
                {source!.url ? (
                  <a
                    href={source!.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={source!.title}
                    className="text-accent hover:underline"
                  >
                    {source!.rank}
                  </a>
                ) : (
                  source!.rank
                )}
              </span>
            ))}
            ]
          </sup>
        );
      })}
    </>
  );
}

/** Handles inline **bold**, *italic*, and `code`, plus [n] source citations */
function InlineMarkdown({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="font-semibold text-ink">
              <CitedText text={part.slice(2, -2)} />
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*") && !part.startsWith("**")) {
          return <em key={i} className="italic"><CitedText text={part.slice(1, -1)} /></em>;
        }
        if (part.startsWith("`") && part.endsWith("`")) {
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
