import type { ModelDefinition } from "@/types";
import { isModelDeprecated } from "@/lib/ai/model-capabilities";

/**
 * Active Late-2026 Gemini Model Registry used before a live API key connects.
 * All retired/deprecated models (1.x, 2.0, 2.5, 3.5-flash, 3.5-pro, 3.7-flash,
 * 4-argon, 4-live) are permanently excluded.
 * Once any Gemini API key is saved, Nexus AI automatically discovers and ranks
 * live models from Google `models.list()` and promotes the verified best model.
 */
export const BUILT_IN_MODELS: readonly ModelDefinition[] = [
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    provider: "gemini",
    category: "recommended",
    description: "Flagship efficiency engine for everyday coding, multimodal vision, web grounding, and agentic tasks.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "fast",
    costTier: "free-friendly",
    isDefault: true,
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    provider: "gemini",
    category: "recommended",
    description: "High-intelligence Flash tier built for software engineering, structured workflows, and speed.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "fast",
    costTier: "free-friendly",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    category: "fast",
    description: "Ultra-low latency, free-tier friendly model replacing deprecated 2.5 Flash/Lite.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "ultra-fast",
    costTier: "free-friendly",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    provider: "gemini",
    category: "reasoning",
    description: "Frontier mid-tier reasoning model for complex software architecture, science, and multi-step problems.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "balanced",
    costTier: "standard",
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    provider: "gemini",
    category: "reasoning",
    description: "Deepest long-horizon reasoning flagship replacing deprecated Gemini 4 Argon.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "deep",
    costTier: "premium",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash (Latest)",
    provider: "gemini",
    category: "recommended",
    description: "Google's rolling Flash alias automatically resolving to the current active GA Flash model.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "fast",
    costTier: "free-friendly",
  },
] as const;

export const DEFAULT_MODEL_ID = "gemini-4-hydrogen";
export const DEFAULT_REASONING_MODEL_ID = "gemini-4-carbon";
export const DEFAULT_FAST_MODEL_ID = "gemini-3.5-flash-lite";

/** Ordered active fallback cascade used when live discovery isn't cached yet. */
export const DEFAULT_FAILOVER_ORDER: readonly string[] = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-4-neon",
  "gemini-4-carbon",
] as const;

export function getAllModels(
  customModels: ModelDefinition[] = [],
  syncedModels: ModelDefinition[] = [],
): ModelDefinition[] {
  const seen = new Set<string>();
  const result: ModelDefinition[] = [];
  // When live synced models exist, show ONLY active live synced models + user custom models.
  const activeSynced = syncedModels.filter((m) => !isModelDeprecated(m.id));
  const source =
    activeSynced.length > 0
      ? [...activeSynced, ...customModels]
      : [...BUILT_IN_MODELS, ...customModels];

  for (const m of source) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      result.push(m);
    }
  }
  return result;
}

export function resolveModel(
  modelId: string,
  customModels: ModelDefinition[] = [],
  syncedModels: ModelDefinition[] = [],
): ModelDefinition {
  const all = getAllModels(customModels, syncedModels);
  return (
    all.find((m) => m.id === modelId) ??
    all.find((m) => m.isDefault) ??
    all[0] ??
    BUILT_IN_MODELS[0]!
  );
}

/**
 * Deterministic auto-router heuristic preferring live discovered active picks
 * (`recommendedDefault`, `recommendedReasoning`, `recommendedFast`).
 */
export function selectAutoRoutedModel(input: {
  promptText: string;
  hasAttachments: boolean;
  deepResearch: boolean;
  thinkingEffort: string;
  bestDefaultId?: string;
  bestReasoningId?: string;
  bestFastId?: string;
}): string {
  const defaultId = input.bestDefaultId || DEFAULT_MODEL_ID;
  const reasoningId = input.bestReasoningId || DEFAULT_REASONING_MODEL_ID;
  const fastId = input.bestFastId || DEFAULT_FAST_MODEL_ID;

  const text = input.promptText.trim().toLowerCase();
  if (input.deepResearch || input.thinkingEffort === "high") {
    return reasoningId;
  }
  const complexSignals =
    /(architect|system design|refactor|optimize|race condition|deadlock|security audit|prove|derive|algorithm|migration|kubernetes|distributed|microservice|database schema|benchmark)/i;
  if (complexSignals.test(text) || text.length > 900) {
    return reasoningId;
  }
  if (
    !input.hasAttachments &&
    text.length < 40 &&
    /^(hi|hey|hello|hii|yo|thanks|thank you|ok|okay|bye|gm|gn)\b/.test(text)
  ) {
    return fastId;
  }
  return defaultId;
}
