import { ArrowRight } from "@/components/icons";
import type { AnswerAction, FollowUpChip } from "@/lib/atlas/answer-view";

/** Three follow-up chips under the last chat answer. */
export function AnswerFollowUps({ chips, onAction }: { chips: FollowUpChip[]; onAction: (action: AnswerAction) => void }) {
  if (chips.length === 0) return null;
  return (
    <div className="ans-followups" role="group" aria-label="Suggested next steps">
      {chips.map((chip) => (
        <button key={chip.label} type="button" onClick={() => onAction(chip.action)}>
          {chip.label}
          <ArrowRight size={12} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** The next-step bar under a finished report: exports, then the moves an IC reader makes next. */
export function ReportNextSteps({
  steps,
  onAction,
  busy,
}: {
  steps: FollowUpChip[];
  onAction: (action: AnswerAction) => void;
  /** Label of a step that is running (an export), shown disabled. */
  busy?: string | null;
}) {
  return (
    <nav className="rpt-next" aria-label="Next steps">
      <p className="rpt-next__label">Next</p>
      <ul>
        {steps.map((step) => (
          <li key={step.label}>
            <button type="button" disabled={busy === step.label} onClick={() => onAction(step.action)}>
              {busy === step.label ? "Exporting…" : step.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
