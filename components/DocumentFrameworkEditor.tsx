"use client";

import { useMemo, useState } from "react";
import { Check, MessageSquare, ShieldCheck, X } from "@/components/icons";
import type { StudioFramework } from "./DocumentStudioSetup";
import {
  createEditableFramework,
  isFrameworkReviewComplete,
  materializeReviewedFramework,
  type FrameworkRuleReview,
  type ReviewedStudioFramework,
} from "@/lib/atlas/framework-editor";

type Props = {
  framework: StudioFramework;
  onActivate: (framework: ReviewedStudioFramework) => void;
};

const decisions: Array<{ value: FrameworkRuleReview; label: string; icon: typeof Check }> = [
  { value: "approved", label: "Approve", icon: Check },
  { value: "comment-only", label: "Comment only", icon: MessageSquare },
  { value: "rejected", label: "Reject", icon: X },
];

export function DocumentFrameworkEditor({ framework, onActivate }: Props) {
  const [draft, setDraft] = useState(() => createEditableFramework(framework));
  const reviewedCount = useMemo(() => draft.rules.filter((rule) => rule.reviewDecision).length, [draft.rules]);
  const complete = isFrameworkReviewComplete(draft);

  const updateRule = (index: number, patch: Partial<(typeof draft.rules)[number]>) => {
    setDraft((current) => ({
      ...current,
      rules: current.rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule),
    }));
  };

  return (
    <section className="studio-framework-review" aria-labelledby="framework-editor-heading">
      <div className="flex items-start gap-3">
        <ShieldCheck aria-hidden="true" size={20} />
        <div className="min-w-0 flex-1">
          <p className="document-studio__eyebrow">Framework review</p>
          <h2 id="framework-editor-heading">Review inferred house positions</h2>
          <p>{reviewedCount} of {draft.rules.length} rules reviewed. Every rule needs a decision before activation.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="studio-setup__guidance">
          <span>Framework name</span>
          <input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
        </label>
        <label className="studio-setup__guidance">
          <span>Framework summary</span>
          <textarea value={draft.summary} onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))} />
        </label>
      </div>

      <ol className="grid gap-4">
        {draft.rules.map((rule, index) => {
          const fieldId = `framework-rule-${index}`;
          return (
            <li key={`${rule.clause}-${index}`} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div><strong>{rule.clause}</strong><p className="text-sm text-slate-500">{Math.round(rule.confidence * 100)}% confidence · {rule.sourceIds.length} supporting source{rule.sourceIds.length === 1 ? "" : "s"}</p></div>
                <fieldset aria-label={`Decision for ${rule.clause}`} className="flex flex-wrap gap-2">
                  <legend className="sr-only">Review decision</legend>
                  {decisions.map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-pressed={rule.reviewDecision === value} className={rule.reviewDecision === value ? "document-studio__primary" : "document-studio__secondary"} onClick={() => updateRule(index, { reviewDecision: value })}><Icon aria-hidden="true" size={14} />{label}</button>)}
                </fieldset>
              </div>
              <div className="grid gap-3">
                <label className="studio-setup__guidance" htmlFor={`${fieldId}-position`}><span>House position</span><textarea id={`${fieldId}-position`} value={rule.position} onChange={(event) => updateRule(index, { position: event.target.value })} /></label>
                <label className="studio-setup__guidance" htmlFor={`${fieldId}-replacement`}><span>Replacement language</span><textarea id={`${fieldId}-replacement`} value={rule.replacement} onChange={(event) => updateRule(index, { replacement: event.target.value })} /></label>
                <label className="studio-setup__guidance" htmlFor={`${fieldId}-comment`}><span>Word comment</span><textarea id={`${fieldId}-comment`} value={rule.comment} onChange={(event) => updateRule(index, { comment: event.target.value })} /></label>
              </div>
            </li>
          );
        })}
      </ol>

      <button type="button" className="document-studio__primary" disabled={!complete || !draft.name.trim()} onClick={() => onActivate(materializeReviewedFramework(draft))}>
        <Check aria-hidden="true" size={16} /> Activate reviewed framework
      </button>
      {!complete && <p className="text-sm text-slate-500" role="status">Review {draft.rules.length - reviewedCount} remaining rule{draft.rules.length - reviewedCount === 1 ? "" : "s"} to activate.</p>}
    </section>
  );
}
