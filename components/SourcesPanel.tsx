"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "@/components/icons";
import { citationCardData, type SourceGroup } from "@/lib/atlas/answer-view";
import { RECEIPT } from "@/lib/brand";

/** The Receipts panel: a report's sources by type, each with its verified quote and the sections that cite it. */
export function SourcesPanel({
  open,
  onClose,
  groups,
  onJump,
}: {
  open: boolean;
  onClose: () => void;
  groups: SourceGroup[];
  /** Scroll the report to a section by title. */
  onJump?: (sectionTitle: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <aside className="src-panel" role="dialog" aria-modal="false" aria-labelledby="src-panel-title">
      <header className="src-panel__head">
        <h2 id="src-panel-title">
          {RECEIPT.title} <span className="src-panel__count">{total}</span>
        </h2>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={`Close ${RECEIPT.plural}`} className="src-panel__close">
          <X size={16} />
        </button>
      </header>
      <div className="src-panel__body">
        {total === 0 && <p className="src-panel__empty">No {RECEIPT.plural} were recorded for this report.</p>}
        {groups.map((group) => (
          <section key={group.label} className="src-group" aria-label={group.label}>
            <h3 className="src-group__title">
              {group.label} <span>{group.items.length}</span>
            </h3>
            <ol className="src-group__list">
              {group.items.map(({ source, sections }) => {
                const card = citationCardData(source);
                return (
                  <li key={`${source.rank}-${source.url}`} className="src-item">
                    <span className="src-item__rank">{card.rank}</span>
                    <div className="src-item__main">
                      {card.url ? (
                        <a href={card.url} target="_blank" rel="noopener noreferrer" className="src-item__title">
                          {card.title}
                        </a>
                      ) : (
                        <span className="src-item__title">{card.title}</span>
                      )}
                      <p className="src-item__meta">{[card.domain, card.date].filter(Boolean).join(" · ")}</p>
                      {card.quoteKind === "verified" && card.quote && <p className="src-item__quote">{card.quote}</p>}
                      <p className="src-item__cited">
                        {sections.length === 0
                          ? "Read, not cited in the text"
                          : (
                            <>
                              Cited in{" "}
                              {sections.map((title, i) => (
                                <span key={title}>
                                  {i > 0 && ", "}
                                  {onJump ? (
                                    <button type="button" onClick={() => onJump(title)}>
                                      {title}
                                    </button>
                                  ) : (
                                    title
                                  )}
                                </span>
                              ))}
                            </>
                          )}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </aside>,
    document.body
  );
}
