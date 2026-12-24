import type { StreamEvent } from "@/types";

const textEncoder = new TextEncoder();

/**
 * Encode a strongly-typed StreamEvent into an SSE frame.
 */
export function formatSseEvent(event: StreamEvent): Uint8Array {
  const line = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  return textEncoder.encode(line);
}

/**
 * Encode an SSE comment heartbeat frame to keep reverse proxies and CDNs open
 * during extended DeepThink reasoning phases.
 */
export function formatSseHeartbeat(): Uint8Array {
  return textEncoder.encode(`: keepalive ${Date.now()}\n\n`);
}

export const SSE_RESPONSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

/**
 * Parse a ReadableStream of SSE bytes into typed StreamEvent objects.
 * Uses TextDecoder({ stream: true }) so multibyte UTF-8 characters (Hindi
 * Devanagari matras, emojis) never split into replacement glyphs across chunks.
 */
export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel("aborted").catch(() => undefined);
        return;
      }

      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const parsed = parseSseFrame(frame);
        if (parsed) onEvent(parsed);
      }
    }

    if (buffer.trim()) {
      const parsed = parseSseFrame(buffer);
      if (parsed) onEvent(parsed);
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseSseFrame(frame: string): StreamEvent | null {
  const trimmed = frame.trim();
  if (!trimmed || trimmed.startsWith(":")) return null;

  const lines = trimmed.split(/\r?\n/);
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;

  try {
    const json = JSON.parse(dataLines.join("\n")) as Partial<StreamEvent>;
    if (!json || typeof json.type !== "string") return null;
    return json as StreamEvent;
  } catch {
    return null;
  }
}
