import { describe, expect, it } from "vitest";
import type { StudioFramework } from "@/components/DocumentStudioSetup";
import { createEditableFramework, isFrameworkReviewComplete, materializeReviewedFramework } from "./framework-editor";

const framework: StudioFramework = {
  id: "house", version: 1, status: "proposed", name: "House NDA", summary: "Historical positions",
  documentCount: 3,
  rules: [
    { clause: "Residuals", position: "Reject", replacement: "", comment: "Not accepted", confidence: 0.9, sourceIds: ["a"] },
    { clause: "Term", position: "Two years", replacement: "two years", comment: "House term", confidence: 0.8, sourceIds: ["b", "c"] },
  ],
};

describe("framework editor", () => {
  it("requires a decision on every rule", () => {
    const draft = createEditableFramework(framework);
    expect(isFrameworkReviewComplete(draft)).toBe(false);
    draft.rules[0].reviewDecision = "approved";
    draft.rules[1].reviewDecision = "comment-only";
    expect(isFrameworkReviewComplete(draft)).toBe(true);
  });

  it("keeps rejected rules as audit metadata but excludes them from active rules", () => {
    const draft = createEditableFramework(framework);
    draft.rules[0].reviewDecision = "rejected";
    draft.rules[1].reviewDecision = "comment-only";
    const active = materializeReviewedFramework(draft);
    expect(active.status).toBe("active");
    expect(active.rules.map((rule) => rule.clause)).toEqual(["Term"]);
    expect(active.rules[0].reviewDecision).toBe("comment-only");
    expect(active.rejectedRules.map((rule) => rule.clause)).toEqual(["Residuals"]);
  });

  it("fails closed when review is incomplete", () => {
    expect(() => materializeReviewedFramework(createEditableFramework(framework))).toThrow("Review every rule");
  });

  it("marks user-edited language separately from corpus-inferred language", () => {
    const draft = createEditableFramework(framework);
    draft.rules[0].position = "Reject unless approved by deal lead";
    draft.rules[0].reviewDecision = "approved";
    draft.rules[1].reviewDecision = "approved";
    const active = materializeReviewedFramework(draft);
    expect(active.rules[0].reviewProvenance).toBe("user-edited");
    expect(active.rules[1].reviewProvenance).toBe("corpus-inferred");
  });
});
