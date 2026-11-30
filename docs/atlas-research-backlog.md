# Atlas IQ Research Backlog

Goal: strong research, clean structured bespoke output, book-rooted operator voice.
Approved 2026-11-28. Numbers in () map to the original upgrade list.

## Needs you
- [ ] **Exa key**: add `EXA_API_KEY=...` to `.env.local` (and Vercel → Project → Settings → Environment Variables for prod). Optional: `ATLAS_SEARCH_PROVIDER=exa` to force Exa; `ATLAS_EXA_SEARCH_TYPE=auto|fast|deep`.
- [ ] **SEC contact**: add `SEC_USER_AGENT="Ops2EBITDA you@yourdomain.com"` to `.env.local` (SEC requires a contact; the hardcoded email was removed from code).
- [ ] **Census key** (free, instant): sign up at https://api.census.gov/data/key_signup.html → `CENSUS_API_KEY=...`. Census now rejects keyless data queries.
- [ ] **Mistral key** (for CIM table reading): `MISTRAL_API_KEY=...`.
- [ ] Decide: (16) re-test newer models, (17) delete unused `/api/atlas/research` route.

## Done
- [x] Bull vs Bear section, both reports, written by the judgment model (prompts.ts)
- [x] (2) Wider evidence: digest 24 → 40 sources, 850 → 2,500 chars each (env still overrides)
- [x] (6) Exa search adapter + provider switch (research.ts `searchExa`, `searchWeb`)
- [x] SEC User-Agent moved to `SEC_USER_AGENT` env

- [x] Supabase "AtlasIQ" restored 2026-11-28; library live (1,126 chunks, RPC returns tags)
- [x] (1) Live eval harness: `node --env-file=.env.local scripts/eval-live.mjs --tag x [--baseline out.json] [--limit n]`
- [x] (3)(4)(13) Fact ledger (verbatim-quote check), one gap-fill round, body sections in parallel (lib/atlas/evidence.ts)
- [x] (8)(9) SEC XBRL + Census CBP modules (lib/atlas/data/*), not yet wired in; live calls need SEC_USER_AGENT + CENSUS_API_KEY
- [x] (14) Mistral OCR for uploaded PDFs with unpdf fallback (lib/atlas/pdf-ocr.ts)
- [x] Library: cleanup script + retrieval eval (P@5 0.67 → 0.69), tag boosting, outage warnings
- [x] Live eval baseline (acdd86c) vs wave 1, 4 cases: **4W/0T/0L** both judge orderings. Distinct cited sources 23-24 → 33-43, sourced numbers +10-35%, 0 invalid citations. Cost: total time 95-164s → 153-214s, and no memo text until the end (fixed by wave 2 #15). Reports: output/eval-live-wave1-*.md

## Wave 2 (in progress, parallel)
- [ ] (15) Durable runs on Vercel Workflows + progress experience: visible stage timeline, leave and come back, report keeps running and reloads where it is
- [ ] (11) Typed report blocks (verdict, KPI strip, tables, chart, risk grid, bull/bear) → same render for screen, PDF, Word
- [ ] (12) Data charts from real data: CBP size-band bars, comps scatter, market size series
- [ ] Wire SEC/Census facts into the ledger and memo
- [ ] (6) A/B Tavily vs Exa with the live eval; pick default

## Book library track (product moat)
Finding 2026-11-28: 1,126 chunks from 4 books (Howson CDD 432, Operating Partner 309, PE 4.0 294, PE Playbook 91), 1536-dim text-embedding-3-small.
Offline retrieval test: relevant hits for operating/value-creation queries; weak for specific ones (customer concentration → fund-structure text; QoE → footnotes). Bios, footnotes, front matter pollute results.
- [ ] Restore + health signal (an outage shows as "No matches found" today; make it visible in logs/progress)
- [ ] Re-seed cleaned corpus (output/operating-library-clean.json, 24 chunks dropped; small gain)
- [ ] Retrieval eval set (15+ PE questions) + with/without-library memo A/B to prove the lift
- [ ] Section-aware retrieval using existing chunk tags (value creation → Value Creation Levers, CDD → Market sections) + rerank
- [ ] **Priority:** add own content (KPI articles, playbooks) to the library. Weakest retrieval topics (customer concentration 0.20, pricing power, retention/churn, board KPIs) are gaps the books don't cover and the KPI articles do
- [ ] Licensing review: book PDFs came from libgen/z-library; using them in a commercial product is a legal risk. Long-term, distill into Ops2EBITDA-authored frameworks.
