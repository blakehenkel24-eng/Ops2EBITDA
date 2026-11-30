import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import { ContentCard, ContentIndex, PageHeader, readMinutes } from "@/components/Cards";
import { getFundamentals } from "@/lib/content";

export default function FundamentalsPage() {
  const items = getFundamentals();

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="Foundation briefings"
        title="PE Fundamentals"
        summary="Core concepts that explain how private equity firms buy, improve, monitor, and exit companies."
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
