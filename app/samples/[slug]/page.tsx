import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { AtlasChatMessage } from "@/components/AtlasChatMessage";
import { ArrowLeft } from "@/components/icons";
import { PRODUCT_NAME } from "@/lib/product";
import { pageMetadata } from "@/lib/seo";
import { getSample, getSamples, sampleReportMeta, sampleSources, sampleVerdict } from "../samples";

export function generateStaticParams() {
  return getSamples().map((sample) => ({ slug: sample.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const sample = getSample(slug);
  if (!sample) return {};
  return pageMetadata({
    title: `${sample.subject}: sample ${PRODUCT_NAME} memo`,
    description: sampleVerdict(sample) ?? `A finished ${PRODUCT_NAME} ${sample.mode} memo on ${sample.subject}, with receipts.`,
    path: `/samples/${sample.slug}`,
  });
}

export default async function SamplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sample = getSample(slug);
  if (!sample) notFound();

  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <div className="sample-head">
        <Link href={"/samples" as Route} className="sample-head__back">
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          All sample memos
        </Link>
        <p className="sample-head__note">
          A frozen snapshot of a finished run, shown as {PRODUCT_NAME} delivered it. Figures and sources stand as of the
          run date. Hover or tap a citation to read its receipt.
        </p>
      </div>

      <div className="sample-memo">
        <AtlasChatMessage
          role="assistant"
          content={sample.report}
          sources={sampleSources(sample)}
          reportMeta={sampleReportMeta(sample)}
          isLast={false}
        />
      </div>
    </div>
  );
}
