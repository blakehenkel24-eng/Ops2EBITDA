import type { Metadata } from "next";
import { PageHeader } from "@/components/Cards";
import { AIPillarNav, SourceList } from "@/components/AIPillarNav";
import { guardrailPractices, sourceLinks } from "@/lib/aiForPE";

export const metadata: Metadata = {
  title: "AI Guardrails & Data Security for PE",
  description:
    "Practical AI guardrails for private equity workflows, enterprise licenses, retention settings, admin controls, sensitive uploads, transcripts, and legal provisions.",
};

export default function AIGuardrailsPage() {
  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader
        eyebrow="AI for PE Professionals"
        title="Enterprise AI is safe for deal work once the admin settings are right."
        summary="Rely on the provider's privacy and retention controls, set the admin settings, keep basic data hygiene, and cover AI use in your legal language."
      />

      <AIPillarNav />

      <section className="prose-row">
        <div className="split">
          <div>
            <h2>
              Enterprise AI is built for this. The firm just needs basic
              operating hygiene.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">The practical answer.</strong>{" "}
              Claude, ChatGPT, Gemini, Microsoft Copilot, and the other major
              enterprise AI platforms already have business privacy, security,
              retention, and data-use policies in place. If the firm is using an
              approved enterprise account, the baseline data-storage concern is
              manageable.
            </p>
            <p>
              The remaining work is straightforward: let IT own the admin
              settings, configure retention and history rules, avoid unnecessary
              personal information, clean transcripts before upload when needed,
              and make sure AI use is covered in policies, engagement letters,
              and vendor terms.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row">
        <div className="split">
          <div>
            <h2>
              Major enterprise AI providers already have retention and
              privacy controls in place.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">Admin procedure.</strong>{" "}
              A PE firm does not need to turn AI adoption into a legal project
              every time someone wants to use Claude or ChatGPT. It needs a
              named admin owner for each approved workspace and a simple
              settings register covering retention, chat history, data sharing,
              connector access, identity controls, audit logs, export rules, and
              deletion process.
            </p>
            <p>
              Once that is in place, the usage rules can be plain: use approved
              enterprise accounts, avoid uploading unnecessary PII, remove
              sensitive personal details from transcripts where possible, and
              keep human review on investment or client-ready outputs.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row grid gap-4 md:grid-cols-2">
        {guardrailPractices.map((practice) => (
          <article
            key={practice.title}
            className="rounded-xl border border-line bg-paper p-6"
          >
            <h2 className="text-2xl text-ink">
              {practice.title}
            </h2>
            <p className="mt-3 text-base leading-7 text-ink-2">
              {practice.body}
            </p>
          </article>
        ))}
      </section>

      <section className="prose-row">
        <div className="split">
          <div>
            <h2>
              Legal language should cover the obvious cases.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">Practical clause topics.</strong>{" "}
              This is not legal advice, but the practical checklist is
              straightforward. Engagement letters, NDAs, vendor agreements, and
              portfolio company policies can say that approved enterprise AI
              tools may be used to support analysis, drafting, summarization,
              and workflow automation, subject to confidentiality, retention,
              privacy, and human-review standards.
            </p>
            <p>
              That is usually enough for practical coverage: use approved tools,
              avoid unnecessary personal information, redact sensitive
              transcripts when appropriate, preserve confidentiality, and keep a
              human accountable for final work product.
            </p>
          </div>
        </div>
      </section>

      <SourceList
        sources={sourceLinks.filter((source) =>
          [
            "OpenAI business data privacy",
            "Claude Enterprise",
            "Anthropic data processor guidance",
            "Google Workspace Gemini Privacy Hub",
            "Microsoft 365 Copilot data security",
            "Intralinks DealCentre AI overview",
          ].includes(source.label),
        )}
      />
    </div>
  );
}
