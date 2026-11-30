/**
 * Offline retrieval eval for the operating library.
 *
 * Usage:
 *   node --env-file=.env.local scripts/eval-library.mjs <index.json> [--tag original] [--k 5]
 *
 * Embeds 20 analyst queries (OpenRouter, openai/text-embedding-3-small), runs local cosine top-k
 * against the index, has an LLM judge score each hit 0-2 (EVAL_JUDGE_MODEL || OPENROUTER_MODEL),
 * and reports precision@k (score>=1), strong@k (score==2) and nDCG@k per query and overall.
 * Embeddings and judgments are cached in output/.eval-library-cache.json so reruns on a cleaned
 * index only pay for new (query, chunk) pairs. Writes output/eval-library-<tag>-<ts>.md.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const INDEX = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!INDEX) { console.error("usage: eval-library.mjs <index.json> [--tag t] [--k 5]"); process.exit(1); }
const TAG = opt("--tag", "run");
const K = Number(opt("--k", 5));
const KEY = process.env.OPENROUTER_API_KEY;
const JUDGE = process.env.EVAL_JUDGE_MODEL || process.env.OPENROUTER_MODEL;
if (!KEY || !JUDGE) { console.error("Need OPENROUTER_API_KEY and OPENROUTER_MODEL/EVAL_JUDGE_MODEL (use --env-file=.env.local)"); process.exit(1); }

const frame = (s) => `${s} operating improvements and value creation for a private equity owner`;
export const QUERIES = [
  frame("Pest control"), frame("HVAC services"), frame("Commercial landscaping"), frame("Dental service organizations"),
  frame("Veterinary clinics"), frame("Specialty distribution"), frame("Healthcare staffing"), frame("Vertical market software"),
  frame("Industrial testing and inspection"), frame("Third-party logistics"),
  "How do PE firms think about customer concentration risk in diligence?",
  "What is a quality of earnings report and what adjustments matter?",
  "How should an operating partner build a 100-day plan after closing?",
  "What drives successful buy-and-build add-on integration?",
  "How do sponsors approach pricing power and price increases at portfolio companies?",
  "What KPIs should a board track monthly at a PE-backed company?",
  "How do you assess a management team during due diligence?",
  "What makes a business exit-ready for a sponsor sale?",
  "How do PE owners improve working capital and procurement savings?",
  "How is customer retention and churn analysed in commercial due diligence?",
];

const CACHE_PATH = "output/.eval-library-cache.json";
mkdirSync("output", { recursive: true });
const cache = existsSync(CACHE_PATH) ? JSON.parse(readFileSync(CACHE_PATH, "utf8")) : { emb: {}, judge: {} };
const save = () => writeFileSync(CACHE_PATH, JSON.stringify(cache));

async function embed(q) {
  if (cache.emb[q]) return cache.emb[q];
  const r = await fetch("https://openrouter.ai/api/v1/embeddings", {
    method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "openai/text-embedding-3-small", input: q }), signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`embedding ${r.status}`);
  return (cache.emb[q] = (await r.json()).data[0].embedding);
}

function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na * nb) || 1);
}

async function judge(query, hits) {
  const need = hits.filter((h) => cache.judge[`${JUDGE}|${query}|${h.chunk_id}`] === undefined);
  if (need.length) {
    const prompt = need.map((h, i) => `[${i}] ${h.text.replace(/\s+/g, " ").slice(0, 900)}`).join("\n\n");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(90_000),
          body: JSON.stringify({
            model: JUDGE, temperature: 0, response_format: { type: "json_object" },
            messages: [
              { role: "system", content: 'You grade retrieved passages from private equity books for a PE analyst. For each passage give a relevance score for the query: 2 = directly useful, specific content that answers it or gives concrete operating/diligence guidance on it; 1 = partially relevant or generic but on-topic; 0 = irrelevant, or junk (footnotes, references, author bios, front matter, table of contents). Reply JSON only: {"scores":[n,...]} with one integer per passage, in order.' },
              { role: "user", content: `Query: ${query}\n\nPassages:\n${prompt}` },
            ],
          }),
        });
        if (!r.ok) throw new Error(`judge ${r.status}`);
        const txt = (await r.json()).choices[0].message.content.replace(/^```(?:json)?|```$/g, "").trim();
        const scores = JSON.parse(txt).scores;
        if (!Array.isArray(scores) || scores.length !== need.length) throw new Error("bad judge output");
        need.forEach((h, i) => (cache.judge[`${JUDGE}|${query}|${h.chunk_id}`] = Math.max(0, Math.min(2, Math.round(Number(scores[i]) || 0)))));
        break;
      } catch (e) { if (attempt === 2) throw e; }
    }
  }
  return hits.map((h) => cache.judge[`${JUDGE}|${query}|${h.chunk_id}`]);
}

const dcg = (s) => s.reduce((a, g, i) => a + (2 ** g - 1) / Math.log2(i + 2), 0);
const ndcg = (s) => { const ideal = dcg([...s].sort((a, b) => b - a)); return ideal === 0 ? 0 : dcg(s) / ideal; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

const index = JSON.parse(readFileSync(INDEX, "utf8"));
const chunks = index.chunks;
console.log(`index ${INDEX}: ${chunks.length} chunks; judge ${JUDGE}`);

const results = [];
for (let i = 0; i < QUERIES.length; i += 4) {
  await Promise.all(QUERIES.slice(i, i + 4).map(async (q, j) => {
    const qe = await embed(q);
    const hits = chunks.map((c) => ({ c, s: cosine(qe, c.embedding) })).sort((a, b) => b.s - a.s).slice(0, K)
      .map((x) => ({ chunk_id: x.c.chunk_id, text: x.c.text, sim: x.s, tags: x.c.primary_tags, book: x.c.source_title }));
    const scores = await judge(q, hits);
    results[i + j] = {
      q, hits, scores,
      p: scores.filter((s) => s >= 1).length / K,
      strong: scores.filter((s) => s === 2).length / K,
      ndcg: ndcg(scores),
      avg: mean(scores),
    };
  }));
  save();
}
save();

const overall = { p: mean(results.map((r) => r.p)), strong: mean(results.map((r) => r.strong)), ndcg: mean(results.map((r) => r.ndcg)), avg: mean(results.map((r) => r.avg)) };
const worst = [...results].sort((a, b) => a.avg - b.avg || a.p - b.p).slice(0, 5);
const f = (x) => x.toFixed(2);

const md = [
  `# Operating library eval: ${TAG}`, ``,
  `Index: \`${INDEX}\` (${chunks.length} chunks)  `, `Judge: \`${JUDGE}\`  `, `Date: ${new Date().toISOString()}`, ``,
  `## Overall (k=${K})`, ``,
  `- precision@${K} (score>=1): **${f(overall.p)}**`, `- strong@${K} (score=2): **${f(overall.strong)}**`,
  `- nDCG@${K}: **${f(overall.ndcg)}**`, `- mean relevance (0-2): **${f(overall.avg)}**`, ``,
  `## Per query`, ``, `| Query | P@${K} | Strong@${K} | nDCG | Scores |`, `|---|---|---|---|---|`,
  ...results.map((r) => `| ${r.q} | ${f(r.p)} | ${f(r.strong)} | ${f(r.ndcg)} | ${r.scores.join(" ")} |`), ``,
  `## Worst queries`, ``,
  ...worst.flatMap((r) => [`### ${r.q} (mean ${f(r.avg)})`, ``, ...r.hits.map((h, i) => `- [${r.scores[i]}] sim ${f(h.sim)} ${h.chunk_id.slice(-34)}: ${h.text.replace(/\s+/g, " ").slice(0, 160)}`), ``]),
].join("\n");
const out = `output/eval-library-${TAG}-${Date.now()}.md`;
writeFileSync(out, md + "\n");

console.log(`P@${K} ${f(overall.p)}  strong@${K} ${f(overall.strong)}  nDCG ${f(overall.ndcg)}  mean ${f(overall.avg)}`);
console.log("worst:"); worst.forEach((r) => console.log(`  ${f(r.avg)} ${r.q}`));
console.log(`wrote ${out}`);
