// Pure helpers for scripts/eval-live.mjs (stream parsing, metrics, judge aggregation).

export const PROGRESS_PREFIX = "§§P";
export const SOURCES_PREFIX = "§§S";

/** Read an exported string array (e.g. MARKET_REQUIRED_SECTIONS) out of prompts.ts source. */
export function extractSectionList(source, name) {
  const m = source.match(new RegExp(`export const ${name}\\s*(?::[^=]+)?=\\s*\\[([\\s\\S]*?)\\]`));
  if (!m) throw new Error(`Could not find ${name}`);
  return [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\"/g, '"'));
}

/**
 * Incremental parser for the report stream. Feed decoded text chunks; it splits lines,
 * routes §§P / §§S lines, and accumulates memo text. `now` is injectable for tests.
 */
export function createStreamParser(now = () => Date.now()) {
  const state = {
    progress: [],
    sources: [],
    sourcesParsed: false,
    memoLines: [],
    firstProgressAt: null,
    firstMemoAt: null,
    errors: [],
  };
  let buf = "";

  function handleLine(line, atEnd) {
    if (line.startsWith(PROGRESS_PREFIX)) {
      if (state.firstProgressAt === null) state.firstProgressAt = now();
      try {
        state.progress.push(JSON.parse(line.slice(PROGRESS_PREFIX.length)));
      } catch {
        state.progress.push({ raw: line.slice(PROGRESS_PREFIX.length) });
      }
      return;
    }
    if (line.startsWith(SOURCES_PREFIX)) {
      try {
        const arr = JSON.parse(line.slice(SOURCES_PREFIX.length));
        if (Array.isArray(arr)) {
          state.sources = arr;
          state.sourcesParsed = true;
        }
      } catch {
        state.errors.push("unparseable sources line");
      }
      return;
    }
    if (state.firstMemoAt === null && line.trim() !== "") state.firstMemoAt = now();
    state.memoLines.push(line);
  }

  return {
    feed(chunk) {
      buf += chunk;
      let i;
      while ((i = buf.indexOf("\n")) !== -1) {
        handleLine(buf.slice(0, i).replace(/\r$/, ""), false);
        buf = buf.slice(i + 1);
      }
      // A partial line that is already memo text counts as first text.
      if (buf && state.firstMemoAt === null && !buf.startsWith("§") && buf.trim() !== "" && !"§§P".startsWith(buf) && !"§§S".startsWith(buf)) {
        state.firstMemoAt = now();
      }
    },
    end() {
      if (buf) handleLine(buf.replace(/\r$/, ""), true);
      buf = "";
      return { ...state, memo: state.memoLines.join("\n") };
    },
  };
}

/** Convenience: parse a whole stream string. */
export function parseStream(text, now) {
  const p = createStreamParser(now);
  p.feed(text);
  return p.end();
}

export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

const NUM_RE = /(?:[$€£]\s?)?\d[\d,]*(?:\.\d+)?\s?(?:%|x\b|bps\b|[kKmMbB]n?\b|million\b|billion\b|thousand\b)?/g;

/** Split into sentences without breaking on decimals ("2.5x") or citation markers. */
export function splitSentences(text) {
  return text
    .split(/\n+/)
    .flatMap((para) => para.split(/(?<=[.!?])(?:\s*\[\d+\])*\s+(?=[A-Z$(\[|*_"'])/))
    .map((s) => s.trim())
    .filter(Boolean);
}

export function countSourcedNumbers(memo) {
  let total = 0;
  for (const s of splitSentences(memo)) {
    if (!/\[\d+\]/.test(s)) continue;
    const stripped = s.replace(/\[\d+(?:\s*,\s*\d+)*\]/g, " ").replace(/https?:\/\/\S+/g, " ");
    const nums = stripped.match(NUM_RE) || [];
    total += nums.filter((n) => /\d/.test(n)).length;
  }
  return total;
}

export function citationNumbers(memo) {
  const out = [];
  for (const m of memo.matchAll(/\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g)) {
    for (const part of m[1].split(",")) {
      const range = part.trim().match(/^(\d+)\s*[–-]\s*(\d+)$/);
      if (range && Number(range[2]) - Number(range[1]) < 50) {
        for (let n = Number(range[1]); n <= Number(range[2]); n++) out.push(n);
      } else if (/^\d+$/.test(part.trim())) out.push(Number(part.trim()));
    }
  }
  return out;
}

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[*_`#]/g, "")
    .replace(/^\s*(?:\d+[.)]|[ivx]+[.)])\s*/, "")
    .replace(/[^a-z0-9/ &]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function sectionCoverage(memo, required) {
  const headings = memo
    .split("\n")
    .filter((l) => /^\s*#{1,6}\s+\S/.test(l) || /^\s*\*\*[^*]+\*\*\s*$/.test(l))
    .map((l) => norm(l.replace(/^\s*#{1,6}\s+/, "")));
  const present = [];
  const missing = [];
  for (const sec of required) {
    const n = norm(sec);
    (headings.some((h) => h === n || h.includes(n)) ? present : missing).push(sec);
  }
  return { present, missing };
}

export function countTables(memo) {
  const lines = memo.split("\n");
  let n = 0;
  for (let i = 1; i < lines.length; i++) {
    if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i]) && lines[i - 1].includes("|")) n++;
  }
  return n;
}

export function countCharts(memo) {
  return (memo.match(/^\s*(?:```|~~~)\s*vega-lite\b/gm) || []).length;
}

export function countWords(memo) {
  const noCode = memo.replace(/```[\s\S]*?```/g, " ");
  return (noCode.match(/\S+/g) || []).length;
}

export function computeMetrics({ parsed, startedAt, endedAt, required, error = null }) {
  const memo = parsed.memo || "";
  const sources = parsed.sources || [];
  const cites = citationNumbers(memo);
  const distinct = new Set(cites.filter((n) => n >= 1 && n <= sources.length));
  const invalid = cites.filter((n) => n < 1 || n > sources.length).length;
  const domains = new Set(sources.map((s) => domainOf(s.url)).filter(Boolean));
  const citedDomains = new Set([...distinct].map((n) => domainOf(sources[n - 1]?.url)).filter(Boolean));
  const { present, missing } = sectionCoverage(memo, required);
  const errors = [...(parsed.errors || [])];
  if (error) errors.push(error);
  if (/Research pipeline error/i.test(memo)) errors.push("Research pipeline error");
  const ms = (t) => (t == null ? null : t - startedAt);
  return {
    totalMs: endedAt - startedAt,
    firstProgressMs: ms(parsed.firstProgressAt),
    firstMemoMs: ms(parsed.firstMemoAt),
    sourceCount: sources.length,
    distinctCited: distinct.size,
    invalidCitations: invalid,
    citedShare: sources.length ? distinct.size / sources.length : 0,
    distinctDomains: domains.size,
    citedDomains: citedDomains.size,
    sectionsPresent: present.length,
    sectionsMissing: missing,
    sectionsRequired: required.length,
    words: countWords(memo),
    tables: countTables(memo),
    charts: countCharts(memo),
    sourcedNumbers: countSourcedNumbers(memo),
    errors,
  };
}

/** Combine two judge orderings. Each: "cur" | "base" | "tie" (already mapped from A/B). */
export function combineVerdicts(v1, v2) {
  if (v1 === v2) return v1 === "cur" ? "win" : v1 === "base" ? "loss" : "tie";
  if ((v1 === "cur" && v2 === "tie") || (v1 === "tie" && v2 === "cur")) return "win";
  if ((v1 === "base" && v2 === "tie") || (v1 === "tie" && v2 === "base")) return "loss";
  return "tie"; // contradictory => position bias, call it a tie
}

export function mapWinner(winner, curIsA) {
  const w = String(winner || "").trim().toUpperCase();
  if (w === "A") return curIsA ? "cur" : "base";
  if (w === "B") return curIsA ? "base" : "cur";
  return "tie";
}

export function parseJudgeJson(text) {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}
