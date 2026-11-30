import { PRODUCT_NAME } from "@/lib/product";

const DEFAULT_EMPTY_MESSAGE =
  `${PRODUCT_NAME} did not receive any visible text from the configured model. Check the model setting and try again.`;

const DEFAULT_ERROR_MESSAGE =
  `${PRODUCT_NAME} could not get a response from the configured model. Check the model setting and try again.`;

export function createAtlasTextStreamResponse({
  textStream,
  headers,
  emptyMessage = DEFAULT_EMPTY_MESSAGE,
  errorMessage = DEFAULT_ERROR_MESSAGE,
}: {
  textStream: AsyncIterable<string>;
  headers?: HeadersInit;
  emptyMessage?: string;
  errorMessage?: string;
}) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let wroteText = false;

      try {
        for await (const chunk of textStream) {
          if (!chunk) continue;
          wroteText = true;
          controller.enqueue(encoder.encode(chunk));
        }

        if (!wroteText) {
          controller.enqueue(encoder.encode(emptyMessage));
        }
      } catch {
        controller.enqueue(encoder.encode(errorMessage));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
      ...headers,
    },
  });
}

// ── Chat status protocol ────────────────────────────────────────────────
// A chat reply streams as plain text. Before the first word the server may send status lines
// ("§§T{json}\n") so the client can say what is happening; a failure after the response has
// started arrives as one "\n§§E{json}\n" line. Clients that ignore the markers still get the
// answer text. Report mode keeps its own "§§P" / "§§S" lines and never uses these.

export const CHAT_STATUS_PREFIX = "§§T";
export const CHAT_ERROR_PREFIX = "§§E";

export interface ChatStatus {
  phase: "context" | "writing";
  label: string;
  /** The operating library contributed context to this answer. */
  library?: boolean;
  /** The active deal's documents were in context. */
  deal?: boolean;
}

export function encodeChatStatus(status: ChatStatus): string {
  return `${CHAT_STATUS_PREFIX}${JSON.stringify(status)}\n`;
}

export function encodeChatError(message: string): string {
  return `\n${CHAT_ERROR_PREFIX}${JSON.stringify({ message })}\n`;
}

export interface ParsedChatStream {
  /** The answer text with every protocol line removed. */
  text: string;
  /** The latest status line, if any arrived. */
  status: ChatStatus | null;
  error: string | null;
}

const FALLBACK_ERROR = "The answer stopped early. Retry, or rephrase the question.";

/** Split a (possibly partial) chat stream into answer text, the latest status and any error. */
export function parseChatStream(raw: string): ParsedChatStream {
  let rest = raw;
  let status: ChatStatus | null = null;
  while (rest.startsWith(CHAT_STATUS_PREFIX)) {
    const end = rest.indexOf("\n");
    if (end === -1) {
      // A status line still arriving: hide it rather than flash protocol text.
      rest = "";
      break;
    }
    try {
      status = JSON.parse(rest.slice(CHAT_STATUS_PREFIX.length, end)) as ChatStatus;
    } catch {
      // keep the previous status
    }
    rest = rest.slice(end + 1);
  }

  let error: string | null = null;
  const marker = rest.startsWith(CHAT_ERROR_PREFIX) ? 0 : rest.indexOf(`\n${CHAT_ERROR_PREFIX}`);
  if (marker !== -1) {
    const start = rest.indexOf(CHAT_ERROR_PREFIX, marker) + CHAT_ERROR_PREFIX.length;
    const line = rest.slice(start).split("\n")[0];
    try {
      const parsed = JSON.parse(line) as { message?: unknown };
      error = typeof parsed.message === "string" && parsed.message ? parsed.message : FALLBACK_ERROR;
    } catch {
      error = FALLBACK_ERROR;
    }
    rest = rest.slice(0, marker);
  }

  return { text: rest, status, error };
}

/** Answer text only: what history, exports and copies should see. */
export function stripChatProtocol(raw: string): string {
  return parseChatStream(raw).text;
}
