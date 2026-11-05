export type KnowledgeScope =
  | { kind: "personal"; ownerId: string }
  | { kind: "team"; organizationId: string };

export type NdaDirection = "one-way-disclosing" | "one-way-receiving" | "mutual";
export type CorpusDocumentStatus = "inbound-draft" | "firm-redline" | "executed" | "template" | "playbook";
export type ClauseOutcome = "proposed" | "accepted" | "rejected" | "final" | "guidance";
export type RuleProvenance = "uploaded-playbook" | "user-authored" | "historical-inference" | "base-template";
export type RuleApproval = "proposed" | "approved" | "rejected";
export type RuleAction = "auto-redline" | "comment-only" | "allow";
export type FrameworkStatus = "draft" | "analyzing" | "proposed" | "user_review" | "active" | "superseded";

export interface SourceAnchor {
  part: string;
  paragraphId: string;
  normalizedTextHash: string;
  contextHash: string;
}

export interface CorpusClause {
  id: string;
  taxonomy: string;
  text: string;
  normalizedText: string;
  anchor: SourceAnchor;
  outcome: ClauseOutcome;
  pairedClauseId?: string;
}

export interface CorpusDocument {
  id: string;
  scope: KnowledgeScope;
  filename: string;
  status: CorpusDocumentStatus;
  direction?: NdaDirection;
  counterparty?: string;
  effectiveDate?: string;
  documentGroupId?: string;
  processingVersion: string;
  clauses: CorpusClause[];
}

export interface FrameworkEvidence {
  documentId: string;
  clauseId: string;
  quote: string;
  documentStatus: CorpusDocumentStatus;
  effectiveDate?: string;
}

export interface FrameworkRule {
  id: string;
  taxonomy: string;
  preferredPosition: string;
  acceptedVariants: string[];
  rejectedVariants: string[];
  replacementLanguage?: string;
  conditions: string[];
  exceptions: string[];
  commentTemplate: string;
  action: RuleAction;
  provenance: RuleProvenance;
  approval: RuleApproval;
  confidence: number;
  evidence: FrameworkEvidence[];
}

export interface FrameworkVersion {
  id: string;
  scope: KnowledgeScope;
  direction: NdaDirection;
  version: number;
  status: FrameworkStatus;
  createdAt: string;
  activatedAt?: string;
  basedOnVersionId?: string;
  rules: FrameworkRule[];
}

export interface ClausePattern {
  taxonomy: string;
  documentCount: number;
  clauseCount: number;
  latestEffectiveDate?: string;
  outcomes: Record<ClauseOutcome, number>;
  evidence: FrameworkEvidence[];
}

export interface LlmFrameworkRuleProposal {
  id: string;
  taxonomy: string;
  preferredPosition: string;
  acceptedVariants: string[];
  rejectedVariants: string[];
  replacementLanguage?: string;
  conditions: string[];
  exceptions: string[];
  commentTemplate: string;
  action: RuleAction;
  provenance: RuleProvenance;
  confidence: number;
  evidence: Array<{ documentId: string; clauseId: string; quote: string }>;
}

export interface LlmFrameworkProposal {
  direction: NdaDirection;
  rules: LlmFrameworkRuleProposal[];
}

export type ProposalValidationResult =
  | { success: true; data: LlmFrameworkProposal }
  | { success: false; errors: string[] };

const DIRECTIONS: NdaDirection[] = ["one-way-disclosing", "one-way-receiving", "mutual"];
const ACTIONS: RuleAction[] = ["auto-redline", "comment-only", "allow"];
const PROVENANCE: RuleProvenance[] = ["uploaded-playbook", "user-authored", "historical-inference", "base-template"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function scopeKey(scope: KnowledgeScope) {
  return scope.kind === "personal" ? `personal:${scope.ownerId}` : `team:${scope.organizationId}`;
}

function cloneRule(rule: FrameworkRule): FrameworkRule {
  return {
    ...rule,
    acceptedVariants: [...rule.acceptedVariants],
    rejectedVariants: [...rule.rejectedVariants],
    conditions: [...rule.conditions],
    exceptions: [...rule.exceptions],
    evidence: rule.evidence.map((item) => ({ ...item })),
  };
}

export function aggregateClausePatterns(documents: readonly CorpusDocument[]): ClausePattern[] {
  const groups = new Map<string, { documentIds: Set<string>; clauses: Array<{ document: CorpusDocument; clause: CorpusClause }> }>();
  for (const document of documents) {
    for (const clause of document.clauses) {
      const group = groups.get(clause.taxonomy) ?? { documentIds: new Set<string>(), clauses: [] };
      group.documentIds.add(document.id);
      group.clauses.push({ document, clause });
      groups.set(clause.taxonomy, group);
    }
  }

  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([taxonomy, group]) => {
    const outcomes: Record<ClauseOutcome, number> = { proposed: 0, accepted: 0, rejected: 0, final: 0, guidance: 0 };
    let latestEffectiveDate: string | undefined;
    const evidence = group.clauses.map(({ document, clause }) => {
      outcomes[clause.outcome] += 1;
      if (document.effectiveDate && (!latestEffectiveDate || document.effectiveDate > latestEffectiveDate)) {
        latestEffectiveDate = document.effectiveDate;
      }
      return {
        documentId: document.id,
        clauseId: clause.id,
        quote: clause.text,
        documentStatus: document.status,
        effectiveDate: document.effectiveDate,
      };
    });
    return { taxonomy, documentCount: group.documentIds.size, clauseCount: group.clauses.length, latestEffectiveDate, outcomes, evidence };
  });
}

export function validateLlmFrameworkProposal(input: unknown, documents: readonly CorpusDocument[]): ProposalValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) return { success: false, errors: ["Proposal must be an object."] };
  if (!DIRECTIONS.includes(input.direction as NdaDirection)) errors.push("direction is invalid.");
  if (!Array.isArray(input.rules)) errors.push("rules must be an array.");
  if (errors.length) return { success: false, errors };

  const sourceIndex = new Map<string, { document: CorpusDocument; clause: CorpusClause }>();
  for (const document of documents) {
    for (const clause of document.clauses) sourceIndex.set(`${document.id}:${clause.id}`, { document, clause });
  }

  const ids = new Set<string>();
  for (const [index, raw] of (input.rules as unknown[]).entries()) {
    const path = `rules[${index}]`;
    if (!isRecord(raw)) { errors.push(`${path} must be an object.`); continue; }
    for (const field of ["id", "taxonomy", "preferredPosition", "commentTemplate"] as const) {
      if (typeof raw[field] !== "string" || !raw[field]) errors.push(`${path}.${field} must be a non-empty string.`);
    }
    if (typeof raw.id === "string") {
      if (ids.has(raw.id)) errors.push(`${path}.id must be unique.`);
      ids.add(raw.id);
    }
    for (const field of ["acceptedVariants", "rejectedVariants", "conditions", "exceptions"] as const) {
      if (!stringArray(raw[field])) errors.push(`${path}.${field} must be a string array.`);
    }
    if (raw.replacementLanguage !== undefined && typeof raw.replacementLanguage !== "string") errors.push(`${path}.replacementLanguage must be a string.`);
    if (!ACTIONS.includes(raw.action as RuleAction)) errors.push(`${path}.action is invalid.`);
    if (!PROVENANCE.includes(raw.provenance as RuleProvenance)) errors.push(`${path}.provenance is invalid.`);
    if (typeof raw.confidence !== "number" || raw.confidence < 0 || raw.confidence > 1) errors.push(`${path}.confidence must be between 0 and 1.`);
    if (!Array.isArray(raw.evidence)) { errors.push(`${path}.evidence must be an array.`); continue; }
    if (raw.provenance !== "base-template" && raw.evidence.length === 0) errors.push(`${path} requires evidence.`);
    for (const [evidenceIndex, item] of raw.evidence.entries()) {
      const evidencePath = `${path}.evidence[${evidenceIndex}]`;
      if (!isRecord(item) || typeof item.documentId !== "string" || typeof item.clauseId !== "string" || typeof item.quote !== "string") {
        errors.push(`${evidencePath} is invalid.`); continue;
      }
      const source = sourceIndex.get(`${item.documentId}:${item.clauseId}`);
      if (!source) { errors.push(`${evidencePath} cites an unknown source.`); continue; }
      if (!source.clause.text.includes(item.quote)) errors.push(`${evidencePath}.quote does not match source text.`);
      if (typeof raw.taxonomy === "string" && source.clause.taxonomy !== raw.taxonomy) errors.push(`${evidencePath} cites a different taxonomy.`);
    }
  }
  return errors.length ? { success: false, errors } : { success: true, data: input as unknown as LlmFrameworkProposal };
}

const PROVENANCE_PRIORITY: Record<RuleProvenance, number> = {
  "uploaded-playbook": 4,
  "user-authored": 4,
  "historical-inference": 3,
  "base-template": 1,
};

export function resolveRulePrecedence(rules: readonly FrameworkRule[]): FrameworkRule | undefined {
  return rules
    .filter((rule) => rule.approval === "approved")
    .slice()
    .sort((a, b) => PROVENANCE_PRIORITY[b.provenance] - PROVENANCE_PRIORITY[a.provenance]
      || Number(b.action !== "comment-only") - Number(a.action !== "comment-only")
      || b.confidence - a.confidence
      || a.id.localeCompare(b.id))[0];
}

export function materializeProposedRules(proposal: LlmFrameworkProposal, documents: readonly CorpusDocument[]): FrameworkRule[] {
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  return proposal.rules.map((rule) => ({
    ...rule,
    approval: "proposed",
    acceptedVariants: [...rule.acceptedVariants],
    rejectedVariants: [...rule.rejectedVariants],
    conditions: [...rule.conditions],
    exceptions: [...rule.exceptions],
    evidence: rule.evidence.map((evidence) => {
      const document = documentsById.get(evidence.documentId)!;
      return { ...evidence, documentStatus: document.status, effectiveDate: document.effectiveDate };
    }),
  }));
}

export function createFrameworkVersion(input: {
  id: string;
  scope: KnowledgeScope;
  direction: NdaDirection;
  createdAt: string;
  rules: readonly FrameworkRule[];
  existingVersions?: readonly FrameworkVersion[];
  basedOnVersionId?: string;
}): FrameworkVersion {
  const matching = (input.existingVersions ?? []).filter((item) => scopeKey(item.scope) === scopeKey(input.scope) && item.direction === input.direction);
  return {
    id: input.id,
    scope: { ...input.scope },
    direction: input.direction,
    version: Math.max(0, ...matching.map((item) => item.version)) + 1,
    status: "proposed",
    createdAt: input.createdAt,
    basedOnVersionId: input.basedOnVersionId,
    rules: input.rules.map(cloneRule),
  };
}

export function activateFrameworkVersion(versions: readonly FrameworkVersion[], targetId: string, activatedAt: string): FrameworkVersion[] {
  const target = versions.find((item) => item.id === targetId);
  if (!target) throw new Error(`Framework version not found: ${targetId}`);
  if (!target.rules.length || target.rules.some((rule) => rule.approval === "proposed")) {
    throw new Error("Framework cannot activate with unreviewed rules.");
  }
  const targetScope = scopeKey(target.scope);
  return versions.map((version) => {
    if (version.id === targetId) return { ...version, status: "active", activatedAt, rules: version.rules.map(cloneRule) };
    if (scopeKey(version.scope) === targetScope && version.direction === target.direction && version.status === "active") {
      return { ...version, status: "superseded", rules: version.rules.map(cloneRule) };
    }
    return { ...version, scope: { ...version.scope }, rules: version.rules.map(cloneRule) };
  });
}

