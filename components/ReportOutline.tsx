"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown } from "@/components/icons";
import type { EvidenceStrength } from "@/lib/atlas/answer-view";
import { RECEIPT } from "@/lib/brand";

export interface OutlineItem {
  id: string;
  title: string;
  number: number;
  strength?: EvidenceStrength | null;
}

/** DOM id of a report section; stable across renders and reloads. */
export const sectionDomId = (id: string) => `sec-${id}`;

const pad = (n: number) => String(n).padStart(2, "0");

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

/** Tracks the section being read and how far through the report the reader is (0..1). */
export function useReportReading(frameRef: RefObject<HTMLElement | null>, ids: string[]) {
  const [state, setState] = useState<{ activeId: string | null; progress: number }>({ activeId: ids[0] ?? null, progress: 0 });
  const key = ids.join("|");

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const root = scrollParent(frame);
    const target: HTMLElement | Window = root ?? window;
    let raf = 0;

    const measure = () => {
      raf = 0;
      const viewTop = root ? root.getBoundingClientRect().top : 0;
      const viewHeight = root ? root.clientHeight : window.innerHeight;
      const rect = frame.getBoundingClientRect();
      const read = viewTop + viewHeight * 0.25 - rect.top;
      const progress = Math.min(1, Math.max(0, read / Math.max(1, rect.height - viewHeight * 0.5)));
      let activeId = key ? key.split("|")[0] : null;
      for (const id of key ? key.split("|") : []) {
        const el = document.getElementById(sectionDomId(id));
        if (el && el.getBoundingClientRect().top - viewTop <= viewHeight * 0.25) activeId = id;
      }
      setState((prev) => (prev.activeId === activeId && Math.abs(prev.progress - progress) < 0.005 ? prev : { activeId, progress }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [frameRef, key]);

  return state;
}

export function jumpToSection(id: string) {
  const el = document.getElementById(sectionDomId(id));
  if (!el) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  const heading = el.querySelector<HTMLElement>("h3");
  heading?.focus({ preventScroll: true });
}

interface OutlineProps {
  items: OutlineItem[];
  activeId: string | null;
  progress: number;
  collapsedCount: number;
  onJump: (id: string) => void;
  onSetAll: (collapsed: boolean) => void;
  onOpenSources?: () => void;
  sourceCount?: number;
}

function OutlineList({ items, activeId, onJump }: Pick<OutlineProps, "items" | "activeId" | "onJump">) {
  return (
    <ol className="rpt-outline__list">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${sectionDomId(item.id)}`}
            className={item.id === activeId ? "is-active" : undefined}
            aria-current={item.id === activeId ? "location" : undefined}
            onClick={(e) => {
              e.preventDefault();
              onJump(item.id);
            }}
          >
            <span className="rpt-outline__num">{pad(item.number)}</span>
            <span className="rpt-outline__title">{item.title}</span>
            {item.strength && (
              <span className={`rpt-outline__ev rpt-ev-dot--${item.strength.level}`} title={item.strength.reason} aria-hidden="true" />
            )}
          </a>
        </li>
      ))}
    </ol>
  );
}

function OutlineTools({ items, collapsedCount, onSetAll, onOpenSources, sourceCount }: OutlineProps) {
  const allCollapsed = collapsedCount >= items.length;
  return (
    <div className="rpt-outline__tools">
      <button type="button" onClick={() => onSetAll(!allCollapsed)}>
        {allCollapsed ? "Expand all" : "Collapse all"}
      </button>
      {onOpenSources && (
        <button type="button" onClick={onOpenSources}>
          {RECEIPT.title}{sourceCount ? ` (${sourceCount})` : ""}
        </button>
      )}
    </div>
  );
}

/** Desktop: a sticky rail beside the document column. */
export function ReportOutlineRail(props: OutlineProps) {
  return (
    <nav className="rpt-outline rpt-outline--rail" aria-label="Report outline">
      <p className="rpt-outline__head">
        Contents <span>{Math.round(props.progress * 100)}% read</span>
      </p>
      <div className="rpt-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${props.progress})` }} />
      </div>
      <OutlineList items={props.items} activeId={props.activeId} onJump={props.onJump} />
      <OutlineTools {...props} />
    </nav>
  );
}

/** Narrow screens: a sticky contents bar with a dropdown. */
export function ReportOutlineBar(props: OutlineProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = props.items.find((i) => i.id === props.activeId) ?? props.items[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!active) return null;
  return (
    <div className="rpt-bar" ref={ref}>
      <button type="button" className="rpt-bar__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="rpt-outline__num">{pad(active.number)}</span>
        <span className="rpt-bar__current">{active.title}</span>
        <span className="rpt-bar__count">of {props.items.length}</span>
        <ChevronDown size={14} className={open ? "rpt-bar__chev is-open" : "rpt-bar__chev"} />
      </button>
      <div className="rpt-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${props.progress})` }} />
      </div>
      {open && (
        <nav className="rpt-outline rpt-outline--menu" aria-label="Report outline">
          <OutlineList
            items={props.items}
            activeId={props.activeId}
            onJump={(id) => {
              setOpen(false);
              props.onJump(id);
            }}
          />
          <OutlineTools {...props} />
        </nav>
      )}
    </div>
  );
}
