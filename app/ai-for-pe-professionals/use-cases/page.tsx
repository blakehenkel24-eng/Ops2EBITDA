import type { Metadata } from "next";
import { PageHeader } from "@/components/Cards";
import { AIPillarNav, SourceList } from "@/components/AIPillarNav";
import { sourceLinks, useCases } from "@/lib/aiForPE";

export const metadata: Metadata = {
  title: "Top AI Use Cases for PE Professionals",
  description:
    "Practical AI use cases for private equity investment teams, operating partners, portfolio teams, and diligence consultants.",
};

export default function AIUseCasesPage() {
  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader
        eyebrow="AI for PE Professionals"
        title="Top use-case themes."
        summary="Where AI is actually useful for PE professionals today: compressing diligence, improving judgment support, turning portfolio reporting into signal, and reusing firm knowledge."
      />

      <AIPillarNav />

      <section className="prose-row">
        <div className="split">
          <div>
            <h2>
              The value is one click above the task, not buried inside a single
              task.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">The real pattern.</strong>{" "}
              The best use cases are not random prompts. They sit one level
              above the repetitive work: diligence compression, IC pressure
              testing, portfolio signal detection, value creation planning,
              market mapping, and firm knowledge reuse.
            </p>
            <p>
              AI creates leverage when the professional already has judgment and
              process. The model reads, compares, drafts, structures, and
              pressure-tests. The PE professional decides what deserves
              conviction.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row grid gap-4">
        {useCases.map((useCase) => (
          <article
            key={useCase.title}
            className="rounded-xl border border-line bg-paper p-8"
          >
            <div className="grid gap-5 lg:grid-cols-[0.72fr_1.28fr]">
              <div>
                <h2 className="text-2xl text-ink">{useCase.title}</h2>
                <p className="mt-2 font-mono-label text-accent">{useCase.stakeholder}</p>
                <p className="mt-4 text-base leading-7 text-ink-2">
                  {useCase.take}
                </p>
              </div>
              <div className="grid gap-4 text-base leading-7 text-ink-2 md:grid-cols-2">
                <div>
                  <p className="font-mono-label text-stone">Inputs</p>
                  <p className="mt-2">{useCase.inputs}</p>
                </div>
                <div>
                  <p className="font-mono-label text-stone">Workflow</p>
                  <p className="mt-2">{useCase.workflow}</p>
                </div>
                <div>
                  <p className="font-mono-label text-stone">Where it pays</p>
                  <p className="mt-2">{useCase.payoff}</p>
                </div>
                <div className="md:col-span-2">
                  <p className="font-mono-label text-stone">Sub-use cases</p>
                  <ul className="mt-2 grid gap-2 md:grid-cols-2">
                    {useCase.examples.map((example) => (
                      <li key={example} className="border-t border-line/80 pt-2">
                        {example}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>

      <SourceList
        sources={sourceLinks.filter((source) =>
          [
            "McKinsey: Gen AI for outside-in diligence",
            "McKinsey: Gen AI in private markets",
            "McKinsey: 2026 private equity report",
            "BCG: Inside the AI-first PE firm",
            "Bain: Generative AI in M&A",
            "Bain: Generative AI in Private Equity",
            "PwC: GenAI for PE investment teams",
          ].includes(source.label),
        )}
      />
    </div>
  );
}
