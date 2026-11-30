#!/usr/bin/env node
/**
 * Live eval: runs real report-mode requests against a running server, computes
 * structural metrics, and (optionally) judges pairwise against a baseline run.
 *
 * node --env-file=.env.local scripts/eval-live.mjs [--tag x] [--baseline path.json]
 *   [--cases market|company|all] [--limit n] [--from earlier-run.json]
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractSectionList, createStreamParser, computeMetrics,
  combineVerdicts, mapWinner, parseJudgeJson,
} from "./eval-live-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL = (process.env.EVAL_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const CONCURRENCY = 2;
const CASE_TIMEOUT_MS = Number(process.env.EVAL_CASE_TIMEOUT_MS) || 600_000; // durable runs have no 300s cap; GLM judgment runs ~4-6 min

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const TAG = arg("tag", "run").replace(/[^a-zA-Z0-9_-]/g, "-");
const BASELINE = arg("baseline");
// --from <run.json>: judge an earlier run against --baseline without re-running reports.
const FROM = arg("from");
const WHICH = arg("cases", "all");
const LIMIT = Number(arg("limit", "0")) || 0;

const CASES = [
  { id: "m-pest", mode: "market", query: "commercial pest control" },
  { id: "m-fire", mode: "market", query: "fire & life safety inspection services" },
  { id: "m-specpharm", mode: "market", query: "specialty pharmacy" },
  { id: "m-vet", mode: "market", query: "veterinary clinics" },
  { id: "m-mro", mode: "market", query: "industrial MRO distribution" },
  { id: "c-anticimex", mode: "company", query: "Anticimex" },
  { id: "c-pyebarker", mode: "company", query: "Pye-Barker Fire & Safety" },
  { id: "c-thrive", mode: "company", query: "Thrive Pet Healthcare" },
  { id: "c-mro", mode: "company", query: "Brammer Buckley" },
  { id: "c-pharmerica", mode: "company", query: "Pharmerica" },
];

function selectCases() {
  let list = CASES.filter((c) => WHICH === "all" || c.mode === WHICH);
  if (LIMIT > 0) {
    // Interleave modes so --limit with "all" covers both.
    const m = list.filter((c) => c.mode === "market");
    const c = list.filter((c) => c.mode === "company");
    const mixed = [];
    for (let i = 0; i < Math.max(m.length, c.length); i++) {
      if (m[i]) mixed.push(m[i]);
      if (c[i]) mixed.push(c[i]);
    }
    list = mixed.slice(0, LIMIT);
  }
  return list;
}

const promptsSrc = readFileSync(resolve(ROOT, "lib/atlas/prompts.ts"), "utf8");
const REQUIRED = {
  market: extractSectionList(promptsSrc, "MARKET_REQUIRED_SECTIONS"),
  company: extractSectionList(promptsSrc, "COMPANY_REQUIRED_SECTIONS"),
};

async function runCase(c) {
  const startedAt = Date.now();
  const parser = createStreamParser();
  let error = null;
  try {
    const res = await fetch(`${BASE_URL}/api/atlas/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: `[mode:${c.mode}] ${c.query}` }], mode: c.mode }),
      signal: AbortSignal.timeout(CASE_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const dec = new TextDecoder();
    for await (const chunk of res.body) parser.feed(dec.decode(chunk, { stream: true }));
    parser.feed(dec.decode());
  } catch (e) {
    error = `request failed: ${e?.message || e}`;
  }
  const parsed = parser.end();
  const endedAt = Date.now();
  return {
    ...c,
    metrics: computeMetrics({ parsed, startedAt, endedAt, required: REQUIRED[c.mode], error }),
    sources: parsed.sources,
    memo: parsed.memo,
  };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
        const m = out[i].metrics;
        console.log(`[${i + 1}/${items.length}] ${items[i].id} ${(m.totalMs / 1000).toFixed(0)}s src=${m.sourceCount} words=${m.words} errors=${m.errors.length}`);
      }
    })
  );
  return out;
}

// ── Judge ────────────────────────────────────────────────────────────────────
const JUDGE_MODEL = process.env.EVAL_JUDGE_MODEL || process.env.OPENROUTER_JUDGMENT_MODEL;
const MAX_MEMO_CHARS = 30_000;

const RUBRIC = `You are a senior private equity associate comparing two research memos (A and B) on the same topic. Judge on:
1. Evidence depth: breadth and quality of sourced facts.
2. Specificity of numbers: concrete, sourced figures vs vague claims.
3. PE insight: sponsor-relevant thesis, buy-and-build, valuation, risks, diligence angles.
4. Structure and scannability: sections, tables, clear takeaways.
5. Citation discipline: [n] citations support claims; no invalid or decorative citations.
Ignore length for its own sake. Respond with ONLY JSON: {"winner":"A"|"B"|"tie","reasons":"2-3 sentences"}`;

async function judgeOnce(query, memoA, memoB) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: JUDGE_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: RUBRIC },
        { role: "user", content: `Topic: ${query}\n\n=== MEMO A ===\n${memoA.slice(0, MAX_MEMO_CHARS)}\n\n=== MEMO B ===\n${memoB.slice(0, MAX_MEMO_CHARS)}` },
      ],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`judge HTTP ${res.status}`);
  const json = await res.json();
  const parsed = parseJudgeJson(json?.choices?.[0]?.message?.content);
  if (!parsed) throw new Error("judge returned unparseable output");
  return parsed;
}

async function judgeCase(cur, base) {
  if (!cur.memo?.trim() || !base.memo?.trim()) return { verdict: "n/a", reasons: "missing memo" };
  try {
    const [r1, r2] = await Promise.all([
      judgeOnce(cur.query, cur.memo, base.memo),
      judgeOnce(cur.query, base.memo, cur.memo),
    ]);
    const v1 = mapWinner(r1.winner, true);
    const v2 = mapWinner(r2.winner, false);
    return { verdict: combineVerdicts(v1, v2), orderings: [v1, v2], reasons: [r1.reasons, r2.reasons] };
  } catch (e) {
    return { verdict: "n/a", reasons: `judge error: ${e?.message || e}` };
  }
}

// ── Report ───────────────────────────────────────────────────────────────────
const fmtS = (ms) => (ms == null ? "-" : `${(ms / 1000).toFixed(1)}s`);

function renderMd(run) {
  const L = [];
  L.push(`# Eval live: ${run.tag}`, "", `- Time: ${run.timestamp}`, `- Server: ${run.baseUrl}`, `- Baseline: ${run.baseline || "none"}`);
  if (run.judgeModel) L.push(`- Judge: ${run.judgeModel}`);
  if (run.judgeTally) L.push(`- Judge tally vs baseline: ${run.judgeTally.win}W / ${run.judgeTally.tie}T / ${run.judgeTally.loss}L (${run.judgeTally.na} n/a)`);
  L.push("", "## Summary", "",
    "| Case | Total | 1st prog | 1st text | Src | Cited | Share | Invalid | Domains | Sections | Words | Tables | Charts | Sourced # | Errors | Judge |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of run.results) {
    const m = r.metrics;
    L.push(`| ${r.id} | ${fmtS(m.totalMs)} | ${fmtS(m.firstProgressMs)} | ${fmtS(m.firstMemoMs)} | ${m.sourceCount} | ${m.distinctCited} | ${(m.citedShare * 100).toFixed(0)}% | ${m.invalidCitations} | ${m.distinctDomains} | ${m.sectionsPresent}/${m.sectionsRequired} | ${m.words} | ${m.tables} | ${m.charts} | ${m.sourcedNumbers} | ${m.errors.length} | ${r.judge?.verdict ?? "-"} |`);
  }
  L.push("", "## Details", "");
  for (const r of run.results) {
    const m = r.metrics;
    L.push(`### ${r.id} (${r.mode}): ${r.query}`, "");
    L.push(`- Missing sections: ${m.sectionsMissing.length ? m.sectionsMissing.join("; ") : "none"}`);
    L.push(`- Cited domains: ${m.citedDomains}; errors: ${m.errors.length ? m.errors.join("; ") : "none"}`);
    if (r.baselineMetrics) {
      const b = r.baselineMetrics;
      L.push(`- vs baseline: words ${b.words} -> ${m.words}, sourced numbers ${b.sourcedNumbers} -> ${m.sourcedNumbers}, distinct cited ${b.distinctCited} -> ${m.distinctCited}, total ${fmtS(b.totalMs)} -> ${fmtS(m.totalMs)}`);
    }
    if (r.judge) {
      L.push(`- Judge: ${r.judge.verdict}${r.judge.orderings ? ` (orderings: ${r.judge.orderings.join(", ")})` : ""}`);
      for (const reason of [].concat(r.judge.reasons || [])) L.push(`  - ${String(reason).replace(/\n/g, " ")}`);
    }
    L.push("");
  }
  return L.join("\n");
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const cases = FROM ? [] : selectCases();
  if (!FROM && !cases.length) throw new Error("No cases selected");
  if (!FROM) console.log(`Running ${cases.length} case(s) against ${BASE_URL} (concurrency ${CONCURRENCY})`);

  let baseline = null;
  if (BASELINE) baseline = JSON.parse(readFileSync(resolve(process.cwd(), BASELINE), "utf8"));

  const results = FROM
    ? JSON.parse(readFileSync(resolve(process.cwd(), FROM), "utf8")).results
    : await pool(cases, CONCURRENCY, runCase);

  let judgeTally = null;
  if (baseline) {
    const canJudge = JUDGE_MODEL && process.env.OPENROUTER_API_KEY;
    if (!canJudge) console.warn("Judge skipped: set EVAL_JUDGE_MODEL or OPENROUTER_JUDGMENT_MODEL and OPENROUTER_API_KEY.");
    const baseById = new Map((baseline.results || []).map((b) => [b.id, b]));
    judgeTally = { win: 0, tie: 0, loss: 0, na: 0 };
    await pool(results, CONCURRENCY, async (r) => {
      const b = baseById.get(r.id);
      if (b) r.baselineMetrics = b.metrics;
      if (b && canJudge) {
        r.judge = await judgeCase(r, b);
      } else {
        r.judge = { verdict: "n/a", reasons: b ? "judge not configured" : "no baseline case" };
      }
      const k = r.judge.verdict;
      judgeTally[k in judgeTally ? k : "na"]++;
      return r;
    }).catch(() => {});
    // pool() logs metrics lines; harmless.
  }

  const run = {
    tag: TAG,
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    baseline: BASELINE || null,
    judgeModel: baseline && JUDGE_MODEL ? JUDGE_MODEL : null,
    judgeTally,
    results,
  };
  const outDir = resolve(ROOT, "output");
  mkdirSync(outDir, { recursive: true });
  const base = resolve(outDir, `eval-live-${TAG}-${Date.now()}`);
  writeFileSync(`${base}.json`, JSON.stringify(run, null, 2));
  writeFileSync(`${base}.md`, renderMd(run));
  console.log(`Wrote ${base}.md and ${base}.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
