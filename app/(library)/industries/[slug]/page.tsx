import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import { PageHeader, readMinutes } from "@/components/Cards";
import { IndustryDetail } from "@/components/DetailViews";
import { getBySlug, getIndustries } from "@/lib/content";

export function generateStaticParams() {
  return getIndustries().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getBySlug(getIndustries(), slug);
  if (!item) return {};
  return pageMetadata({
    title: item.title,
    description: item.summary,
    path: `/industries/${slug}`,
    image: `/api/og/briefing?collection=industries&slug=${encodeURIComponent(slug)}`,
  });
}

export default async function IndustryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const items = getIndustries();
  const item = getBySlug(items, slug);

  if (!item) {
    notFound();
  }

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="Industry Profile"
        title={item.title}
        summary={item.summary}
        issue={{ readMinutes: readMinutes(item) }}
      />
      <IndustryDetail item={item} />
    </div>
  );
}
