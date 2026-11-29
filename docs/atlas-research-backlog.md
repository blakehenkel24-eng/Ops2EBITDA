# Atlas IQ Research Backlog

Goal: strong research, clean structured bespoke output, book-rooted operator voice.
Approved 2026-11-28. Numbers in () map to the original upgrade list.

## Needs you
- [ ] **Restore Supabase project "AtlasIQ"** (paused). Book retrieval, deals, and document studio all silently return nothing until it is back.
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

## Wave 1 (in progress, parallel)
- [ ] (1) Live eval harness: real pipeline, 10 topics, source/citation metrics, pairwise judge vs baseline
- [ ] (3)(4)(13) Fact ledger with verbatim-quote check, one gap-fill search round, body sections written in parallel
- [ ] (8)(9) SEC XBRL financials + Census CBP fragmentation modules
- [ ] (14) Mistral OCR for uploaded PDFs, unpdf fallback
- [ ] Library: corpus cleanup, retrieval eval, section-aware retrieval

## Wave 2 (after wave 1 lands)
- [ ] (15) Durable runs on Vercel Workflows + progress experience: visible stage timeline, leave and come back, report keeps running and reloads where it is
- [ ] (11) Typed report blocks (verdict, KPI strip, tables, chart, risk grid, bull/bear) → same render for screen, PDF, Word
- [ ] (12) Data charts from real data: CBP size-band bars, comps scatter, market size series
- [ ] Wire SEC/Census facts into the ledger and memo
- [ ] (6) A/B Tavily vs Exa with the live eval; pick default

## Book library track (product moat)
Finding 2026-11-28: 1,126 chunks from 4 books (Howson CDD 432, Operating Partner 309, PE 4.0 294, PE Playbook 91), 1536-dim text-embedding-3-small.
Offline retrieval test: relevant hits for operating/value-creation queries; weak for specific ones (customer concentration → fund-structure text; QoE → footnotes). Bios, footnotes, front matter pollute results.
- [ ] Restore + health signal (an outage shows as "No matches found" today; make it visible in logs/progress)
- [ ] Clean corpus (drop bios, footnotes, references, front matter), re-seed
- [ ] Retrieval eval set (15+ PE questions) + with/without-library memo A/B to prove the lift
- [ ] Section-aware retrieval using existing chunk tags (value creation → Value Creation Levers, CDD → Market sections) + rerank
- [ ] Add own content (KPI articles, playbooks) to the library so the moat is proprietary, not only third-party books
- [ ] Licensing review: book PDFs came from libgen/z-library; using them in a commercial product is a legal risk. Long-term, distill into Ops2EBITDA-authored frameworks.
