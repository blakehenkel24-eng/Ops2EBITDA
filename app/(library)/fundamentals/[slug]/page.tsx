import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import { FundamentalDetail } from "@/components/DetailViews";
import { PageHeader, readMinutes } from "@/components/Cards";
import { getBySlug, getFundamentals } from "@/lib/content";

export function generateStaticParams() {
  return getFundamentals().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getBySlug(getFundamentals(), slug);
  if (!item) return {};
  return pageMetadata({
    title: item.title,
    description: item.summary,
    path: `/fundamentals/${slug}`,
    image: `/api/og/briefing?collection=fundamentals&slug=${encodeURIComponent(slug)}`,
  });
}

export default async function FundamentalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const items = getFundamentals();
  const item = getBySlug(items, slug);

  if (!item) {
    notFound();
  }

  return (
    <div className="wrap">
      <PageHeader
        eyebrow="PE Fundamental"
        title={item.title}
        summary={item.summary}
        issue={{ readMinutes: readMinutes(item) }}
      />
      <FundamentalDetail item={item} />
    </div>
  );
}
