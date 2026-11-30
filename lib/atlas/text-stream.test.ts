import { expect, test } from "vitest";
import { createAtlasTextStreamResponse } from "./text-stream";

async function readResponse(response: Response) {
  return response.text();
}

async function* chunks(values: string[]) {
  for (const value of values) {
    yield value;
  }
}

async function* failingStream(): AsyncIterable<string> {
  throw new Error("provider failed");
}

test("streams non-empty model text", async () => {
  const response = createAtlasTextStreamResponse({
    textStream: chunks(["Hel", "", "lo"]),
  });

  await expect(readResponse(response)).resolves.toBe("Hello");
});

test("returns a visible fallback when the model stream is empty", async () => {
  const response = createAtlasTextStreamResponse({
    textStream: chunks([""]),
    emptyMessage: "No visible text.",
  });

  await expect(readResponse(response)).resolves.toBe("No visible text.");
});

test("returns a visible fallback when the model stream fails", async () => {
  const response = createAtlasTextStreamResponse({
    textStream: failingStream(),
    errorMessage: "Model failed.",
  });

  await expect(readResponse(response)).resolves.toBe("Model failed.");
});

test("chat stream: status lines are parsed and hidden from the text", async () => {
  const { encodeChatStatus, parseChatStream } = await import("./text-stream");
  const raw =
    encodeChatStatus({ phase: "context", label: "Checking the operating library…" }) +
    encodeChatStatus({ phase: "writing", label: "Writing…", library: true }) +
    "Route density is";
  const parsed = parseChatStream(raw);
  expect(parsed.text).toBe("Route density is");
  expect(parsed.status).toEqual({ phase: "writing", label: "Writing…", library: true });
  expect(parsed.error).toBeNull();
});

test("chat stream: a status line still arriving shows no text", async () => {
  const { parseChatStream } = await import("./text-stream");
  expect(parseChatStream('§§T{"phase":"con').text).toBe("");
  expect(parseChatStream("").status).toBeNull();
});

test("chat stream: an error line is split from the partial answer", async () => {
  const { encodeChatError, encodeChatStatus, parseChatStream, stripChatProtocol } = await import("./text-stream");
  const raw = encodeChatStatus({ phase: "writing", label: "Writing…" }) + "Partial answer" + encodeChatError("Model timed out. Retry.");
  expect(parseChatStream(raw)).toMatchObject({ text: "Partial answer", error: "Model timed out. Retry." });
  expect(stripChatProtocol(raw)).toBe("Partial answer");
  // An error before any text
  expect(parseChatStream(encodeChatError("No answer.").trimStart())).toMatchObject({ text: "", error: "No answer." });
});

test("chat stream: plain text without markers passes through", async () => {
  const { parseChatStream } = await import("./text-stream");
  expect(parseChatStream("Hello §§ world")).toEqual({ text: "Hello §§ world", status: null, error: null });
});
