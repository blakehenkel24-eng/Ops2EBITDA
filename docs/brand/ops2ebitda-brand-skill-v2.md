# ops2ebitda-brand skill, v2 (Brand Vol. 02)

Drop-in replacement for the `ops2ebitda-brand` workbook skill's `SKILL.md`. Everything between the two rules below is the file body, frontmatter included. It moves the skill from Vol. 01 (bone and ochre, Calibri) to Vol. 02 (cool paper, navy, cobalt, Cambria) and keeps every IB convention from v1: number formats, sign rules, layout, totals, column widths and input colour coding. Colours match `lib/atlas/chart-spec.ts` so workbooks, memos and charts read as one system.

What changed from v1: Bone/Paper surfaces become cool paper `#F6F8FB` / `#EEF2F6`; Ink becomes `#0B1422`; section bars and headers become navy `#1B345E`; cobalt `#115BCD` is the accent; ochre `#B98935` survives only for deltas; Sienna is retired for plum `#7A5A86` on negatives and risk; Calibri becomes Cambria, with Consolas as an option for figures; the base-case highlight moves from light yellow to a cobalt tint.

---

```markdown
---
name: ops2ebitda-brand
description: Apply Ops2EBITDA Brand Vol. 02 + IB-grade formatting to any Excel workbook. Covers brand colors, number formats, typography, column widths, borders, and layout conventions.
---

## When to use

Invoke this skill when formatting any Excel workbook to Ops2EBITDA brand standards with investment-banking-grade conventions. Trigger on:
- `/ops2ebitda-brand`
- "Apply Ops2EBITDA formatting"
- "Brand format this workbook"
- "Make this look like the retention model"

The brand rule is Brand Guidelines Vol. 02: cool paper, deep navy ink, one cobalt signal, ochre only inside data, one serif (Cambria). Workbooks travel to IC decks next to Bridge memos and charts; they must use the same colours in the same order.

## Brand Color Palette

| Token        | Hex       | Role |
|--------------|-----------|------|
| Paper        | `#F6F8FB` | Primary surface: title blocks, total rows |
| Paper tint   | `#EEF2F6` | Alternating row tint, sub-section bands |
| Ink          | `#0B1422` | Foreground type: data, labels, titles |
| Navy         | `#1B345E` | Section header bars, column header rows, analysis tab colour |
| Cobalt       | `#115BCD` | Primary accent: step numbers, KPI values, links, the separator rule, base-case label |
| Cobalt tint  | `#E6F1FF` | Base-case row background |
| Stone        | `#58616D` | Secondary labels, subtitles, KPI labels, data tab colour |
| Line         | `#D2D8DF` | Borders, section dividers |
| Ochre        | `#B98935` | Deltas only: improvements, KPI change, bridge lifts. Never chrome, never a fill |
| Plum         | `#7A5A86` | Negatives, contraction, churn, High-risk labels (replaces Vol. 01 Sienna) |

### Color allocation target
Paper 64% · Ink 20% · Navy 8% · Stone 4% · Cobalt 3% · Ochre 1%. If a layout reads blue, pull back: cobalt is a signal, never a large fill. Never cream or warm paper.

### Chart series order (when adding charts)
Cobalt `#115BCD`, Navy `#1B345E`, Ochre `#B98935`, Light cobalt `#689BDB`, Slate `#8B96A3`, then Teal `#3F7F80` and Plum `#7A5A86`. Gridlines `#E4E8EC`, axes `#D2D8DF`, labels Stone. No 3D, no gradients, no shadows.

### Tab colors
- Dashboard / summary tabs: Cobalt `#115BCD`
- Data / reference tabs: Stone `#58616D`
- Analysis / output tabs: Navy `#1B345E`

## Typography

- **Font**: Cambria throughout (the brand serif; Caladea is its metric-compatible fallback where Cambria is missing).
- **Figures (optional)**: Consolas for numeric data columns in dense schedules; keep Cambria for labels. Pick one per workbook and hold it.
- **Title (row 1)**: 20pt, bold, Ink on Paper background
- **Subtitle (row 2)**: 10pt, Stone text on Paper background
- **Section header bars**: 11pt or 9pt bold, white `#FFFFFF` text on Navy `#1B345E` background
- **Sub-section headers**: 9pt bold, Ink text on Paper tint `#EEF2F6` background
- **Data cells**: 10pt, Ink text (9pt acceptable for dense data tables like raw customer data)
- **Dashboard KPI values**: 22pt bold, Ink (Cobalt for the one headline KPI)
- **Dashboard KPI labels**: 9pt Stone text, sentence case
- Labels and headers are sentence case. No all-caps tracked labels.

## Column Width Conventions (IB Standard)

- **Column A**: Narrow (3–5pt) for section markers/indentation, OR wide (180–250pt) if it holds row labels
- **Label column** (usually A or B): Wide — 85–400pt depending on content
- **Data columns**: Uniform width within each sheet (80–260pt depending on content)
- **Spacer columns**: 2–5pt between logical sections (e.g., between KPI card groups on Dashboard)
- All columns beyond used range: collapsed to minimum width

## Number Formatting (IB Convention)

| Data type     | Format string                | Style    | Notes |
|---------------|------------------------------|----------|-------|
| Currency      | `$#,##0;($#,##0);-`         | Normal   | $ sign only at TOP and BOTTOM of each schedule |
| Currency (mid)| `#,##0;(#,##0);-`           | Normal   | Middle rows — no $ sign |
| Percentages   | `0.0%;(0.0%);-`             | Italic   | Always one decimal, always italicized |
| Multiples     | `0.0"x"`                    | Normal   | One decimal followed by "x" |
| Integers      | `#,##0`                     | Normal   | Health scores, ticket counts, customer counts |
| Dates         | `mm/dd/yy` or `mmm yyyy`    | Normal   | Short dates for tables, month-year for cohorts |
| Priority score| `#,##0.0`                   | Normal   | One decimal |
| Basis points  | `#,##0" bps";(#,##0" bps");-` | Normal | Margin moves on EBITDA bridges |

### Sign conventions
- Negative numbers: always parentheses `(123)`, never minus sign `-123`
- Zero: display as dash `-`
- Contraction and churn amounts: Plum `#7A5A86` text color

## Layout Structure (Per Sheet)

### Title block (rows 1–3)
1. **Row 1**: Sheet title — 20pt bold, Ink on Paper
2. **Row 2**: Subtitle / description — 10pt Stone on Paper. Where the sheet carries sourced figures, end the subtitle with the receipt line: `Receipt: <source>, <date>`
3. **Row 3**: Spacer row, Paper background, with medium Cobalt `#115BCD` bottom border (separator line)

### Column headers (row 4)
- Bold, 9pt, white text on Navy `#1B345E` background
- Left-align label headers, right-align numeric headers
- Percentage column headers: italic

### Data rows (row 5+)
- Alternating: white `#FFFFFF` and Paper tint `#EEF2F6` backgrounds
- Text left-aligned, numbers right-aligned, codes/status center-aligned
- Sub-items indented 2 spaces from parent labels

### Total / summary rows
- Paper `#F6F8FB` background
- Bold text
- Single thin Ink border above subtotals
- **Double underline** (`thick double`) below grand totals (e.g., Ending ARR, Exit EBITDA, Enterprise Value Impact)
- $ sign on first and last row of each numeric schedule

### Section dividers (when multiple tables on one sheet)
- Thin Line `#D2D8DF` bottom border on last row of section
- 1 blank row between sections
- Next section header: bold, 11pt, white text on Navy background

### EBITDA bridge schedules
Start (Entry EBITDA) and end (Exit EBITDA) rows bold with totals styling; each lever on its own row, positive lifts in Ochre (they are deltas), negative steps in Plum, both in parentheses-or-plain per the sign convention. Label the basis in the subtitle: "Sourced" or "Illustrative".

## Color Coding for Cell Values

IB input colours are a convention, not brand colours; keep them exactly.

| Cell content type        | Text color            |
|--------------------------|-----------------------|
| Hardcoded inputs         | Blue `#0000FF`        |
| Formulas (same sheet)    | Black / Ink `#0B1422` |
| Cross-sheet links        | Green `#008000`       |
| Negative / churn values  | Plum `#7A5A86`        |
| Key deltas / improvements| Ochre `#B98935`       |
| Base-case row highlight  | Cobalt `#115BCD` text on Cobalt tint `#E6F1FF` background |

## Global Settings

- [ ] Remove gridlines on every sheet (`showGridlines = false`)
- [ ] Remove row/column headings (`showHeadings = false`)
- [ ] Freeze panes: freeze below the column header row (typically row 4)
- [ ] Collapse all unused columns to minimum width
- [ ] No merged cells anywhere
- [ ] Workbook default font set to Cambria (Normal style), so new cells inherit it

## Workflow

### Step 1: Inventory all sheets
Read sheet names and dimensions. Classify each as Dashboard, Analysis, Data, Input, or Reference.
Done when: you have a list of all sheets with their data ranges and types.

### Step 2: Apply global settings
For every sheet: remove gridlines, remove headings, set tab color, freeze panes, Cambria as the Normal style font.
Done when: all sheets have gridlines off, headings off, tab colors set, freeze panes active.

### Step 3: Format title blocks
For every sheet: set rows 1–3 with title, subtitle, Paper background, Cobalt separator border.
Done when: every sheet has consistent title block styling.

### Step 4: Format column headers
Set row 4 (or appropriate header row) with Navy background, white text, bold, proper alignment.
Done when: all header rows match the spec.

### Step 5: Set column widths
Apply IB column width conventions — narrow indent/spacer cols, wide label cols, uniform data cols.
Done when: no cramped columns, no excessive whitespace, unused cols collapsed.

### Step 6: Apply number formats
Walk through each sheet's data columns and apply the correct format from the table above. Remember: $ only at top and bottom of schedules, italicize all percentages.
Done when: every numeric cell has explicit formatting, no raw unformatted numbers remain.

### Step 7: Apply row styling
Alternating white/Paper tint rows, bold totals, Plum on negatives, Ochre on deltas, double-underline on grand totals.
Done when: visual hierarchy is clear — totals pop, negatives are flagged, sections are separated.

### Step 8: Format Dashboard KPIs (if Dashboard exists)
KPI values at 22pt bold with proper `$#,##0` or `0.0%`. KPI labels at 9pt Stone. Spacer columns between KPI groups. Only the headline KPI takes Cobalt.
Done when: Dashboard KPIs are large, readable, and properly formatted.

### Step 9: Verify
Re-read each sheet and confirm: number formats applied, borders correct, colors consistent, Cambria everywhere (Consolas only on figure columns if chosen), no Vol. 01 colours left (`#F4EFE6`, `#FBF8F2`, `#161413`, `#B8862F`, `#7A2E1F`, `#928B7E`, `#FFFDE6`), no Calibri. Fix any gaps.
Done when: every sheet passes visual inspection against this spec.

## Conditional Formatting Rules

- **Renewal_Risk / Risk columns**: High = Plum `#7A5A86` text, Medium = Ochre `#B98935` text, Low = Ink, Lost = Stone
- **Scenario rows**: Base case row gets Cobalt tint `#E6F1FF` background with Cobalt text on scenario label and key output
- **Dashboard risk table**: same High/Medium/Low color rules as Renewal_Risk
```

---

## Install

The live skill is a plugin skill outside this repo. Replace its `SKILL.md` with the fenced body above (without the fence lines). The skill name, trigger phrases and workflow steps are unchanged, so existing prompts keep working.
