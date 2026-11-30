import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PageHeader } from "@/components/Cards";
import { ArrowRight } from "@/components/icons";
import { formatReportDate } from "@/lib/atlas/answer-view";
import { PRODUCT_NAME } from "@/lib/product";
import { pageMetadata } from "@/lib/seo";
import { getSamples, sampleVerdict } from "./samples";

export const metadata: Metadata = pageMetadata({
  title: "Sample memos",
  description: `Finished ${PRODUCT_NAME} research memos, shown as frozen snapshots with every receipt intact: the verified quote, source and date behind each citation.`,
  path: "/samples",
});

export default function SamplesPage() {
  const samples = getSamples();

  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader
        eyebrow="Sample memos"
        title="Read the work before you run it."
        summary={`Finished ${PRODUCT_NAME} memos, unedited. Open any citation to see its receipt: the verified quote, the source and the date.`}
      />

      <ul className="kb-grid kb-grid--3 sample-grid">
        {samples.map((sample) => {
          const verdict = sampleVerdict(sample);
          return (
            <li key={sample.slug}>
              <Link href={`/samples/${sample.slug}` as Route} className="kb-tile sample-tile">
                <span className="kb-tile__title">{sample.subject}</span>
                {verdict ? <span className="kb-tile__summary">{verdict}</span> : null}
                <span className="kb-tile__foot">
                  <span className="kb-tile__go">
                    Read memo
                    <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <time className="kb-tile__meta" dateTime={new Date(sample.createdAt).toISOString()}>
                    {formatReportDate(sample.createdAt)}
                  </time>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="sample-note">
        Samples are frozen snapshots of finished runs. They do not update: figures, sources and judgments stand as of
        the run date. <Link href={"/method" as Route}>How a memo is built</Link>.
      </p>
    </div>
  );
}
