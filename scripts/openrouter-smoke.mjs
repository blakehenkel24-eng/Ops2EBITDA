/**
 * One end-to-end OpenRouter request, to check the key and try a model by slug.
 *
 *   node --env-file=.env.local scripts/openrouter-smoke.mjs [model-slug] ["prompt"]
 *
 * Model slugs: https://openrouter.ai/models (default: OPENROUTER_MODEL, else a cheap DeepSeek Flash).
 * Uses the existing `openai` dependency pointed at OpenRouter; the app itself calls OpenRouter
 * through lib/atlas/llm.ts.
 */
import OpenAI from "openai";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error("OPENROUTER_API_KEY is not set. Create one at https://openrouter.ai/keys and add it to .env.local.");
  process.exit(1);
}

const model = process.argv[2] || process.env.OPENROUTER_MODEL || "deepseek/deepseek-v4.1-flash";
const prompt =
  process.argv[3] ||
  "In two sentences, why do private equity sponsors like route-based services businesses?";

const client = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey,
  timeout: 60_000,
  maxRetries: 1,
  defaultHeaders: { "X-OpenRouter-Title": "Bridge" },
});

const started = Date.now();
try {
  const completion = await client.chat.completions.create({
    model,
    messages: [{ role: "user", content: prompt }],
    max_tokens: 1000,
  });
  const choice = completion.choices[0];
  const text = choice?.message?.content?.trim();
  if (!text) {
    console.error(`No text returned (finish_reason: ${choice?.finish_reason ?? "unknown"}). A reasoning model may have spent the token budget thinking.`);
    process.exit(1);
  }
  const usage = completion.usage ?? {};
  console.log(text);
  console.log(
    `\n${completion.model} · ${((Date.now() - started) / 1000).toFixed(1)}s · ` +
      `${usage.prompt_tokens ?? "?"} in / ${usage.completion_tokens ?? "?"} out tokens` +
      (usage.cost != null ? ` · $${Number(usage.cost).toFixed(6)}` : "")
  );
} catch (error) {
  if (error instanceof OpenAI.APIError) {
    // 401 bad key, 402 out of credits, 404 unknown model slug, 429 rate limited, 5xx provider error.
    console.error(`OpenRouter error ${error.status ?? ""}: ${error.message}`);
  } else {
    console.error(`Request failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exit(1);
}
