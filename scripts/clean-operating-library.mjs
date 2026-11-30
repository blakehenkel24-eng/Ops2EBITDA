/**
 * Flag and drop junk chunks (front matter, TOC, index, references, footnotes, bios, copyright,
 * tiny or numeric-heavy fragments) from the operating-library index.
 *
 * Usage:
 *   node scripts/clean-operating-library.mjs [source-index.json] [--out output/operating-library-clean.json]
 *        [--llm]   optional cheap LLM pass on borderline chunks (needs OPENROUTER_API_KEY; use --env-file=.env.local)
 *
 * The source file is never modified. Heuristics favour precision: a chunk is dropped only when a
 * rule fires with strong evidence. Writes the cleaned index plus output/operating-library-clean-report.md.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--out"));
const SRC = positional[0] || "../AtlasIQ - PE Market Research/.atlasiq/operating-library/index.json";
const OUT = opt("--out", "output/operating-library-clean.json");
const REPORT = OUT.replace(/\.json$/, "-report.md");
const USE_LLM = flag("--llm");

const count = (s, re) => (s.match(re) || []).length;

const BIO_RE = /\b[A-Z][a-z]+ (?:[A-Z]\. )?[A-Z][a-z]+ (?:is|was) (?:a|an|the) (?:\w+ ){0,2}(?:director|partner|manager|founder|professor|principal|chairman|author|associate|president|vice president)\b/;
const TAIL_RE = /\b(?:Notes|Endnotes|References|Bibliography)\s+1[.\s]/;

/**
 * Real prose followed by a trailing notes/references/bio block: keep the prose, cut the tail.
 * Returns {text, trimmed}. If the notes dominate the chunk (marker in the first 35%), text is left
 * unchanged so classify() can drop it.
 */
export function trimNotesTail(raw) {
  const t = raw.replace(/\s+/g, " ").trim();
  const m = TAIL_RE.exec(t);
  const b = BIO_RE.exec(t);
  const r = noteRunStart(t);
  const cut = Math.min(m ? m.index : Infinity, b ? b.index : Infinity, r >= 0 ? r : Infinity);
  if (!Number.isFinite(cut) || cut < 400) return { text: raw, trimmed: false };
  return { text: t.slice(0, cut).trim(), trimmed: true };
}

/** Start index of the first run of >=5 consecutive ascending note numbers ("12 Yale ... 13 The ... 14 Ibid"), or -1. */
export function noteRunStart(t) {
  const toks = [...t.matchAll(/(?:^|[\s.])(\d{1,3})(?=\s(?:[A-Z“"‘(]|ibid))/g)].map((m) => ({ n: Number(m[1]), i: m.index + (m[0].length - m[1].length) }));
  for (let a = 0; a < toks.length; a++) {
    let len = 1, last = toks[a].n, endI = toks[a].i;
    for (let b = a + 1; b < toks.length && len < 5; b++) if (toks[b].n === last + 1) { len++; last = toks[b].n; endI = toks[b].i; }
    if (len < 5 || endI - toks[a].i > 600) continue; // inline superscripts are spread far apart; real notes are packed
    // Dense and citation-like only: 5 notes inside ~700 chars, with years/Ibid/URLs (not tables or inline superscripts).
    const span = t.slice(toks[a].i, toks[a].i + 700);
    if (count(span, /\b(?:19|20)\d{2}\b|\bIbid\b|www\.|http/g) >= 3) return toks[a].i;
  }
  return -1;
}

/** Each rule returns a reason string when the chunk is junk, else null. */
export function classify(raw) {
  const t = raw.replace(/\s+/g, " ").trim();
  const lower = t.toLowerCase();
  const words = t.split(" ").filter(Boolean);
  const nonSpace = t.replace(/\s/g, "").length || 1;
  const digitRatio = count(t, /\d/g) / nonSpace;
  const per1k = (n) => (n / Math.max(t.length, 1)) * 1000;

  if (t.length < 250) return "too short (<250 chars)";

  // Copyright / publisher page
  const copyright = count(lower, /all rights reserved|library of congress|isbn|printed in|copyright ©|©\s?\d{4}|cataloguing[- ]in[- ]publication|british library|first published|no part of this (book|publication)|permission of the publisher|typeset|john wiley|palgrave|cip data/g);
  if (copyright >= 3) return "copyright / publisher page";

  // Table of contents / list of figures
  const tocEntries = count(t, /(?:\b\d{1,2}(?:\.\d{1,2})?\s+)?[A-Z][^.\d]{3,70}?\s\d{1,3}(?=\s+(?:\d{1,2}(?:\.\d{1,2})?\s+)?[A-Z])/g);
  const figNums = count(t, /\b\d{1,2}\.\d{1,2}\s+[A-Z]/g);
  if (/\b(contents|list of (figures|tables|illustrations|exhibits)|acknowledg(e)?ments|foreword|preface)\b/.test(lower.slice(0, 200)) && (tocEntries >= 6 || figNums >= 6))
    return "table of contents / front matter";
  if (figNums >= 12 && digitRatio > 0.12) return "table of contents / list of figures";
  if (tocEntries >= 15 && digitRatio > 0.1) return "table of contents";

  // Index pages: many "term, 12, 45-47" entries
  const indexEntries = count(t, /[A-Za-z][A-Za-z' &-]{2,40},\s?\d{1,3}(?!\d)(?:\s?[-–]\s?\d{1,3}(?!\d))?(?:,\s?\d{1,3}(?!\d)(?:\s?[-–]\s?\d{1,3}(?!\d))?)*/g);
  if (indexEntries >= 12 && per1k(indexEntries) > 5) return "index page";

  // References / bibliography
  const refSignals = count(t, /\(\s?(?:19|20)\d{2}[a-z]?\s?\)|\bet al\.?|\bpp?\.\s?\d+|\bvol\.\s?\d+|\bjournal of\b|\bharvard business review\b|\bnew york:|\blondon:|\bboston,? ma|\bpress,? (?:19|20)\d{2}|\bretrieved from|\bhttps?:\/\/|\bwww\.|\bdoi\b|\bssrn\b|\bworking paper\b/gi);
  const hasRefHeader = /\b(references|bibliography|further reading|select(ed)? bibliography|sources)\b/.test(lower.slice(0, 120));
  if (refSignals >= 8 && per1k(refSignals) > 4) return "references / bibliography";
  if (hasRefHeader && refSignals >= 4) return "references / bibliography";

  // Footnotes / endnotes: numbered notes, ibid
  const noteStarts = count(t, /(?:^|\s)\d{1,3}\s(?:[A-Z][a-z]+\s){1,3}(?:\(|,|and\b|‘|“|"|'|ibid|op\. cit|see\b|cf\.)/g);
  const ibid = count(lower, /\bibid\b|\bop\. ?cit\b|\bloc\. ?cit\b|\bsee chapter \d+|\bsee also\b/g);
  if (/^(notes|endnotes|footnotes)\b/.test(lower.slice(0, 40)) && (noteStarts >= 3 || ibid >= 1)) return "footnotes / endnotes";
  if (ibid >= 3 && refSignals >= 4) return "footnotes / endnotes";
  if (noteStarts >= 10 && per1k(noteStarts) > 5) return "footnotes / endnotes";

  // Author / contributor bios
  const bio = count(lower, /\bis (?:the )?(?:author|co-?author|editor|founder|chairman|managing partner|a partner|a senior|a professor|an? (?:associate|adjunct|visiting)|professor)\b|\bholds an? (?:mba|ph\.?d|master|bachelor|degree)|\bgraduated from\b|\breceived (?:his|her) (?:mba|ph\.?d|b\.?a|b\.?s|degree)|\bprior to joining\b|\bhe lives in\b|\bshe lives in\b|\bmarried with\b|\babout the (?:author|authors|contributors|editors)\b|\bprevious(?:ly)? (?:he|she) (?:worked|was)\b/g);
  if (bio >= 4) return "author / contributor bios";
  if (/about the (author|authors|contributors|editors)/.test(lower.slice(0, 150)) && bio >= 2) return "author / contributor bios";

  if (noteRunStart(t) >= 0) return "footnotes / endnotes (numbered note run)";

  // Numeric-heavy fragment (page-number lists, data dumps)
  if (digitRatio > 0.3) return "numeric-heavy fragment";

  // Very low prose density: few sentence terminators for the length
  const sentences = count(t, /[.!?](?:\s|$)/g);
  if (words.length > 80 && sentences < 2 && tocEntries >= 5) return "list-like fragment without prose";

  return null;
}

/** Borderline = looks suspicious but no rule fired; sent to the optional LLM pass. */
function borderline(raw) {
  const t = raw.replace(/\s+/g, " ").trim();
  const sentences = count(t, /[.!?](?:\s|$)/g);
  const digitRatio = count(t, /\d/g) / (t.replace(/\s/g, "").length || 1);
  const caps = count(t, /\b[A-Z][a-z]+\b/g) / Math.max(t.split(" ").length, 1);
  return t.length < 600 || digitRatio > 0.15 || sentences < 4 || caps > 0.5;
}

async function llmJunk(chunk) {
  const key = process.env.OPENROUTER_API_KEY;
  const model = process.env.CLEAN_LLM_MODEL || process.env.OPENROUTER_MODEL;
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: 'You screen passages from private equity books. Answer JSON {"junk": boolean, "reason": string}. junk=true ONLY if the passage is front matter, table of contents, index, bibliography/references, footnotes/endnotes, author bio, copyright page, or an unreadable fragment. Real explanatory content is junk=false.' },
        { role: "user", content: chunk.text.slice(0, 1800) },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}`);
  const j = JSON.parse((await r.json()).choices[0].message.content.replace(/^```json|```$/g, ""));
  return j.junk === true ? `LLM: ${String(j.reason || "junk").slice(0, 60)}` : null;
}

async function main() {
  const data = JSON.parse(readFileSync(SRC, "utf8"));
  const kept = [];
  const dropped = [];
  const pending = [];
  const trimmedIds = [];
  for (const orig of data.chunks) {
    const { text, trimmed } = trimNotesTail(orig.text);
    const c = trimmed ? { ...orig, text } : orig;
    const reason = classify(c.text);
    if (reason) dropped.push({ c: orig, reason });
    else {
      if (trimmed) trimmedIds.push(orig.chunk_id);
      if (USE_LLM && borderline(c.text)) pending.push(c);
      else kept.push(c);
    }
  }
  if (USE_LLM) {
    if (!process.env.OPENROUTER_API_KEY) throw new Error("--llm needs OPENROUTER_API_KEY (node --env-file=.env.local)");
    console.log(`LLM pass on ${pending.length} borderline chunks...`);
    for (let i = 0; i < pending.length; i += 8) {
      await Promise.all(pending.slice(i, i + 8).map(async (c) => {
        let reason = null;
        try { reason = await llmJunk(c); } catch (e) { console.warn(`LLM check failed for ${c.chunk_id}: ${e.message}`); }
        if (reason) dropped.push({ c, reason }); else kept.push(c);
      }));
    }
    const order = new Map(data.chunks.map((c, i) => [c.chunk_id, i]));
    kept.sort((a, b) => order.get(a.chunk_id) - order.get(b.chunk_id));
  }

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ ...data, chunks: kept }));

  const perBook = {};
  for (const c of data.chunks) (perBook[c.source_title] ||= { total: 0, dropped: 0 }).total++;
  const byReason = {};
  for (const { c, reason } of dropped) {
    perBook[c.source_title].dropped++;
    byReason[reason] = (byReason[reason] || 0) + 1;
  }
  const lines = [
    `# Operating library cleaning report`, ``,
    `Source: \`${SRC}\`  `, `Output: \`${OUT}\`  `, `LLM pass: ${USE_LLM ? "yes" : "no"}`, ``,
    `Kept ${kept.length} of ${data.chunks.length}; dropped ${dropped.length}; ${trimmedIds.length} kept chunks had a trailing notes/references block trimmed (embeddings unchanged).`, ``,
    `## Per book`, ``, `| Book | Total | Dropped |`, `|---|---|---|`,
    ...Object.entries(perBook).map(([b, v]) => `| ${b} | ${v.total} | ${v.dropped} |`), ``,
    `## By reason`, ``, ...Object.entries(byReason).sort((a, b) => b[1] - a[1]).map(([r, n]) => `- ${r}: ${n}`), ``,
    `## Trimmed (tail removed, rest kept)`, ``, ...trimmedIds.map((i) => `- \`${i.slice(-40)}\``), ``,
    `## Dropped chunks`, ``,
    ...dropped.map(({ c, reason }) => `- \`${c.chunk_id.slice(-40)}\` [${reason}] ${c.text.replace(/\s+/g, " ").slice(0, 140)}`),
  ];
  writeFileSync(REPORT, lines.join("\n") + "\n");
  console.log(`kept ${kept.length}/${data.chunks.length}, dropped ${dropped.length}`);
  for (const [b, v] of Object.entries(perBook)) console.log(`  ${v.dropped}/${v.total}  ${b.slice(0, 60)}`);
  console.log(`wrote ${OUT} and ${REPORT}`);
}

import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
