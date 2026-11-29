import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import type { Metadata } from "next";
import { PageHeader } from "@/components/Cards";
import { AIPillarNav } from "@/components/AIPillarNav";
import { differences, projectExample, skillExamples } from "@/lib/aiForPE";

export const metadata: Metadata = {
  title: "AI for PE Professionals",
  description:
    "A practical starting point for AI projects, AI skills, skill.md files, and AI workflows for private equity professionals.",
};

export default function AIForPEProfessionalsPage() {
  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader
        eyebrow="AI for PE Professionals"
        title="Start here."
        summary="A practical orientation to custom AI projects, AI skills, and why reusable AI workflows matter for private equity work."
      />

      <AIPillarNav />

      <section className="prose-row">
        <div className="split">
          <div>
            <h2>
              The best AI workflows combine context, instructions, examples,
              and a repeatable output standard.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">Working mental model.</strong>{" "}
              A blank chat is useful for quick work. It is less useful when the
              task repeats across deals, portfolio companies, board cycles, and
              diligence workstreams. That is where projects and reusable
              instructions matter.
            </p>
            <p>
              The goal is not to make AI sound impressive. The goal is to make a
              recurring professional workflow easier to run: same inputs, same
              standards, better first draft, faster review cycle.
            </p>
          </div>
        </div>
      </section>

      <section id="ai-projects" className="prose-row scroll-mt-24">
        <div className="split">
          <div>
            <h2>
              An AI project is like a reusable work folder.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">AI projects.</strong>{" "}
              Instead of opening a blank chat every time, you create a project
              for one kind of work. The project holds the source documents, the
              instructions, the examples, and the output format. Each new chat
              inside that project starts with the same operating context.
            </p>
            <div className="grid gap-3">
              {projectExample.map((example) => (
                <div
                  key={example.label}
                  className="rounded-xl border border-line bg-paper p-6"
                >
                  <p className="font-mono-label text-stone">{example.label}</p>
                  <p className="mt-3">{example.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="skills" className="prose-row scroll-mt-24">
        <div className="split">
          <div>
            <h2>
              An AI skill is like a reusable checklist.
            </h2>
          </div>
          <div className="prose">
            <p>
              <strong className="font-medium text-ink">AI skills.</strong>{" "}
              An AI skill tells the model how to do one specific task. Think of
              it like a short operating procedure: when this task appears, follow
              these steps, ask for these inputs, avoid these mistakes, and format
              the answer this way.
            </p>
            <p>
              In Claude-style workflows, that skill is often represented by a
              markdown file called <code>skill.md</code>. The name matters
              because it is the artifact the tool can read, reuse, and load when
              the workflow calls for it.
            </p>
          </div>
        </div>
      </section>

      <section className="prose-row">
        <h2>
          Chat, project, and AI skill are not the same thing.
        </h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {differences.map((row) => (
            <article
              key={row.item}
              className="grid gap-3 py-5 md:grid-cols-[14rem_1fr_1fr]"
            >
              <h3 className="text-xl text-ink">{row.item}</h3>
              <p className="text-base leading-7 text-ink-2">
                {row.simpleMeaning}
              </p>
              <p className="text-base leading-7 text-ink-2">
                {row.example}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="prose-row">
        <h2>
          Examples of AI skills a PE professional might use.
        </h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {skillExamples.map((skill) => (
            <article
              key={skill.name}
              className="rounded-xl border border-line bg-paper p-6"
            >
              <h3 className="text-xl text-ink">
                {skill.name}
              </h3>
              <p className="mt-3 text-base leading-7 text-ink-2">
                {skill.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="next-band" aria-label="Next">
        <p>
          <strong className="font-medium">Next. </strong>
          Once the terms are clear, the next question is where PE
          professionals are actually using AI today.
        </p>
        <Link href="/ai-for-pe-professionals/use-cases" className="btn btn--primary">
          Top use cases
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
