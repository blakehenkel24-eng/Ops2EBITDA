import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import { PageHeader, readMinutes } from "@/components/Cards";
import { KpiDetail } from "@/components/DetailViews";
import { getBySlug, getKpis } from "@/lib/content";

export function generateStaticParams() {
  return getKpis().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getBySlug(getKpis(), slug);
  if (!item) return {};
  return pageMetadata({
    title: item.title,
    description: item.summary,
    path: `/kpis/${slug}`,
    image: `/api/og/briefing?collection=kpis&slug=${encodeURIComponent(slug)}`,
  });
}

export default async function KpiPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const items = getKpis();
  const item = getBySlug(items, slug);

  if (!item) {
    notFound();
  }

  return (
    <div className="wrap">
      <PageHeader
        eyebrow={item.function}
        title={item.title}
        summary={item.summary}
        issue={{ readMinutes: readMinutes(item) }}
      />
      <KpiDetail item={item} />
    </div>
  );
}
