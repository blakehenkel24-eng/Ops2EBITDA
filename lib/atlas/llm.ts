import { createOpenAI } from "@ai-sdk/openai";
import { PRODUCT_NAME } from "@/lib/product";

type AtlasChatMessage = {
  role: string;
  content: string;
};

export type AtlasReasoningEffort = "off" | "minimal" | "low" | "medium" | "high";

type AtlasTextOptions = {
  system: string;
  messages: AtlasChatMessage[];
  temperature: number;
  maxOutputTokens: number;
  model?: string;
  signal?: AbortSignal;
  jsonMode?: boolean;
  /** How much the model may think before answering. Falls back to OPENROUTER_REASONING_EFFORT, then provider default. */
  reasoningEffort?: AtlasReasoningEffort;
};

/**
 * Reasoning for short JSON utility calls (planning, extraction, gap queries). DeepSeek's "minimal"
 * still spends 700+ thinking tokens and can exhaust the output cap, returning empty text, so the
 * default is off. Override with ATLAS_UTILITY_REASONING.
 */
export function utilityReasoning(): AtlasReasoningEffort {
  return (process.env.ATLAS_UTILITY_REASONING as AtlasReasoningEffort) || "off";
}

/**
 * Chat replies answer a person who is waiting. Reasoning models spend 5-15s thinking before the
 * first visible word, so chat runs with reasoning off unless ATLAS_CHAT_REASONING says otherwise.
 */
export function chatReasoning(): AtlasReasoningEffort {
  const level = process.env.ATLAS_CHAT_REASONING;
  return level && REASONING_EFFORTS.includes(level) ? (level as AtlasReasoningEffort) : "off";
}

/** Optional faster model for chat replies; undefined keeps OPENROUTER_MODEL. */
export function chatModel(): string | undefined {
  return process.env.ATLAS_CHAT_MODEL || undefined;
}

export const TRUNCATION_NOTICE =
  "\n\n*This response hit the model's output limit and was cut off. Re-run it, or raise ATLAS_REPORT_MAX_TOKENS.*";

const MIN_RETRY_TOKENS = 128;
const RETRY_TOKEN_BUFFER = 80;

export function getAtlasProvider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is required");
  }

  return createOpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
  });
}

export function getAtlasModel() {
  const provider = getAtlasProvider();
  const modelId = process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat";
  // .chat() forces Chat Completions API — OpenRouter doesn't support the Responses API
  return provider.chat(modelId);
}

export async function generateAtlasText({
  system,
  messages,
  temperature,
  maxOutputTokens,
  model,
  signal,
  jsonMode,
  reasoningEffort,
}: AtlasTextOptions) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is required");
  }

  let requestedTokens = maxOutputTokens;
  let lastProviderMessage = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { response, body } = await requestOpenRouterText({
      apiKey,
      system,
      messages,
      temperature,
      maxOutputTokens: requestedTokens,
      model,
      signal,
      jsonMode,
      reasoningEffort,
    });

    if (response.ok) {
      const choice = body?.choices?.[0];
      const text = extractTextContent(choice?.message?.content);
      if (!text && choice?.finish_reason === "length") {
        console.warn(`[atlas] ${model || "default model"} hit max_tokens (${requestedTokens}) before writing any text`);
      }
      return text;
    }

    const providerMessage = body?.error?.message || `OpenRouter returned ${response.status}`;
    lastProviderMessage = providerMessage;
    const retryTokens = getRetryTokenLimit(providerMessage, requestedTokens);
    if (retryTokens && retryTokens < requestedTokens) {
      requestedTokens = retryTokens;
      continue;
    }

    throw new Error(toPublicProviderError(providerMessage));
  }

  throw new Error(toPublicProviderError(lastProviderMessage));
}

export async function* streamAtlasText(options: AtlasTextOptions) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is required");
  }

  let requestedTokens = options.maxOutputTokens;
  let lastProviderMessage = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        buildOpenRouterRequest({
          ...options,
          maxOutputTokens: requestedTokens,
          stream: true,
        })
      ),
      signal: options.signal,
    });

    if (response.ok) {
      yield* readOpenRouterStream(response);
      return;
    }

    const body = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    const providerMessage = body?.error?.message || `OpenRouter returned ${response.status}`;
    lastProviderMessage = providerMessage;
    const retryTokens = getRetryTokenLimit(providerMessage, requestedTokens);
    if (retryTokens && retryTokens < requestedTokens) {
      requestedTokens = retryTokens;
      continue;
    }

    throw new Error(toPublicProviderError(providerMessage));
  }

  throw new Error(toPublicProviderError(lastProviderMessage));
}

function normalizeRole(role: string) {
  return role === "assistant" || role === "system" ? role : "user";
}

function extractTextContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        return part.text;
      }
      return "";
    })
    .join("");
}

async function requestOpenRouterText({
  apiKey,
  system,
  messages,
  temperature,
  maxOutputTokens,
  model,
  signal,
  jsonMode,
  reasoningEffort,
}: AtlasTextOptions & { apiKey: string }) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(
      buildOpenRouterRequest({ system, messages, temperature, maxOutputTokens, model, jsonMode, reasoningEffort })
    ),
    signal,
  });

  const body = (await response.json().catch(() => null)) as
    | {
        choices?: { message?: { content?: unknown; reasoning?: unknown }; finish_reason?: string }[];
        error?: { message?: string };
      }
    | null;

  return { response, body };
}

const REASONING_EFFORTS = ["off", "minimal", "low", "medium", "high"];

/** Maps an effort level to OpenRouter's `reasoning` request field; undefined leaves the model default. */
export function toReasoningParam(effort?: string) {
  const level = effort || process.env.OPENROUTER_REASONING_EFFORT;
  if (!level || !REASONING_EFFORTS.includes(level)) return undefined;
  return level === "off" ? { enabled: false } : { effort: level };
}

function buildOpenRouterRequest({
  system,
  messages,
  temperature,
  maxOutputTokens,
  model,
  stream,
  jsonMode,
  reasoningEffort,
}: AtlasTextOptions & { stream?: boolean }) {
  const reasoning = toReasoningParam(reasoningEffort);
  return {
    model: model || process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat",
    messages: [
      { role: "system", content: system },
      ...messages
        .filter((message) => message.content.trim().length > 0)
        .map((message) => ({
          role: normalizeRole(message.role),
          content: message.content,
        })),
    ],
    temperature,
    max_tokens: maxOutputTokens,
    ...(reasoning ? { reasoning } : {}),
    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    ...(stream ? { stream: true } : {}),
  };
}

async function* readOpenRouterStream(response: Response) {
  if (!response.body) {
    throw new Error("OpenRouter returned an empty response stream");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      finished = done;
      buffer += decoder.decode(value, { stream: !done });

      let boundary = findSseBoundary(buffer);
      while (boundary) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary.length);
        yield* parseOpenRouterEvent(event);
        boundary = findSseBoundary(buffer);
      }
    }

    if (buffer.trim()) {
      yield* parseOpenRouterEvent(buffer);
    }
  } finally {
    if (!finished) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}

function findSseBoundary(buffer: string) {
  const match = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
  return match ? { index: match.index, length: match[0].length } : null;
}

function* parseOpenRouterEvent(event: string) {
  const data = event
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n")
    .trim();

  if (!data || data === "[DONE]") return;

  let body: {
    choices?: { delta?: { content?: unknown; reasoning?: unknown }; finish_reason?: string | null }[];
    error?: { message?: string };
  };
  try {
    body = JSON.parse(data);
  } catch {
    throw new Error("OpenRouter returned an invalid response stream");
  }

  if (body.error) {
    throw new Error(toPublicProviderError(body.error.message || "OpenRouter stream failed"));
  }

  const content = extractTextContent(body.choices?.[0]?.delta?.content);
  if (content) yield content;

  // Reasoning models spend part of max_tokens thinking, so long memos can be cut off mid-section.
  if (body.choices?.[0]?.finish_reason === "length") {
    yield TRUNCATION_NOTICE;
  }
}

function getRetryTokenLimit(providerMessage: string, requestedTokens: number) {
  const match = providerMessage.match(/can only afford\s+(\d+)/i);
  if (!match) return null;

  const affordableTokens = Number(match[1]);
  if (!Number.isFinite(affordableTokens) || affordableTokens <= 0) return null;

  const retryTokens = Math.max(MIN_RETRY_TOKENS, affordableTokens - RETRY_TOKEN_BUFFER);
  return Math.min(retryTokens, requestedTokens - 1);
}

function toPublicProviderError(providerMessage: string) {
  if (/more credits|fewer max_tokens|can only afford/i.test(providerMessage)) {
    return `${PRODUCT_NAME} needs a little more model budget for that response. Try a shorter prompt or raise the OpenRouter key limit.`;
  }

  return providerMessage.replace(/https:\/\/\S+/g, "OpenRouter settings");
}
