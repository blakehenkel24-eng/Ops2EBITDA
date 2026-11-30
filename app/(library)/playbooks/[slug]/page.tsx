import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import { PageHeader, readMinutes } from "@/components/Cards";
import { PlaybookDetail } from "@/components/DetailViews";
import { getBySlug, getPlaybooks } from "@/lib/content";

export function generateStaticParams() {
  return getPlaybooks().map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getBySlug(getPlaybooks(), slug);
  if (!item) return {};
  return pageMetadata({
    title: item.title,
    description: item.summary,
    path: `/playbooks/${slug}`,
    image: `/api/og/briefing?collection=playbooks&slug=${encodeURIComponent(slug)}`,
  });
}

export default async function PlaybookPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const items = getPlaybooks();
  const item = getBySlug(items, slug);

  if (!item) {
    notFound();
  }

  return (
    <div className="wrap">
      <PageHeader
        eyebrow={item.category}
        title={item.title}
        summary={item.summary}
        issue={{ readMinutes: readMinutes(item) }}
      />
      <PlaybookDetail item={item} />
    </div>
  );
}
