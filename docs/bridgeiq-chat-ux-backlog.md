# BridgeIQ Chat UX Backlog

Goal: BridgeIQ should feel like a trusted analyst desk: fast to start, visibly working, every number one click from its source, and the output ready to use.
Written 2026-11-28. Effort: S (< half day), M (1-2 days), L (3+ days).

## Status (2026-11-29)
Sprints 1-4 built and checked in the browser (desktop + 375px): J4/M1/M2 (first text 1-2s, was 5.5-15s), V1, V2, V3, V4, V5, V6, V7, M3, M4, J1, J2, J5, J6, J7, J8, P0 #1-#8, P1 #13, #15, #16 (light).
QA fixes: duplicate report rows collapsed to latest run per subject; thread titles no longer copy the prompt example; finished reports open at the cover and streaming only follows when you are at the bottom; starting a report from the composer no longer drops the run link.
Open decision: V1 (site header hidden in chat), V5 (cobalt focus ring) and V6 (light drawer) contradict DESIGN.md ("shared site header stays visible in chat", navy sidebar, ink focus border). Built as approved in this backlog; DESIGN.md not changed. Pick one and update the other.
Not done: rename/pin/delete of report runs is browser-only (no server sync); P1 #9-12, #14; P2.

## What exists today (audit)
- Empty state: headline, one composer, 3 generic chat starters. Reports start only from sidebar links or hidden slash commands (`/market`, `/company`).
- Composer: send only. No mode switch, no stop button, no attach, no deal-context indicator.
- Answers: markdown, superscript [n] links (open URL directly, no preview), copy, PDF/Word export. 12 power commands (`/challenge`, `/comps`, `/diligence`, ...) exist but nothing in the UI shows them.
- Reports: durable runs with a stage timeline, leave-and-return, KPI strip, Bull vs Bear, risk grid, charts. 18-section memos have no outline or section navigation.
- Sidebar: dark drawer; "Reports" list shows repeats of the same subject with no date, no search, no rename/delete; recent chats are not visible in the same place.

## Patterns from leading products
- **Perplexity**: citation-first (inline source pills, click-through verification), 2-4 follow-up suggestions after every answer, Deep Research asks clarifying questions and accepts follow-ups mid-run.
- **ChatGPT deep research**: proposes an editable research plan before running, shows progress, lets the user interrupt to steer or add sources, has a dedicated report view.
- **Claude / v0 / Notion AI**: long outputs live in a document canvas beside the chat; inline actions on a selection ("ask about this", "rewrite").
- **Hebbia Matrix**: grid of questions × companies/documents, each cell cited; PE and credit teams' default diligence surface.
- **AlphaSense / Rogo**: snippet-level citations, outputs shaped as finance deliverables, workflow templates.
- **Shape of AI pattern library**: wayfinders (templates, suggestion chips), governors (stream of thought, stop, regenerate), trust builders (citations, confidence, AI labelling).
- Common guidance: stop control, visible tool/step status, citation previews with title + publisher + date + excerpt; avoid opaque numeric citations.

## P0: feel and trust (do first)
1. **Mode switch in the composer** (S/M). Segmented control: Ask · Market report · Company report, with an example placeholder per mode. Replaces the hidden `/market` `/company` commands as the main entry. Files: AtlasChat.tsx.
2. **Citation hovercard + sources panel** (M). Hover/tap [n] → card with title, publisher domain, date, source type (Web / SEC / Census / Filing), and the **verbatim quote from the fact ledger** that backs the claim (unique to BridgeIQ: we already store grounded quotes). "Sources" button opens a side panel listing all sources grouped by type, each with the sections that cite it. Files: AtlasChatMessage.tsx, research-run sources payload (add quote/date), new SourcesPanel.
3. **Follow-up chips after every answer and report** (S). 3 PE next steps generated from context and mapped onto the existing hidden commands: "Challenge this thesis", "Build management questions", "Find public comps", "Draft IC email". Makes the 12 commands discoverable without a menu.
4. **Stop, retry, regenerate** (S). Stop button while chat streams (Esc too); Retry on error; Regenerate on the last answer. Cancel already exists for reports.
5. **Report outline and section navigation** (M). Sticky outline for memos: section list with jump links, current-section highlight, reading progress; collapse/expand sections; "Executive Read" pinned on top. Files: AtlasChatMessage.tsx (heading ids), new ReportOutline.
6. **History that scales** (M). One sidebar list for chats and reports, grouped Today / Yesterday / Previous 7 days / Older; timestamp + mode + status on each item; search; rename, delete, pin; running reports show live status. Dedupe repeat subjects visually ("Anticimex · 3 runs").
7. **Empty state that starts work** (S). Replace generic starters with 4-6 PE starters per mode ("Commercial pest control: platform thesis", "Pye-Barker: sponsor fit", "HVAC services: buy-and-build"), plus "Continue" cards for the last 2 reports. Tighter headline copy.
8. **Report done notification** (S). Tab title shows progress (`◔ 3/9 · BridgeIQ`) then `Report ready`; optional browser notification; sidebar badge. Completes the leave-and-come-back promise.

## P1: depth and differentiation
9. **Plan preview before a report** (M). After choosing a report, show the planner's scope in ~5s: sub-segments, geography, focus sections, sample queries; user can edit or "Run as is". Mirrors ChatGPT's editable plan; uses existing planQueries.
10. **Steer while running** (M). "Add a source or note" box on the progress card (URL, competitor name, "focus on commercial accounts"); fed into the gap round.
11. **Document view for reports** (L). Memo opens as a document canvas with chat docked to the side; select text → "Ask about this", "Find more evidence", "Turn into diligence question". Chat answers can be inserted into the memo.
12. **Section actions** (M). Per section: Regenerate, Expand, Tighten, Add evidence (targeted search for that section only). Uses the section architecture already in the writer.
13. **Evidence strength per section** (S/M). Small strong / moderate / thin marker on each section heading from ledger fact counts and source types; tooltip explains why. Turns "Source Notes" into something visible where it matters.
14. **Operator playbook callouts** (M). Visible "Operator lens" callouts in Value Creation and Diligence sections, drawn from the book library (presented as BridgeIQ playbook, never naming books). Makes the moat visible. Pair with adding own KPI content.
15. **Feedback capture** (S). Thumbs + reason chips (wrong number, weak source, too long, missed section); stored per run; flagged runs feed the eval set.
16. **Keyboard and command palette** (S). ⌘K search/new, `/` opens a visible command menu with descriptions, ⌘↵ send, Esc stop, ↑ edit last message.

## P2: workflow power
17. **Compare / matrix view** (L). Same questions across 3-10 companies or markets → grid with cited cells (Hebbia pattern); start from a report's competitor table or comps.
18. **Deal context chip + attach** (M). Composer shows active deal and which documents are in context; drag-drop PDFs/CIMs straight into chat (OCR path exists).
19. **Share and deck export** (M/L). Read-only share link for a report; PowerPoint export of KPI strip, Bull vs Bear, risks and charts.
20. **Fork from a section** (M). Start a new thread seeded with one section and its sources.
21. **Mobile pass** (M). Composer, drawer, report blocks, charts and outline at 375px.
22. **Streaming polish** (S). No layout jumps when blocks/charts resolve; skeletons sized to final block; smooth text reveal; scroll anchoring that does not fight the reader.
23. **Accessibility** (S/M). aria-live for progress stages, focus return after drawer/menus, citation cards keyboard reachable, contrast check on the dark drawer.

## Look, feel and journey

### Experience principles
- **Calm analyst desk, not a chatbot.** Quiet chrome, the work in the centre, no marketing voice once you're inside.
- **Show the work.** Something visibly happens within 1 second of every action, and the user always knows what BridgeIQ is doing and why.
- **Every number has a home.** Figures look like figures (tabular numerals, cobalt), and each one is one hover from its source quote.
- **Deliverable, not a bubble.** A report reads and exports like an IC pre-read; a chat answer reads like a sharp note from a colleague.
- **Always a next step.** Every screen ends with an obvious, useful next move.

### Journey map (what it should feel like at each step)
| Stage | User wants to feel | Today | Change |
|---|---|---|---|
| Arrive | "This is my research desk" | Marketing headline ("Good questions. Better conviction."), generic starters, double header (site nav + chat bar ≈110px) | J1, J2, V1 |
| Frame the ask | "It understands what I'm after" | One blank box; report mode hidden; no scope or deal context visible | P0 #1, P1 #9, J3 |
| Wait (chat) | "It's on it" | 13s+ of three dots with no status before the first word; a stray bullet plus a second typing indicator while streaming | J4, M2 |
| Wait (report) | "It's working hard and I can leave" | Strong stage timeline; 3-5 min now with GLM; nothing tells you when it is done if you left | P0 #8, J5 |
| Read | "This is decision-grade" | Report renders as one long chat message, no cover, no outline; chat answers lean on bold ("bold soup") | V2, V3, V4, P0 #5 |
| Verify | "I can trust this number" | [n] jumps away to the site; no quote, no date, no source type | P0 #2, P1 #13 |
| Act | "I can use this right now" | Copy / PDF / Word icons only; 12 commands invisible | P0 #3, J6 |
| Return | "Pick up where I left off" | Repeated report names with no dates; chats and reports split | P0 #6, J7 |

### Visual design
- **V1 Single, lighter header** (S/M). Merge the site nav and chat bar inside BridgeIQ: wordmark left, thread title centre (editable), new chat, history, export right. Recovers ~50px and stops the page feeling like a website with a chat inside it.
- **V2 Report cover and document frame** (M). Reports open with a cover block: title, mode tag, date, "52 sources · 223 verified facts · 4 min", Executive Read verdict, KPI strip. The body sits in a document column (max ~760px, 17px/1.75 reading type per DESIGN.md) with section numbers and hairline rules. Chat answers stay lighter.
- **V3 Typographic hierarchy for answers** (S). Bold only for the lead phrase of a bullet and key figures. Figures in tabular numerals; key numbers in cobalt (DESIGN.md: accent for numerals). H3s in answers get more space above than below.
- **V4 Assistant presence** (S). A small BridgeIQ mark and a muted meta line ("Answered in 18s · used operating library · 3 sources") above each answer, replacing the lone avatar that only shows while loading.
- **V5 Composer restyle** (S). Replace the heavy 2px black focus ring with a 1px line plus a cobalt focus ring per DESIGN.md. Mode switch and deal chip sit inside the composer footer, not as a stray "BridgeIQ" label. Shorter on mobile (one line until typing).
- **V6 Sidebar tone** (S). The dark navy drawer feels like a different product beside a light canvas. Use paper-2 with ink text inside the app and keep navy for the marketing site; muted status dots; active item in a cobalt rule.
- **V7 Block polish** (S). KPI tiles align to a 4-col grid with the same height; Bull vs Bear gets green/plum hairline headers only (no fills); risk severity uses label and shape, not just colour (done), and has row hover.
- **V8 Ambient texture** (S). Keep the faint grid on the empty state only (per the design memory); the reading view is plain paper for focus.

### Motion and feedback
- **M1 Instant acknowledgement** (S). On send: the user bubble lands, then within 300ms a status line ("Checking the operating library…" → "Writing…") replaces the dots.
- **M2 One loading indicator** (S). Remove the duplicate dots and stray bullet during streaming; a single caret at the end of the text.
- **M3 Block reveal** (S). KPI, Bull vs Bear, risks and charts fade in at final size (opacity only, 160ms, off under reduced motion). No layout jump.
- **M4 Progress continuity** (S). When a report finishes, the progress card collapses into the cover's "52 sources · 4 min" line instead of disappearing.

### Journey and voice
- **J1 Desk home** (M). Empty state becomes a desk: composer first, then "Continue" (last 2-3 reports with status), then 4-6 starters by mode. (Starters cut Nov 2026: they crowded the desk and added nothing; desk is greeting, composer, Continue.) Headline shrinks to a quiet greeting ("What are we looking at today?").
- **J2 First-run orientation** (S). First visit only: three short cards (Ask · Market report · Company report) with a 1-line description and example output thumbnails; dismissible.
- **J3 Scope confirmation copy** (S). Before a report: "I'll look at US commercial pest control: market size, consolidation, sponsor activity, unit economics. About 4 minutes." Run / Adjust.
- **J4 Chat time to first word** (M). Today 13s+ before text. Stream a status immediately, start the model call in parallel with library lookup, and use a faster model for chat replies. Target first text under 4s.
- **J5 Finished-while-away moment** (S). Returning to a finished report shows "Ready · finished 6 min ago" with a one-line verdict before the full memo.
- **J6 Next-step bar** (S). Under every report: Export PDF · Export Word · Challenge the thesis · Management questions · Compare to a peer. Under chat answers: 3 follow-up chips.
- **J7 Thread titles** (S). Auto-title chats in analyst language ("Route density: pest control") instead of the truncated first question; editable.
- **J8 Voice** (S). Microcopy pass in BridgeIQ's voice: direct, PE-native, no exclamation marks, no "As an AI". Error copy says what happened and what to do ("Search timed out. Retry, or narrow to US commercial accounts.").

## Suggested order
Sprint 1 (feel): J4, M1, M2, V5, V3, V4, P0 #1, #3, #4.
Sprint 2 (deliverable): V2, M3, M4, J6, P0 #5, #8, J5.
Sprint 3 (trust): P0 #2, P1 #13, #15, V7.
Sprint 4 (home + return): V1, V6, J1, J2, J7, P0 #6, #7.
Later: P1 #9-12, #14, #16, P2.

## Sources
- Lazarev, 16 chatbot interface patterns: https://www.lazarev.agency/articles/ai-chatbot-ui-design
- CallSphere, chat UIs that match LLM capabilities: https://callsphere.ai/blog/designing-chat-uis-match-llm-capabilities-2026
- onedb, AI chat UI patterns beyond ChatGPT: https://www.onedb.net/blog/ai-chat-ui-patterns-beyond-chatgpt
- thefrontkit, AI chat UI best practices: https://thefrontkit.com/blogs/ai-chat-ui-best-practices
- ChatGPT Deep Research: https://en.wikipedia.org/wiki/ChatGPT_Deep_Research
- Deep research mode comparison 2026: https://presenc.ai/research/deep-research-mode-comparison-2026
- Rogo vs Hebbia: https://aiagentsquare.com/compare/rogo-vs-hebbia
- AlphaSense vs Hebbia: https://ailearningguides.com/alphasense-vs-hebbia-ai-due-diligence-2026/
- The Shape of AI: https://www.shapeof.ai/
