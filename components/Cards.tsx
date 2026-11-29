import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import type { Route } from "next";

interface CardProps {
  title: string;
  description?: string;
  href: string;
  tag?: string;
  meta?: string;
}

export function PageHeader({
  eyebrow,
  title,
  summary,
  className = "",
}: {
  eyebrow: string;
  title: string;
  summary: string;
  className?: string;
}) {
  return (
    <header className={`page-head ${className}`}>
      <h1>{title}</h1>
      <p className="lead">
        <strong>{eyebrow}.</strong> {summary}
      </p>
    </header>
  );
}

/** One knowledge base tile: an optional distinguishing tag, title and summary, the whole tile a link. */
export function ContentCard({ title, description, href, tag, meta }: CardProps) {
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
          {meta ? <span className="kb-tile__meta">{meta}</span> : null}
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
