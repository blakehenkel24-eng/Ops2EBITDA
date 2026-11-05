import { describe, expect, it } from "vitest";
import {
  activateFrameworkVersion,
  aggregateClausePatterns,
  createFrameworkVersion,
  materializeProposedRules,
  resolveRulePrecedence,
  validateLlmFrameworkProposal,
  type CorpusDocument,
  type FrameworkRule,
  type LlmFrameworkProposal,
} from "./document-knowledge";

const scope = { kind: "team", organizationId: "org-1" } as const;
const documents: CorpusDocument[] = [{
  id: "doc-1", scope, filename: "final.docx", status: "executed", direction: "mutual",
  effectiveDate: "2026-01-15", processingVersion: "1", clauses: [{
    id: "clause-1", taxonomy: "residuals", text: "No residuals or unaided-memory exception applies.",
    normalizedText: "no residuals or unaided-memory exception applies", outcome: "final",
    anchor: { part: "word/document.xml", paragraphId: "p-7", normalizedTextHash: "text", contextHash: "context" },
  }],
}];

const proposal: LlmFrameworkProposal = {
  direction: "mutual",
  rules: [{
    id: "NDA-RES-001", taxonomy: "residuals", preferredPosition: "Omit residuals language.",
    acceptedVariants: [], rejectedVariants: ["unaided memory"], replacementLanguage: "",
    conditions: [], exceptions: [], commentTemplate: "Removed based on firm precedent.",
    action: "auto-redline", provenance: "historical-inference", confidence: 0.91,
    evidence: [{ documentId: "doc-1", clauseId: "clause-1", quote: "No residuals" }],
  }],
};

describe("document knowledge contracts", () => {
  it("aggregates clause evidence without losing source provenance", () => {
    expect(aggregateClausePatterns(documents)).toEqual([expect.objectContaining({
      taxonomy: "residuals", documentCount: 1, clauseCount: 1, latestEffectiveDate: "2026-01-15",
      outcomes: expect.objectContaining({ final: 1 }),
      evidence: [expect.objectContaining({ documentId: "doc-1", clauseId: "clause-1", documentStatus: "executed" })],
    })]);
  });

  it("accepts grounded structured LLM output and rejects invented evidence", () => {
    expect(validateLlmFrameworkProposal(proposal, documents)).toEqual({ success: true, data: proposal });
    const invented = structuredClone(proposal);
    invented.rules[0].evidence[0].clauseId = "missing";
    const result = validateLlmFrameworkProposal(invented, documents);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors).toContain("rules[0].evidence[0] cites an unknown source.");
  });

  it("rejects hallucinated quotes and evidence-free historical claims", () => {
    const invalid = structuredClone(proposal);
    invalid.rules[0].evidence[0].quote = "Firm always accepts residuals";
    invalid.rules.push({ ...structuredClone(proposal.rules[0]), id: "NDA-RES-002", evidence: [] });
    const result = validateLlmFrameworkProposal(invalid, documents);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors).toEqual(expect.arrayContaining([
      "rules[0].evidence[0].quote does not match source text.",
      "rules[1] requires evidence.",
    ]));
  });

  it("materializes verified source metadata as proposed rules", () => {
    expect(materializeProposedRules(proposal, documents)[0]).toMatchObject({
      approval: "proposed", evidence: [{ documentStatus: "executed", effectiveDate: "2026-01-15" }],
    });
  });

  it("uses explicit approved rules before inference and base templates", () => {
    const base = materializeProposedRules(proposal, documents)[0];
    const rules: FrameworkRule[] = [
      { ...base, id: "base", provenance: "base-template", approval: "approved", confidence: 1 },
      { ...base, id: "history", provenance: "historical-inference", approval: "approved", confidence: 0.99 },
      { ...base, id: "playbook", provenance: "uploaded-playbook", approval: "approved", confidence: 0.8 },
      { ...base, id: "unapproved", provenance: "user-authored", approval: "proposed", confidence: 1 },
    ];
    expect(resolveRulePrecedence(rules)?.id).toBe("playbook");
  });

  it("creates immutable successive versions and activates only reviewed rules", () => {
    const approved = { ...materializeProposedRules(proposal, documents)[0], approval: "approved" as const };
    const v1 = createFrameworkVersion({ id: "v1", scope, direction: "mutual", createdAt: "2026-02-01", rules: [approved] });
    const activeV1 = activateFrameworkVersion([v1], "v1", "2026-02-02")[0];
    const v2 = createFrameworkVersion({ id: "v2", scope, direction: "mutual", createdAt: "2026-03-01", rules: [approved], existingVersions: [activeV1], basedOnVersionId: "v1" });
    const result = activateFrameworkVersion([activeV1, v2], "v2", "2026-03-02");
    expect(result.map(({ id, version, status }) => ({ id, version, status }))).toEqual([
      { id: "v1", version: 1, status: "superseded" },
      { id: "v2", version: 2, status: "active" },
    ]);
    expect(activeV1.status).toBe("active");
  });

  it("fails closed when proposed rules remain unreviewed", () => {
    const v1 = createFrameworkVersion({
      id: "v1", scope, direction: "mutual", createdAt: "2026-02-01",
      rules: materializeProposedRules(proposal, documents),
    });
    expect(() => activateFrameworkVersion([v1], "v1", "2026-02-02")).toThrow("unreviewed rules");
  });
});
