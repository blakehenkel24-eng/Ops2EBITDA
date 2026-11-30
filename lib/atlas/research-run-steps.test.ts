import { describe, expect, it } from "vitest";
import { EXHIBITS_HEADING, STEP_COPY, appendExhibits, finishNotice, hasJudgmentSections } from "./research-run-steps";
import { TRUNCATION_NOTICE } from "./llm";

describe("appendExhibits", () => {
  it("adds exhibits under the writer heading, and nothing when there are none", () => {
    expect(appendExhibits("digest", [])).toBe("digest");
    const out = appendExhibits("digest", ["```vega-lite\n{}\n```", "```vega-lite\n[]\n```"]);
    expect(out).toBe(`digest\n\n${EXHIBITS_HEADING}\n\n\`\`\`vega-lite\n{}\n\`\`\`\n\n\`\`\`vega-lite\n[]\n\`\`\``);
    expect(EXHIBITS_HEADING).toBe("Data exhibits (place verbatim in the most relevant section):");
  });
});

describe("finishNotice", () => {
  it("explains partial memos", () => {
    expect(finishNotice([])).toBe("");
    expect(finishNotice(["TimeoutError: The operation was aborted"])).toMatch(/ran out of time/);
    expect(finishNotice(["Error: 500"])).toMatch(/failed to generate/);
  });
});

describe("hasJudgmentSections", () => {
  const sections = ["Executive Read", "Bull vs Bear"];
  it("accepts a draft with any judgment heading", () => {
    expect(hasJudgmentSections("## Executive Read\n> verdict", sections)).toBe(true);
  });
  it("rejects a truncation notice with no sections (model spent its budget thinking)", () => {
    expect(hasJudgmentSections(`${TRUNCATION_NOTICE}${TRUNCATION_NOTICE}`, sections)).toBe(false);
    expect(hasJudgmentSections("", sections)).toBe(false);
  });
});

describe("STEP_COPY", () => {
  it("speaks in the operator voice with real counts", () => {
    expect(STEP_COPY.readActive(40)).toBe("Reading 40 pages.");
    expect(STEP_COPY.readDone(40)).toBe("Read 40 pages.");
    expect(STEP_COPY.rankDone(12, 40)).toBe("Keeping the 12 worth citing.");
    expect(STEP_COPY.rankDone(1, 1)).toBe("Keeping all 1 source.");
    expect(STEP_COPY.planDone(1)).toBe("1 search planned.");
    expect(STEP_COPY.planDone(14)).toBe("14 searches planned.");
    expect(STEP_COPY.gatherDone(212, 0)).toBe("Found 212 candidate sources.");
    expect(STEP_COPY.gatherDone(212, 2)).toBe("Found 212 candidate sources and 2 data exhibits.");
    expect(STEP_COPY.factsDone(1277)).toBe("Filed 1,277 receipts, each checked word for word.");
    expect(STEP_COPY.factsDone(0)).toMatch(/No figures/);
    expect(STEP_COPY.gapActive(1)).toBe("1 section is thin. Searching again for it.");
    expect(STEP_COPY.gapActive(3)).toBe("3 sections are thin. Searching again for them.");
    expect(STEP_COPY.libraryDone(1)).toBe("1 operating note applies.");
    expect(STEP_COPY.libraryDone(0)).toBe("Nothing in the operating library applies.");
    expect(STEP_COPY.evidenceProgress(2, 3)).toBe("Evidence sections: 2 of 3 groups written.");
  });

  it("never uses exclamation marks, em dashes or AI cliches", () => {
    const lines = Object.values(STEP_COPY).map((v) => (typeof v === "function" ? (v as (...n: number[]) => string)(3, 7) : v));
    for (const line of lines) {
      expect(line).not.toMatch(/[!—]|unlock|supercharge|seamless|AI-powered/i);
    }
  });
});
