import { afterEach, expect, test, vi } from "vitest";
import { assembleReport, getReportReasoning, groupSections, splitSections, writeSplitReport } from "./report-writer";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.ATLAS_REPORT_REASONING;
  delete process.env.ATLAS_BODY_GROUPS;
});

function sse(text: string) {
  const event = { choices: [{ delta: { content: text }, finish_reason: "stop" }] };
  return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, {
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("splitSections keys sections by normalized heading", () => {
  const sections = splitSections("preamble\n## Executive Read\nVerdict [1].\n## Platform / Add-On Fit\nFit.");
  expect([...sections.keys()]).toEqual(["executive read", "platform add on fit"]);
  expect(sections.get("executive read")).toBe("## Executive Read\nVerdict [1].");
});

test("assembleReport restores canonical order and keeps unexpected sections", () => {
  const memo = assembleReport(
    "Title",
    ["Executive Read", "Market Definition", "Red Flags"],
    ["## Red Flags\nRisk.\n## Executive Read\nView.", "## Market Definition\nScope.\n## Extra\nBonus."]
  );
  expect(memo).toBe("# Title\n\n## Executive Read\nView.\n\n## Market Definition\nScope.\n\n## Red Flags\nRisk.\n\n## Extra\nBonus.");
});

test("getReportReasoning only defaults flash models to minimal", () => {
  expect(getReportReasoning("deepseek/deepseek-v4.1-flash-1017")).toBe("minimal");
  expect(getReportReasoning("deepseek/deepseek-v4-pro-0813")).toBeUndefined();
  process.env.ATLAS_REPORT_REASONING = "low";
  expect(getReportReasoning("deepseek/deepseek-v4-pro-0813")).toBe("low");
});

test("groupSections splits into contiguous, near-equal groups in order, remainder last", () => {
  expect(groupSections(["a", "b", "c", "d", "e", "f", "g", "h"], 3)).toEqual([["a", "b"], ["c", "d", "e"], ["f", "g", "h"]]);
  expect(groupSections(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"], 3).map((g) => g.length)).toEqual([4, 4, 5]);
  expect(groupSections(["a", "b"], 3)).toEqual([["a"], ["b"]]);
  expect(groupSections(["a", "b", "c"], 1)).toEqual([["a", "b", "c"]]);
});

test("writeSplitReport runs the judgment model first and briefs the body model with its view", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.ATLAS_BODY_GROUPS = "1";
  const bodies: { model: string; prompt: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push({ model: body.model, prompt: body.messages.at(-1).content });
      return bodies.length === 1
        ? sse("## Executive Read\nBuy the platform [1].\n## Red Flags and Underwriting Risks\nLabor [2].")
        : sse("## Market Definition\nCommercial only [1].\n## Source Notes\n[1]: strong.");
    })
  );

  const stages: string[] = [];
  const memo = await writeSplitReport({
    mode: "market",
    query: "pest control",
    sourceDigest: "[1] Source\n[2] Source",
    sourceCount: 2,
    system: "system",
    messages: [{ role: "user", content: "pest control" }],
    judgmentModel: "pro",
    bodyModel: "flash",
    maxOutputTokens: 1000,
    signal: new AbortController().signal,
    onStage: (part, status) => stages.push(`${part}:${status}`),
  });

  expect(bodies.map((b) => b.model)).toEqual(["pro", "flash"]);
  expect(bodies[0].prompt).toContain("Write ONLY the judgment sections");
  expect(bodies[1].prompt).toContain("<ic_view>\n## Executive Read\nBuy the platform [1].");
  expect(bodies[1].prompt).not.toContain("## Executive Read\n## ");
  expect(stages).toEqual(["judgment:active", "judgment:done", "body:active", "body:done"]);
  expect(memo.indexOf("## Executive Read")).toBeLessThan(memo.indexOf("## Market Definition"));
  expect(memo.indexOf("## Market Definition")).toBeLessThan(memo.indexOf("## Red Flags"));
  expect(memo.startsWith("# pest control - PE Market Research Memo")).toBe(true);
});

test("writeSplitReport writes body groups in parallel from the same brief and assembles in canonical order", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  const prompts: string[] = [];
  let inFlight = 0;
  let peak = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: unknown, init?: RequestInit) => {
      const prompt: string = JSON.parse(String(init?.body)).messages.at(-1).content;
      prompts.push(prompt);
      if (prompts.length === 1) return sse("## Executive Read\nView [1].\n## Bull vs Bear\nCases.");
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight -= 1;
      // Answer with whichever section headings the group was asked for.
      const headings = prompt
        .slice(prompt.indexOf("Required sections"), prompt.indexOf("Fact ledger:"))
        .match(/^## .+$/gm)!;
      return sse(headings.map((h) => `${h}\nBody [2].`).join("\n"));
    })
  );

  const stages: string[] = [];
  const memo = await writeSplitReport({
    mode: "company",
    query: "Acme",
    sourceDigest: "[1] Source\n[2] Source",
    sourceCount: 2,
    factLedger: "### Business Overview\n- Fact [2]",
    system: "system",
    messages: [{ role: "user", content: "Acme" }],
    judgmentModel: "pro",
    bodyModel: "flash",
    maxOutputTokens: 1000,
    signal: new AbortController().signal,
    onStage: (part, status, group) => stages.push(`${part}:${status}${group ? `:${group.index}/${group.count}` : ""}`),
  });

  expect(prompts).toHaveLength(4);
  expect(peak).toBe(3);
  for (const prompt of prompts) expect(prompt).toContain("Fact ledger:\n### Business Overview");
  for (const prompt of prompts.slice(1)) {
    expect(prompt).toContain("<ic_view>\n## Executive Read\nView [1].");
    expect(prompt).toContain("Other analysts are writing");
  }
  expect(stages.slice(0, 2)).toEqual(["judgment:active", "judgment:done"]);
  expect(stages.filter((s) => s.startsWith("body:done")).sort()).toEqual(["body:done:0/3", "body:done:1/3", "body:done:2/3"]);
  const headings = memo.match(/^## .+$/gm)!.map((h) => h.slice(3));
  expect(headings).toEqual([
    "Executive Read",
    "Business Overview",
    "Products and Services",
    "Customers and End Markets",
    "Market Positioning",
    "Competitive Landscape",
    "Ownership and News Signals",
    "Bull vs Bear",
    "Diligence Agenda",
    "From operations to EBITDA",
    "Source Notes",
  ]);
});
