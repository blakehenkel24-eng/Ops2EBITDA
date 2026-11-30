"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { citationCardData, receiptHeading, type CitableSource } from "@/lib/atlas/answer-view";
import { RECEIPT } from "@/lib/brand";

const CARD_WIDTH = 320;
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 160;

type Placement = { top: number; left: number; above: boolean };

/**
 * One [n] citation, read as a receipt. Hover, focus or tap shows a card with the source's title,
 * domain, date, type and the grounded quote; the marker itself still opens the source.
 */
export function CitationRef({ source }: { source: CitableSource }) {
  const card = useMemo(() => citationCardData(source), [source]);
  const id = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointer = useRef<string>("mouse");
  const [placement, setPlacement] = useState<Placement | null>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const show = useCallback((delay = OPEN_DELAY_MS) => {
    clear();
    timer.current = setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const left = Math.min(Math.max(8, r.left + r.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - 8);
      const above = r.top > 280;
      setPlacement({ top: above ? r.top - 8 : r.bottom + 8, left: Math.max(8, left), above });
    }, delay);
  }, []);

  const hide = useCallback((delay = CLOSE_DELAY_MS) => {
    clear();
    timer.current = setTimeout(() => setPlacement(null), delay);
  }, []);

  const open = placement !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPlacement(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onPointer = (e: PointerEvent) => {
      if (!triggerRef.current?.contains(e.target as Node) && !(e.target as Element)?.closest?.(`[data-cite-card="${id}"]`)) close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open, id]);

  useEffect(() => clear, []);

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      pointer.current = e.pointerType;
    },
    onMouseEnter: () => show(),
    onMouseLeave: () => hide(),
    onFocus: () => show(0),
    onBlur: () => hide(),
    onClick: (e: React.MouseEvent) => {
      // First tap on a touch screen previews; the second follows the link.
      if (pointer.current === "touch" && !open) {
        e.preventDefault();
        show(0);
      }
    },
    "aria-describedby": open ? id : undefined,
  };

  const label = `${RECEIPT.label} ${card.rank}: ${card.title}`;

  return (
    <>
      {card.url ? (
        <a
          ref={(el) => {
            triggerRef.current = el;
          }}
          href={card.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className="cite-ref"
          {...handlers}
        >
          {card.rank}
        </a>
      ) : (
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          aria-label={label}
          className="cite-ref"
          {...handlers}
        >
          {card.rank}
        </button>
      )}
      {open &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            data-cite-card={id}
            className={`cite-card${placement.above ? " is-above" : ""}`}
            style={{ top: placement.top, left: placement.left, width: CARD_WIDTH }}
            onMouseEnter={() => clear()}
            onMouseLeave={() => hide()}
          >
            <p className={`cite-card__head${card.quoteKind === "verified" ? " is-verified" : ""}`}>{receiptHeading(card.quoteKind)}</p>
            <p className="cite-card__meta">
              <span className="cite-card__type">{card.typeLabel}</span>
              {card.domain && <span>{card.domain}</span>}
              {card.date && <span>{card.date}</span>}
            </p>
            <p className="cite-card__title">
              <span className="cite-card__rank">{card.rank}</span>
              {card.title}
            </p>
            {card.quote && (
              <>
                <blockquote className="cite-card__quote">{card.quote}</blockquote>
                <p className="cite-card__note">
                  {card.quoteKind === "verified"
                    ? "Verbatim from the source, matched by the fact check."
                    : "Search excerpt. Not checked against this claim."}
                </p>
              </>
            )}
            {card.url && (
              <a className="cite-card__open" href={card.url} target="_blank" rel="noopener noreferrer" tabIndex={-1}>
                Open source
              </a>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
