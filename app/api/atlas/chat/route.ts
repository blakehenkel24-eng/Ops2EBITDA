import { chatModel, chatReasoning, streamAtlasText } from "@/lib/atlas/llm";
import {
  createAtlasTextStreamResponse,
  encodeChatError,
  encodeChatStatus,
  stripChatProtocol,
} from "@/lib/atlas/text-stream";
import { getSystemPrompt, ATLAS_COMMANDS } from "@/lib/atlas/prompts";
import { searchOperatingLibrary, buildLibraryContext } from "@/lib/atlas/library";
import { buildDealContext, isUuid } from "@/lib/atlas/deal";
import { readRunEvents, startResearchRun } from "@/lib/atlas/research-run-server";
import { isTerminal, toLegacyChunk } from "@/lib/atlas/research-run";

export const maxDuration = 300;

// Context for a chat reply is a nice-to-have; the first word should not wait on a slow lookup.
const LIBRARY_TIMEOUT_MS = 1_800;
const DEAL_TIMEOUT_MS = 2_500;

/** Resolve to `fallback` if the lookup fails or takes longer than `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function toChatErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (!message || /fetch failed|network|ECONN|ETIMEDOUT|socket|aborted/i.test(message)) {
    return "Could not reach the model. Retry in a moment.";
  }
  return message;
}

function getMaxOutputTokens(envName: string, fallback: number) {
  const value = Number(process.env[envName]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/** Parse `[mode:market]` or `[mode:company]` prefix from message text */
function parseMode(text: string): { mode: string; clean: string } {
  const match = text.match(/^\[mode:(market|company)]\s*/);
  if (match) {
    return { mode: match[1], clean: text.slice(match[0].length) };
  }
  return { mode: "chat", clean: text };
}

export async function POST(req: Request) {
  let body: { messages?: unknown; mode?: string; dealId?: string | null };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const { messages: rawMessages, mode: bodyMode = "chat", dealId = null } = body;
  if (!Array.isArray(rawMessages)) {
    return Response.json({ error: "messages must be an array." }, { status: 400 });
  }

  const messages = rawMessages.map(
    (m: { role: string; content?: string; parts?: { type: string; text: string }[] }) => ({
      role: m.role,
      content: stripChatProtocol(
        m.content ??
          (m.parts
            ?.filter((p: { type: string }) => p.type === "text")
            .map((p: { text: string }) => p.text)
            .join("") || "")
      ),
    })
  );

  const lastMessage = messages[messages.length - 1]?.content || "";
  const { mode: parsedMode, clean: cleanQuery } = parseMode(lastMessage);
  const mode = parsedMode !== "chat" ? parsedMode : bodyMode;

  if (parsedMode !== "chat") {
    messages[messages.length - 1].content = cleanQuery;
  }

  // ── Report mode: a durable run, replayed here in the legacy text protocol ──
  // ("§§P{json}" progress lines, one "§§S[json]" sources line, then the memo). The app now starts
  // reports through /api/atlas/runs; this path stays for scripts/eval-live.mjs and other callers.
  // Disconnecting does not stop the run; it keeps going and is listed in the sidebar.
  if (mode === "market" || mode === "company") {
    const run = await startResearchRun({
      mode,
      subject: cleanQuery,
      dealId: typeof dealId === "string" && isUuid(dealId) ? dealId : null,
      history: messages.slice(0, -1),
    });
    const encoder = new TextEncoder();
    const reader = readRunEvents(run.id).getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) return controller.close();
          const chunk = toLegacyChunk(value);
          if (chunk) controller.enqueue(encoder.encode(chunk));
          if (value.type === "status" && isTerminal(value.status)) {
            await reader.cancel().catch(() => {});
            controller.close();
          }
        } catch (err) {
          controller.enqueue(
            encoder.encode(`\n\nResearch pipeline error: ${err instanceof Error ? err.message : "stream lost"}`)
          );
          controller.close();
        }
      },
      cancel() {
        return reader.cancel().catch(() => {});
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Atlas-Mode": mode,
        "X-Atlas-Run-Id": run.id,
      },
    });
  }

  // ── Chat mode ──────────────────────────────────────────────────────
  const command = ATLAS_COMMANDS.find((cmd) => cleanQuery.startsWith(`/${cmd.name}`));
  let systemPrompt = getSystemPrompt(mode as "market" | "company" | "chat");
  if (command) {
    systemPrompt += `\n\nThe user has invoked the ${command.label} command. ${command.prompt} Use the conversation context to generate the requested output.`;
  }

  const validDealId = typeof dealId === "string" && isUuid(dealId) ? dealId : null;

  // The response starts at once with a status line; context lookups run in parallel, capped, and
  // then the model streams. Reasoning is off for chat by default (see chatReasoning).
  async function* chatStream(): AsyncGenerator<string> {
    yield encodeChatStatus({
      phase: "context",
      label: validDealId ? "Reading the deal room and operating library…" : "Checking the operating library…",
    });

    const [libraryChunks, dealContext] = await Promise.all([
      withTimeout(searchOperatingLibrary(cleanQuery, 4), LIBRARY_TIMEOUT_MS, []),
      withTimeout(buildDealContext(validDealId), DEAL_TIMEOUT_MS, ""),
    ]);
    const libraryContext = buildLibraryContext(libraryChunks);
    if (libraryContext) systemPrompt += `\n\n${libraryContext}`;
    if (dealContext) systemPrompt += `\n\n${dealContext}`;

    yield encodeChatStatus({
      phase: "writing",
      label: "Writing…",
      library: Boolean(libraryContext),
      deal: Boolean(dealContext),
    });

    let wrote = false;
    try {
      for await (const chunk of streamAtlasText({
        system: systemPrompt,
        messages,
        temperature: 0.2,
        maxOutputTokens: getMaxOutputTokens("ATLAS_CHAT_MAX_TOKENS", 8000),
        model: chatModel(),
        reasoningEffort: chatReasoning(),
        signal: req.signal,
      })) {
        if (!chunk) continue;
        wrote = true;
        yield chunk;
      }
    } catch (error) {
      if (req.signal.aborted) return;
      yield encodeChatError(toChatErrorMessage(error));
      return;
    }
    if (!wrote) yield encodeChatError("The model returned no text. Retry, or rephrase the question.");
  }

  return createAtlasTextStreamResponse({ textStream: chatStream(), headers: { "X-Atlas-Mode": "chat" } });
}
