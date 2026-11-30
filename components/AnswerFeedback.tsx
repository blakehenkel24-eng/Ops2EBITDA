"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "@/components/icons";
import { FEEDBACK_REASONS, type AnswerFeedback as Feedback } from "@/lib/atlas/answer-view";
import { PRODUCT_NAME } from "@/lib/product";

export interface FeedbackContext {
  kind: "chat" | "report";
  mode?: "market" | "company";
  subject?: string;
  /** The opening of the answer, so a flagged row can be found again. */
  excerpt?: string;
}

/** Store feedback; failures are quiet because the reader has already moved on. */
async function postFeedback(feedback: Feedback, context: FeedbackContext): Promise<boolean> {
  try {
    const res = await fetch("/api/atlas/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...feedback, ...context }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Thumbs, then reason chips on a thumbs-down. Hands feedback to onFeedback, or posts it to /api/atlas/feedback. */
export function AnswerFeedbackBar({
  context,
  onFeedback,
}: {
  context: FeedbackContext;
  onFeedback?: (feedback: Feedback) => void;
}) {
  const [verdict, setVerdict] = useState<"up" | "down" | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  // The parent stores feedback when it passes onFeedback (it knows the run id); otherwise post here.
  const submit = async (feedback: Feedback) => {
    if (onFeedback) {
      onFeedback(feedback);
      setStatus("sent");
      return;
    }
    setStatus("sending");
    setStatus((await postFeedback(feedback, context)) ? "sent" : "error");
  };

  const toggle = (id: string) => setReasons((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  if (status === "sent") {
    return (
      <span className="ans-feedback__done" role="status">
        {verdict === "up" ? "Noted." : "Thanks. Flagged for review."}
      </span>
    );
  }

  return (
    <div className="ans-feedback">
      <div className="ans-feedback__thumbs">
        <button
          type="button"
          aria-label="Useful"
          title="Useful"
          aria-pressed={verdict === "up"}
          disabled={status === "sending"}
          onClick={() => {
            setVerdict("up");
            void submit({ verdict: "up", reasons: [] });
          }}
        >
          <ThumbsUp size={14} />
        </button>
        <button
          type="button"
          aria-label="Not useful"
          title="Not useful"
          aria-pressed={verdict === "down"}
          aria-expanded={verdict === "down"}
          onClick={() => setVerdict((v) => (v === "down" ? null : "down"))}
        >
          <ThumbsDown size={14} />
        </button>
      </div>
      {verdict === "down" && (
        <form
          className="ans-feedback__form"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = note.trim();
            void submit({ verdict: "down", reasons, ...(trimmed ? { note: trimmed } : {}) });
          }}
        >
          <p className="ans-feedback__prompt">What was off?</p>
          <div className="ans-feedback__chips" role="group" aria-label="Reasons">
            {FEEDBACK_REASONS.map((r) => (
              <button key={r.id} type="button" aria-pressed={reasons.includes(r.id)} onClick={() => toggle(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
          {reasons.includes("other") && (
            <label className="ans-feedback__note">
              <span className="sr-only">What should {PRODUCT_NAME} have done</span>
              <input
                type="text"
                value={note}
                maxLength={1000}
                placeholder="What should it have said or done?"
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          <div className="ans-feedback__send">
            <button type="submit" disabled={status === "sending" || (reasons.length === 0 && !note.trim())}>
              {status === "sending" ? "Sending…" : "Send feedback"}
            </button>
          </div>
        </form>
      )}
      {status === "error" && (
        <span className="ans-feedback__error" role="status">
          Could not send feedback. Try again in a moment.
        </span>
      )}
    </div>
  );
}
