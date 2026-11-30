import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import { ContentCard, ContentIndex, PageHeader, readMinutes } from "@/components/Cards";
import { getIndustries } from "@/lib/content";

export default function IndustriesPage() {
  const items = getIndustries();

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="Your industries"
        title="Industry Intelligence"
        summary="Industry profiles written from a PE operations lens: business model, cost structure, diligence, levers, risks, AI opportunities, and exit readiness."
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
