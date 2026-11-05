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

function ArticlePage({ item }: { item: AnyContent }) {
  const sections = item.articleSections?.length ? item.articleSections : fallbackSections(item);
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
            {section.callout ? (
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
