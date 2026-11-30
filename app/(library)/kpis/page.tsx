import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import { ContentCard, ContentIndex, PageHeader, readMinutes } from "@/components/Cards";
import { getKpis } from "@/lib/content";

export default function KpisPage() {
  const items = getKpis();

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="Measurement reference"
        title="KPI Library"
        summary="A PE-focused KPI reference organized across sales, marketing, SaaS, procurement, finance, and operations."
      />
      <div className="pb-[var(--section-gap-s)]">
        <ContentIndex>
          {items.map((item) => (
            <ContentCard
              key={item.slug}
              title={item.title}
              description={item.summary}
              href={hrefFor(item)}
              tag={tagFor(item)}
              meta={metaFor(item)}
              readMinutes={readMinutes(item)}
            />
          ))}
        </ContentIndex>
      </div>
    </div>
  );
}
