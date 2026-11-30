import { MermaidDiagram } from "@/components/MermaidDiagram";
import { slugify } from "@/lib/format";
import type {
  AnyContent,
  ArticleSection,
  Fundamental,
  Industry,
  Kpi,
  Playbook,
} from "@/lib/types";

function fallbackSections(item: AnyContent): ArticleSection[] {
  return [
    {
      title: "Operator's View",
      body: [
        `${item.title} should be understood as an operating system topic, not as a vocabulary item. The useful question is not "what is it?" but how it changes the way a sponsor underwrites value, assigns ownership, measures progress, and prepares a company for the next buyer.`,
        "A strong PE knowledge base should connect the topic to management behavior, data quality, operational cadence, and enterprise value logic. That is the standard this page is designed around.",
      ],
    },
  ];
}

const PULL_QUOTE_MAX_CHARS = 240;

/**
 * The operator pull-quote: the first section callout short enough to set large. Callouts are the
 * briefing's own authored lines, so nothing is invented; the chosen one is not repeated in place.
 */
export function pullQuoteOf(sections: ArticleSection[]): { text: string; sectionIndex: number } | null {
  const index = sections.findIndex((s) => s.callout && s.callout.trim().length <= PULL_QUOTE_MAX_CHARS);
  return index === -1 ? null : { text: sections[index].callout!.trim(), sectionIndex: index };
}

function ArticlePage({ item }: { item: AnyContent }) {
  const sections = item.articleSections?.length ? item.articleSections : fallbackSections(item);
  const pullQuote = pullQuoteOf(sections);
  const diagrams = item.diagrams ?? [];
  const chapterId = (title: string, index: number) => `${slugify(title)}-${index + 1}`;

  return (
    <article className="reader">
      <nav className="reader__rail" aria-label="On this page">
        <h2>On this page</h2>
        <ol className="reader__toc">
          {sections.map((section, index) => (
            <li key={`${section.title}-${index}`}>
              <a href={`#${chapterId(section.title, index)}`}>{section.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="reader__body">
        {pullQuote ? (
          <figure className="pull-quote">
            <blockquote>
              <p>{pullQuote.text}</p>
            </blockquote>
            <figcaption>Operator&apos;s view · {sections[pullQuote.sectionIndex].title}</figcaption>
          </figure>
        ) : null}
        {sections.map((section, index) => (
          <section
            key={`${section.title}-${index}`}
            id={chapterId(section.title, index)}
            className="chapter knowledge-article"
          >
            <h2>{section.title}</h2>
            <div className="chapter__body">
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            {section.callout && index !== pullQuote?.sectionIndex ? (
              <p className="chapter__callout">{section.callout}</p>
            ) : null}
          </section>
        ))}

        {diagrams.length > 0 && (
          <div className="reader__diagrams">
            {diagrams.map((diagram) => (
              <MermaidDiagram
                key={diagram.title}
                chart={diagram.chart}
                title={diagram.title}
                description={diagram.description}
              />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export function FundamentalDetail({ item }: { item: Fundamental }) {
  return <ArticlePage item={item} />;
}

export function PlaybookDetail({ item }: { item: Playbook }) {
  return <ArticlePage item={item} />;
}

export function IndustryDetail({ item }: { item: Industry }) {
  return <ArticlePage item={item} />;
}

export function KpiDetail({ item }: { item: Kpi }) {
  return <ArticlePage item={item} />;
}
