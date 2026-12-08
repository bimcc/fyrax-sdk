import type { AIStreamEvent } from "./types.js";

/**
 * Parses a Fyraxbase v2 AI Gateway SSE stream into typed AIStreamEvent objects.
 * Lifecycle: accepted -> delta* -> completed | failed.
 * Comment lines (e.g. `: keepalive`) are ignored per SSE specification.
 */
export async function* parseAIStream(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncGenerator<AIStreamEvent, void, unknown> {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");

  let buffer = "";
  let currentEvent: string | undefined;
  let dataLines: string[] = [];

  const flushEvent = (): AIStreamEvent | undefined => {
    if (dataLines.length === 0) {
      currentEvent = undefined;
      return undefined;
    }
    const rawData = dataLines.join("\n").trim();
    const eventName = currentEvent;
    currentEvent = undefined;
    dataLines = [];

    if (!rawData || rawData === "[DONE]") {
      return undefined;
    }

    const parsed = JSON.parse(rawData) as Record<string, unknown>;
    if (typeof parsed.type !== "string" && eventName) {
      parsed.type = eventName;
    }
    return parsed as unknown as AIStreamEvent;
  };

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel(signal.reason);
        return;
      }

      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
        let line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        if (line.endsWith("\r")) {
          line = line.slice(0, -1);
        }

        // Empty line dispatches the accumulated SSE event
        if (line === "") {
          const event = flushEvent();
          if (event) {
            yield event;
          }
          continue;
        }

        // Ignore SSE comments such as `: keepalive`
        if (line.startsWith(":")) {
          continue;
        }

        const colonIndex = line.indexOf(":");
        const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
        let fieldValue = colonIndex === -1 ? "" : line.slice(colonIndex + 1);
        if (fieldValue.startsWith(" ")) {
          fieldValue = fieldValue.slice(1);
        }

        if (field === "event") {
          currentEvent = fieldValue;
        } else if (field === "data") {
          dataLines.push(fieldValue);
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.trim() !== "") {
      const remainingLines = buffer.split(/\r?\n/);
      for (const line of remainingLines) {
        if (line === "" || line.startsWith(":")) {
          continue;
        }
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }

    const trailing = flushEvent();
    if (trailing) {
      yield trailing;
    }
  } finally {
    reader.releaseLock();
  }
}
