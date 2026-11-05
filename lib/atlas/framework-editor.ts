import type { StudioFramework } from "@/components/DocumentStudioSetup";

export type FrameworkRuleReview = "approved" | "rejected" | "comment-only";

export type EditableStudioRule = StudioFramework["rules"][number] & {
  reviewDecision?: FrameworkRuleReview;
  inferredValues?: { position: string; replacement: string; comment: string };
};

export type EditableStudioFramework = Omit<StudioFramework, "rules"> & {
  rules: EditableStudioRule[];
};

export type ReviewedStudioFramework = Omit<StudioFramework, "rules" | "status"> & {
  status: "active";
  rules: Array<Omit<EditableStudioRule, "inferredValues"> & { reviewDecision: Exclude<FrameworkRuleReview, "rejected">; reviewProvenance: ReviewProvenance }>;
  rejectedRules: Array<Omit<EditableStudioRule, "inferredValues"> & { reviewDecision: "rejected"; reviewProvenance: ReviewProvenance }>;
};

type ReviewProvenance = "corpus-inferred" | "user-edited";

export function createEditableFramework(framework: StudioFramework): EditableStudioFramework {
  return {
    ...framework,
    rules: framework.rules.map((rule) => ({
      ...rule,
      sourceIds: [...rule.sourceIds],
      inferredValues: { position: rule.position, replacement: rule.replacement, comment: rule.comment },
    })),
    knowledge: framework.knowledge?.map((document) => ({ ...document })),
  };
}

export function isFrameworkReviewComplete(framework: EditableStudioFramework): boolean {
  return framework.rules.length > 0 && framework.rules.every((rule) => rule.reviewDecision !== undefined);
}

export function materializeReviewedFramework(framework: EditableStudioFramework): ReviewedStudioFramework {
  if (!isFrameworkReviewComplete(framework)) throw new Error("Review every rule before activation.");

  const reviewed = framework.rules as Array<EditableStudioRule & { reviewDecision: FrameworkRuleReview }>;
  const withProvenance = reviewed.map((rule) => {
    const edited = Boolean(rule.inferredValues && (
      rule.position !== rule.inferredValues.position ||
      rule.replacement !== rule.inferredValues.replacement ||
      rule.comment !== rule.inferredValues.comment
    ));
    const materialized: Omit<typeof rule, "inferredValues"> = { ...rule };
    delete (materialized as Partial<EditableStudioRule>).inferredValues;
    return { ...materialized, reviewProvenance: edited ? "user-edited" as const : "corpus-inferred" as const };
  });
  const rules = withProvenance.filter((rule) => rule.reviewDecision !== "rejected") as ReviewedStudioFramework["rules"];
  const rejectedRules = withProvenance.filter((rule) => rule.reviewDecision === "rejected") as ReviewedStudioFramework["rejectedRules"];
  return {
    ...framework,
    status: "active",
    rules,
    rejectedRules,
  };
}
