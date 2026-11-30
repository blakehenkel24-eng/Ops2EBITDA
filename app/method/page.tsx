import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PageHeader } from "@/components/Cards";
import { JUDGMENT_SECTIONS } from "@/lib/atlas/prompts";
import { BRAND_ONLINESS, RECEIPT } from "@/lib/brand";
import { PRODUCT_CHAT_PATH, PRODUCT_NAME } from "@/lib/product";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: `Method: how a ${PRODUCT_NAME} memo is built`,
  description: `How ${PRODUCT_NAME} builds a PE research memo: search plan, sources, a fact ledger grounded in verbatim quotes, gap fill, the operating library, judgment and ${RECEIPT.plural}. What is verified, what is inferred, which models run it and how data is handled.`,
  path: "/method",
});

const STEPS: { title: string; body: string }[] = [
  {
    title: "Plan",
    body: "The subject becomes a set of targeted searches: market size and growth, segments, competitors, deals and sponsors, margins, risks. Each run plans its own queries for its own subject.",
  },
  {
    title: "Sources",
    body: "The searches run across the open web, SEC EDGAR full-text filings and structured public data: SEC XBRL financials for public comps and Census business counts by size band. For structured data the model only picks the industry code and tickers; every figure and chart built from it is computed in code. The best pages are read in full, scanned PDFs through OCR, and every source is ranked.",
  },
  {
    title: "Fact ledger",
    body: "A model reads the top sources and files each fact as a claim, a figure, a period and the exact sentence that states it. Code then checks that the sentence appears verbatim in the source text. Facts that fail the check are dropped. What survives is the fact ledger the memo is written from.",
  },
  {
    title: "Gap fill",
    body: "Sections the ledger leaves thin get one more round of targeted searches, with new sources read, ranked and checked the same way before any writing starts.",
  },
  {
    title: "Operating library",
    body: "A curated set of PE operating books, split into passages and indexed with embeddings, is searched for the playbooks that fit the subject. It shapes the operating view and the value creation levers. It is never cited as evidence for a market fact.",
  },
  {
    title: "Judgment",
    body: "The investment view is written first, by the judgment model, from the ledger and the library. The evidence sections follow, briefed with that view so the memo argues one position instead of listing facts.",
  },
  {
    title: RECEIPT.title,
    body: "Every citation points to a ranked source. Open it and you see the receipt: the verified quote from the ledger, the source and its date. Each section is graded on how many distinct sources and filings stand behind it, and the closing Source Notes say what the evidence can support and what is missing.",
  },
];

const listFormat = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });

export default function MethodPage() {
  const marketJudgment = listFormat.format(JUDGMENT_SECTIONS.market);
  const companyJudgment = listFormat.format(JUDGMENT_SECTIONS.company.filter((s) => !JUDGMENT_SECTIONS.market.includes(s)));

  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader eyebrow="Method" title={`How a ${PRODUCT_NAME} memo is built.`} summary={BRAND_ONLINESS} />

      <section className="prose-row">
        <div className="split">
          <h2>Seven steps, the same every run.</h2>
          <ol className="method-steps">
            {STEPS.map((step) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="prose-row">
        <div className="split">
          <h2>What is verified, and what is a view.</h2>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">Verified.</strong> A fact in the ledger has a quote that appears
              word for word in the source it cites. That proves the source says it. It does not prove the source is
              right, which is why each receipt shows where the number came from and when.
            </p>
            <p>
              <strong className="font-medium text-ink">Computed.</strong> Figures and charts built from SEC XBRL and
              Census data are calculated in code from the filed numbers, not written by a model.
            </p>
            <p>
              <strong className="font-medium text-ink">Inferred.</strong> The judgment sections are the memo&apos;s
              view, reasoned from the evidence: {marketJudgment} in a market memo, plus {companyJudgment} in a company
              memo. Read them as a sponsor&apos;s argument, not as reported fact. Where a lever is sized without a
              sourced figure, it is marked illustrative.
            </p>
            <p>
              <strong className="font-medium text-ink">Not covered.</strong> {PRODUCT_NAME} works from public sources.
              It has no management data, no paid databases and no expert calls, and it does not replace a quality of
              earnings review or commercial diligence.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row">
        <div className="split">
          <h2>Models change. The method doesn&apos;t.</h2>
          <div className="prose">
            <p>
              {PRODUCT_NAME} runs on low-cost open models served through OpenRouter. Today that is DeepSeek V4.1 Flash
              for the bulk work (planning searches, extracting facts, writing the evidence sections) and GLM 5.3 for
              the judgment sections.
            </p>
            <p>
              The quality comes from the steps around the model: ranked sources, a ledger checked against the source
              text, and a receipt behind every citation. When a better or cheaper model arrives, it slots into the same
              steps and the same checks.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row">
        <div className="split">
          <h2>How your data is handled.</h2>
          <div className="prose">
            <p>
              Ops2EBITDA does not train models on your prompts. To write a memo, your question and the source text are
              sent to the model provider through OpenRouter.
            </p>
            <p>
              Finished reports are stored so a run can be resumed if you leave the page, and reopened later from your
              history.
            </p>
          </div>
        </div>
      </section>

      <div className="next-band">
        <p>See the method in a finished memo, receipts included.</p>
        <div className="actions">
          <Link href={"/samples" as Route} className="btn btn--primary">
            Read sample memos
          </Link>
          <Link href={PRODUCT_CHAT_PATH as Route} className="btn btn--ghost">
            Open {PRODUCT_NAME}
          </Link>
        </div>
      </div>
    </div>
  );
}
