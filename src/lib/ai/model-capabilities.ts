import { ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { THINKING_BUDGETS } from "@/config/constants";
import type { ThinkingEffort } from "@/types";

export type ModelGeneration = "legacy-2x" | "gemini-3.5-lite" | "gemini-3x" | "gemini-4" | "alias-latest" | "unknown";

/**
 * Patterns for non-chat models (embeddings, media generation, TTS, live audio/video,
 * robotics, etc.) that cannot serve standard `generateContent` text chat.
 */
export const NON_CHAT_MODEL_PATTERN =
  /(embedding|embed|imagen|veo|lyria|aqa|robotics|computer-use|tts|native-audio|whisper|bison|gecko|learnlm|live-preview|-live(?:-|$)|dialog|realtime|transcribe|image-generation|image-preview|nano-banana|gemma)/i;

/**
 * Retired, shut down, or superseded Gemini API chat models (late 2026).
 * - gemini-1.x / gemini-2.0 / gemini-2.5 (retired / 404 for new users)
 * - gemini-3.5-flash (bare deprecated, NOT gemini-3.5-flash-lite!)
 * - gemini-3.5-pro (superseded / inactive)
 * - gemini-3.7-flash (officially deprecated Oct 8, 2026 -> gemini-3.8-flash)
 * - gemini-4-argon (deprecated -> gemini-4-carbon)
 * - gemini-4-live (bidirectional live audio/video, not text chat)
 */
const DEPRECATED_MODEL_PATTERNS: readonly RegExp[] = [
  /^gemini-1(?:\.\d+)?(?:-|$)/i,
  /^gemini-2(?:\.\d+)?(?:-|$)/i,
  /^gemini-3\.5-flash(?:-\d+|-(?:preview|exp).*)?$/i,
  /^gemini-3\.5-pro(?:-|$)/i,
  /^gemini-3\.7-flash(?:-|$)/i,
  /^gemini-4-argon(?:-|$)/i,
  /^gemini-4-live(?:-|$)/i,
];

export function normalizeModelId(modelId: string): string {
  return modelId.trim().replace(/^models\//i, "");
}

export function isNonChatModel(modelId: string): boolean {
  const id = normalizeModelId(modelId);
  return NON_CHAT_MODEL_PATTERN.test(id);
}

export function isModelDeprecated(modelId: string): boolean {
  const id = normalizeModelId(modelId);
  if (!id) return true;
  if (isNonChatModel(id)) return true;
  return DEPRECATED_MODEL_PATTERNS.some((pattern) => pattern.test(id));
}

export function isActiveChatModel(modelId: string): boolean {
  const id = normalizeModelId(modelId);
  if (!/^gemini-/i.test(id)) return false;
  return !isModelDeprecated(id);
}

export function getModelGeneration(modelId: string): ModelGeneration {
  const id = normalizeModelId(modelId).toLowerCase();
  if (/^gemini-4(?:-|$)/.test(id)) return "gemini-4";
  if (/^gemini-3\.5-flash-lite(?:-|$)/.test(id) || /^gemini-flash-lite-latest$/.test(id)) {
    return "gemini-3.5-lite";
  }
  if (/-latest$/.test(id)) return "alias-latest";
  if (/^gemini-3(?:\.\d+)?(?:-|$)/.test(id)) return "gemini-3x";
  if (/^gemini-2(?:\.\d+)?(?:-|$)/.test(id)) return "legacy-2x";
  return "unknown";
}

/**
 * Gemini 3.5 Flash-Lite, 3.6+, 3.8, Gemini 4, and rolling `*-latest` aliases
 * deprecate custom `temperature`, `topP`, `topK`, `frequencyPenalty`, and
 * `presencePenalty` (sending `topK` or out-of-range values causes HTTP 400).
 */
export function supportsLegacySamplingParams(modelId: string): boolean {
  const gen = getModelGeneration(modelId);
  return gen === "legacy-2x";
}

/** Gemini 3.5+ / 3.8 / 4 / `*-latest` use discrete `thinkingLevel` instead of integer `thinkingBudget`. */
export function usesThinkingLevel(modelId: string): boolean {
  const gen = getModelGeneration(modelId);
  return gen === "gemini-4" || gen === "gemini-3.5-lite" || gen === "gemini-3x" || gen === "alias-latest";
}

/** Only `gemini-3.5-flash-lite` (and its latest alias) accepts `ThinkingLevel.MINIMAL`. */
export function supportsMinimalThinkingLevel(modelId: string): boolean {
  return getModelGeneration(modelId) === "gemini-3.5-lite";
}

/**
 * Build a model-safe `thinkingConfig` for `@google/genai@3.12+`:
 * - Gemini 4 / 3.8 / 3.x / `*-latest`: emits `ThinkingLevel` enum (`LOW` | `MEDIUM` | `HIGH`), never `MINIMAL`, never `thinkingBudget`.
 * - Gemini 3.5 Flash-Lite: emits `ThinkingLevel` enum (`MINIMAL` | `LOW` | `MEDIUM` | `HIGH`).
 * - Legacy custom 2.x IDs (only if user manually adds one): emits numeric `thinkingBudget`.
 */
export function buildThinkingConfig(
  modelId: string,
  effort: ThinkingEffort,
  includeThoughtsOverride?: boolean,
): ThinkingConfig | undefined {
  if (usesThinkingLevel(modelId)) {
    const allowsMinimal = supportsMinimalThinkingLevel(modelId);
    let thinkingLevel: ThinkingLevel;
    let defaultIncludeThoughts = true;

    switch (effort) {
      case "off":
        thinkingLevel = allowsMinimal ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
        defaultIncludeThoughts = false;
        break;
      case "low":
        thinkingLevel = ThinkingLevel.LOW;
        break;
      case "medium":
        thinkingLevel = ThinkingLevel.MEDIUM;
        break;
      case "high":
        thinkingLevel = ThinkingLevel.HIGH;
        break;
      case "auto":
      default: {
        const isDeepReasoningModel = /^gemini-4-(?:carbon|neon)(?:-|$)/i.test(normalizeModelId(modelId));
        thinkingLevel = allowsMinimal
          ? ThinkingLevel.MINIMAL
          : isDeepReasoningModel
            ? ThinkingLevel.MEDIUM
            : ThinkingLevel.LOW;
        defaultIncludeThoughts = !allowsMinimal;
        break;
      }
    }

    return {
      thinkingLevel,
      includeThoughts: includeThoughtsOverride ?? defaultIncludeThoughts,
    };
  }

  // Legacy custom Gemini 2.x fallback only
  if (getModelGeneration(modelId) === "legacy-2x") {
    if (effort === "off") return { thinkingBudget: 0 };
    return {
      includeThoughts: includeThoughtsOverride ?? true,
      thinkingBudget: THINKING_BUDGETS[effort].budget,
    };
  }

  return undefined;
}

export interface BuildGenerateConfigInput {
  modelId: string;
  systemInstruction?: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  thinkingEffort?: ThinkingEffort;
  thinkingSupported?: boolean;
  includeThoughts?: boolean;
  searchEnabled?: boolean;
  searchSupported?: boolean;
  jsonMode?: boolean;
  stopSequences?: string[];
  seed?: number;
  abortSignal?: AbortSignal;
}

/**
 * Single source of truth for constructing `@google/genai` `GenerateContentConfig`.
 * Shared across `/api/chat`, `/api/health`, and `/api/enhance-prompt` so zero
 * endpoints ever send deprecated `thinkingBudget` or unsupported `temperature`/`topP`/`topK`.
 */
export function buildGenerateConfig(input: BuildGenerateConfigInput): Record<string, unknown> {
  const config: Record<string, unknown> = {};

  if (input.systemInstruction) {
    config.systemInstruction = input.systemInstruction;
  }

  // Omit deprecated sampling parameters on modern Gemini 3.5+ / 3.8 / 4 / *-latest models
  if (supportsLegacySamplingParams(input.modelId)) {
    if (input.temperature !== undefined) config.temperature = input.temperature;
    if (input.topP !== undefined) config.topP = input.topP;
    if (input.topK !== undefined) config.topK = input.topK;
  }

  if (input.maxOutputTokens !== undefined) {
    config.maxOutputTokens = input.maxOutputTokens;
  }
  if (input.stopSequences?.length) {
    config.stopSequences = input.stopSequences;
  }
  if (input.seed !== undefined) {
    config.seed = input.seed;
  }
  if (input.jsonMode) {
    config.responseMimeType = "application/json";
  }
  if (input.searchEnabled && input.searchSupported && !input.jsonMode) {
    config.tools = [{ googleSearch: {} }];
  }
  if (input.thinkingSupported !== false && input.thinkingEffort) {
    const thinkingConfig = buildThinkingConfig(
      input.modelId,
      input.thinkingEffort,
      input.includeThoughts,
    );
    if (thinkingConfig) {
      config.thinkingConfig = thinkingConfig;
    }
  }
  if (input.abortSignal) {
    config.abortSignal = input.abortSignal;
  }

  return config;
}

/**
 * Detects HTTP 400 INVALID_ARGUMENT caused strictly by thinking/sampling config
 * mismatches so callers can auto-retry once with optional config fields stripped.
 */
export function isConfigRejectedError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const lower = raw.toLowerCase();
  const isBadArg =
    lower.includes("400") ||
    lower.includes("invalid_argument") ||
    (typeof error === "object" &&
      error !== null &&
      "status" in error &&
      (error as { status: unknown }).status === 400);
  if (!isBadArg) return false;
  return /(thinking[_ ]?budget|thinking[_ ]?level|thinking[_ ]?config|minimal|temperature|top[_ ]?p|top[_ ]?k|frequency[_ ]?penalty|presence[_ ]?penalty|include[_ ]?thoughts|unsupported parameter|unknown name)/i.test(
    lower,
  );
}

/** Returns a safe copy of `config` without optional thinking or sampling knobs. */
export function stripOptionalConfig(config: Record<string, unknown>): Record<string, unknown> {
  const next = { ...config };
  delete next.thinkingConfig;
  delete next.temperature;
  delete next.topP;
  delete next.topK;
  return next;
}
