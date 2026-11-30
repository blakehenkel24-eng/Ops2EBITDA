import { expect, test } from "vitest";
import {
  JUDGMENT_SECTIONS,
  REPORT_LENGTH_BUDGET,
  buildCompanyPrompt,
  buildMarketPrompt,
  buildReportPrompt,
  getEvidenceSections,
  getRequiredSections,
  getSystemPrompt,
} from "./prompts";
import { BRIDGE_SECTION_TITLE } from "@/lib/brand";

test("report prompts carry the length budget and citation rules", () => {
  for (const prompt of [
    buildMarketPrompt("pest control", "[1] Source", 1),
    buildCompanyPrompt("Acme", "[1] Source", 1),
  ]) {
    expect(prompt).toContain(REPORT_LENGTH_BUDGET);
    expect(prompt).toContain("Citation rules");
  }
});

test("a fact ledger adds evidence rules and sits before the digest; without one the prompt is unchanged", () => {
  const withLedger = buildMarketPrompt("pest control", "[1] Source", 1, "### Market Definition\n- $9.4bn [1]");
  expect(withLedger).toContain("Evidence rules");
  expect(withLedger.indexOf("Fact ledger:\n### Market Definition")).toBeLessThan(withLedger.indexOf("Source digest:"));

  const plain = buildMarketPrompt("pest control", "[1] Source", 1);
  expect(plain).not.toContain("Fact ledger");
  expect(plain).not.toContain("Evidence rules");
});

test("evidence sections exclude synthesis sections", () => {
  expect(getEvidenceSections("market")).toContain("Market Definition");
  for (const s of ["Executive Read", "Bull vs Bear", "Diligence Agenda", "What Would Change Our Mind", "Source Notes"]) {
    expect(getEvidenceSections("market")).not.toContain(s);
    expect(getEvidenceSections("company")).not.toContain(s);
  }
});

test("parallel body groups get a proportional length budget and a one-chart cap", () => {
  const single = buildReportPrompt("market", "x", "[1] S", 1, {
    kind: "body",
    sections: ["Market Definition"],
    judgmentDraft: "## Executive Read\nView.",
  });
  expect(single).not.toContain("Other analysts are writing");

  const group = buildReportPrompt("market", "x", "[1] S", 1, {
    kind: "body",
    sections: ["Market Definition", "Segmentation", "Value Chain", "Demand Drivers"],
    judgmentDraft: "## Executive Read\nView.",
    parallel: true,
  });
  const bodyCount = 19 - JUDGMENT_SECTIONS.market.length;
  expect(bodyCount).toBe(13);
  expect(group).toContain("HARD LENGTH BUDGET: 750 to 1,000 words in total for your sections");
  expect(group).toContain("Include at most 1 chart in your sections.");
  expect(group).toContain("Other analysts are writing Business Model and Margin Characteristics");
  expect(group).not.toContain("Other analysts are writing Executive Read");
});

test("typed report blocks are requested only in their sections, with an example each", () => {
  const full = buildMarketPrompt("pest control", "[1] Source", 1);
  for (const lang of ["kpis", "bullbear", "risks"]) expect(full).toContain("```" + lang + "\n");
  expect(full).not.toContain("columns: Bull Case, Bear Case");
  expect(full).toContain("Executive Read only");
  expect(full).toContain("Red Flags and Underwriting Risks only");

  const body = buildReportPrompt("market", "x", "[1] S", 1, {
    kind: "body",
    sections: ["Market Definition"],
    judgmentDraft: "## Executive Read\nView.",
  });
  for (const lang of ["kpis", "bullbear", "risks"]) expect(body).not.toContain("```" + lang);

  const judgment = buildReportPrompt("company", "x", "[1] S", 1, { kind: "judgment", sections: ["Executive Read", "Bull vs Bear"] });
  expect(judgment).toContain("```kpis");
  expect(judgment).toContain("```bullbear");
  expect(judgment).not.toContain("```risks");
});

test("report prompts tell the writer to place data exhibits verbatim", () => {
  for (const prompt of [buildMarketPrompt("a", "[1] S", 1), buildCompanyPrompt("a", "[1] S", 1)]) {
    expect(prompt).toContain('"Data exhibits" heading');
    expect(prompt).toContain("verbatim");
  }
});

test("every report ends its argument with the EBITDA bridge, before Source Notes, written by a body group", () => {
  for (const mode of ["market", "company"] as const) {
    const sections = getRequiredSections(mode);
    expect(sections.at(-2)).toBe(BRIDGE_SECTION_TITLE);
    expect(sections.at(-1)).toBe("Source Notes");
    expect(JUDGMENT_SECTIONS[mode]).not.toContain(BRIDGE_SECTION_TITLE);
    expect(getEvidenceSections(mode)).not.toContain(BRIDGE_SECTION_TITLE);
  }

  const market = buildMarketPrompt("pest control", "[1] Source", 1);
  expect(market).toContain(`## ${BRIDGE_SECTION_TITLE}`);
  expect(market).toContain("```bridge\n");
  expect(market).toContain("80 to 140 words");
  expect(market).toContain("typical sponsor-backed platform");
  expect(market).toContain('"illustrative"');

  const company = buildCompanyPrompt("Acme", "[1] Source", 1);
  expect(company).toContain("Frame it on this company");
  expect(company).not.toContain("typical sponsor-backed platform");

  const judgment = buildReportPrompt("company", "x", "[1] S", 1, { kind: "judgment", sections: JUDGMENT_SECTIONS.company });
  expect(judgment).not.toContain("```bridge");

  const closing = buildReportPrompt("market", "x", "[1] S", 1, {
    kind: "body",
    sections: ["Diligence Agenda", "Source Notes", BRIDGE_SECTION_TITLE],
    judgmentDraft: "## Executive Read\nView.",
    parallel: true,
  });
  expect(closing).toContain("```bridge\n");
  expect(closing).not.toContain("```kpis");
});

test("chat prompt speaks to deal teams: stated frame, answer first, sized levers, labelled numbers", () => {
  const prompt = getSystemPrompt("chat");
  for (const text of ["Who is asking", "state it in one short line", "Answer first", "Lever and value creation questions", "(assumption)", "```bridge", "Never claim personal experience"]) {
    expect(prompt).toContain(text);
  }
  expect(prompt).not.toContain("\u2014");
});
