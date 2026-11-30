import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import { ContentCard, ContentIndex, PageHeader, readMinutes } from "@/components/Cards";
import { getPlaybooks } from "@/lib/content";

export default function PlaybooksPage() {
  const items = getPlaybooks();

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="Your needs"
        title="Value Creation Playbooks"
        summary="Universal PE operating levers with diagnostics, data needs, KPIs, EBITDA logic, common mistakes, and 100-day plans."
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
