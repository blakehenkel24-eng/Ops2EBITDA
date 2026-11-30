import {
  bodyStep,
  contextStep,
  draftStep,
  enrichStep,
  factStep,
  failStep,
  finishStep,
  gapStep,
  gatherStep,
  judgmentStep,
  planStep,
  singleWriterStep,
  type ResearchRunInput,
} from "../research-run-steps";

/**
 * Durable Bridge report. Orchestration only: every stage is a step that publishes its own
 * progress, so the run survives the browser leaving, a function timeout, or a deploy.
 * No overall time cap; each step bounds its own work.
 */
export async function researchRunWorkflow(input: ResearchRunInput) {
  "use workflow";

  try {
    const { queries, split } = await planStep(input);
    const gathered = await gatherStep(input, queries);
    const ranked = await enrichStep(input, gathered.sources);
    const facts = await factStep(input, ranked);
    const evidence = await gapStep(input, ranked, facts, queries);
    const ctx = await contextStep(input, evidence.sources, evidence.facts, gathered.exhibits);

    if (!split) {
      const single = await singleWriterStep(input, ctx);
      await finishStep(input, [single.text], single.error ? [single.error] : [], false);
      return { status: "done" as const };
    }

    const judgment = await judgmentStep(input, ctx);
    const finished: { index: number; text: string; error?: string }[] = [];
    // Groups run in parallel; each publishes the memo so far the moment it lands.
    await Promise.all(
      ctx.groups.map(async (_sections, index) => {
        const body = await bodyStep(input, ctx, judgment, index);
        finished.push({ index, ...body });
        await draftStep(input, judgment, finished.map(({ index: i, text }) => ({ index: i, text })), ctx.groups.length);
      })
    );
    const ordered = [...finished].sort((a, b) => a.index - b.index);
    await finishStep(
      input,
      [judgment, ...ordered.map((b) => b.text)],
      ordered.flatMap((b) => (b.error ? [b.error] : [])),
      true
    );
    return { status: "done" as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await failStep(input, message);
    return { status: "failed" as const, error: message };
  }
}
