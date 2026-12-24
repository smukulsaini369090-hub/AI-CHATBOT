import { beforeEach, describe, expect, it } from "vitest";
import {
  buildFailoverQueue,
  classifyGeminiError,
  clearModelCooldowns,
  markModelCooldown,
} from "@/lib/ai/failover";
import { formatSseEvent, readSseStream } from "@/lib/ai/sse";
import { ThinkTagStreamSplitter } from "@/lib/ai/thinking";
import { normalizeGroundingMetadata } from "@/lib/ai/grounding";

describe("Transactional failover queue", () => {
  beforeEach(() => {
    clearModelCooldowns();
  });

  it("classifies invalid API keys as non-retryable 401", () => {
    const res = classifyGeminiError(new Error("403 PERMISSION_DENIED: API_KEY_INVALID"));
    expect(res.retryable).toBe(false);
    expect(res.code).toBe("INVALID_API_KEY");
  });

  it("classifies 429 and 503 as retryable", () => {
    expect(classifyGeminiError(new Error("429 RESOURCE_EXHAUSTED")).retryable).toBe(true);
    expect(classifyGeminiError(new Error("503 UNAVAILABLE overloaded")).retryable).toBe(true);
  });

  it("deprioritizes cooled-down models in failover queue", () => {
    markModelCooldown("gemini-2.5-flash", 60_000);
    const queue = buildFailoverQueue({
      primaryModelId: "gemini-2.5-flash",
      autoFailover: true,
      requiresVision: false,
      requiresPdf: false,
      requiresAudio: false,
    });
    expect(queue[0]).not.toBe("gemini-2.5-flash");
    expect(queue[queue.length - 1]).toBe("gemini-2.5-flash");
  });

  it("respects autoFailover=false", () => {
    expect(
      buildFailoverQueue({
        primaryModelId: "gemini-2.5-pro",
        autoFailover: false,
        requiresVision: true,
        requiresPdf: false,
        requiresAudio: false,
      }),
    ).toEqual(["gemini-2.5-pro"]);
  });
});

describe("ThinkTagStreamSplitter", () => {
  it("separates <think> tags split arbitrarily across chunks", () => {
    const splitter = new ThinkTagStreamSplitter();
    const c1 = splitter.push("He<thi");
    const c2 = splitter.push("nk>Step 1</th");
    const c3 = splitter.push("ink>Final answer");
    const rest = splitter.flush();

    expect(c1.thoughts + c2.thoughts + c3.thoughts + rest.thoughts).toBe("Step 1");
    expect(c1.answer + c2.answer + c3.answer + rest.answer).toBe("HeFinal answer");
  });
});

describe("SSE multibyte stream decoder", () => {
  it("preserves split Devanagari UTF-8 characters and parses events", async () => {
    const raw = formatSseEvent({ type: "token", text: "नमस्ते Nexus AI ⚡" });
    const partA = raw.slice(0, 29);
    const partB = raw.slice(29);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(partA);
        controller.enqueue(partB);
        controller.close();
      },
    });
    const events: string[] = [];
    await readSseStream(stream, (ev) => {
      if (ev.type === "token") events.push(ev.text);
    });
    expect(events).toEqual(["नमस्ते Nexus AI ⚡"]);
  });
});

describe("Grounding metadata normalizer", () => {
  it("sanitizes unsafe URLs and deduplicates sources", () => {
    const normalized = normalizeGroundingMetadata({
      webSearchQueries: ["gemini 2.5 flash", "gemini 2.5 flash"],
      groundingChunks: [
        { web: { uri: "https://ai.google.dev/docs", title: "Google AI Docs" } },
        { web: { uri: "javascript:alert(1)", title: "Evil" } },
        { web: { uri: "https://ai.google.dev/docs", title: "Duplicate" } },
      ],
      groundingSupports: [
        {
          segment: { text: "Gemini 2.5 supports thinking budgets.", startIndex: 0, endIndex: 37 },
          groundingChunkIndices: [0, 1],
        },
      ],
    });
    expect(normalized?.queries).toEqual(["gemini 2.5 flash"]);
    expect(normalized?.sources).toHaveLength(1);
    expect(normalized?.sources[0]?.uri).toBe("https://ai.google.dev/docs");
    expect(normalized?.supports[0]?.sourceIndices).toEqual([1]);
  });
});
