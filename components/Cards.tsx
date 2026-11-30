import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import type { Route } from "next";
import type { AnyContent } from "@/lib/types";

interface CardProps {
  title: string;
  description?: string;
  href: string;
  tag?: string;
  meta?: string;
  /** Estimated reading time in minutes. */
  readMinutes?: number;
}

const WORDS_PER_MINUTE = 230;

/** Reading time from the words a reader actually sees: summary, sections and callouts. */
export function readMinutes(item: AnyContent) {
  const text = [
    item.summary,
    ...(item.articleSections ?? []).flatMap((section) => [section.title, ...section.body, section.callout ?? ""]),
  ].join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function readTimeLabel(minutes: number) {
  return `${minutes} min read`;
}

export function PageHeader({
  eyebrow,
  title,
  summary,
  className = "",
  issue,
}: {
  eyebrow: string;
  title: string;
  summary: string;
  className?: string;
  /** Knowledge base briefings: reading time above the title. */
  issue?: { readMinutes: number };
}) {
  return (
    <header className={`page-head ${className}`}>
      {issue ? (
        <p className="page-head__issue">
          <span>{readTimeLabel(issue.readMinutes)}</span>
        </p>
      ) : null}
      <h1>{title}</h1>
      <p className="lead">
        <strong>{eyebrow}.</strong> {summary}
      </p>
    </header>
  );
}

/** One knowledge base tile: an optional distinguishing tag, title and summary, the whole tile a link. */
export function ContentCard({ title, description, href, tag, meta, readMinutes: minutes }: CardProps) {
  return (
    <li>
      <Link href={href as Route} className="kb-tile">
        {tag ? <span className="kb-tile__type">{tag}</span> : null}
        <span className="kb-tile__title">{title}</span>
        {description ? <span className="kb-tile__summary">{description}</span> : null}
        <span className="kb-tile__foot">
          <span className="kb-tile__go">
            Open briefing
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </span>
          {meta || minutes ? (
            <span className="kb-tile__meta">
              {meta ? <span>{meta}</span> : null}
              {minutes ? <span>{readTimeLabel(minutes)}</span> : null}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

export function ContentIndex({
  children,
  columns = 3,
}: {
  children: React.ReactNode;
  columns?: 2 | 3;
}) {
  return <ul className={`kb-grid kb-grid--${columns}`}>{children}</ul>;
}
