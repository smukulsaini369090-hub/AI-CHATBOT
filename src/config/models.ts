import type { ModelDefinition } from "@/types";

/**
 * Strongly-typed official Google Gemini Model Registry.
 * Zero deprecated gemini-1.0 strings. Extensible with user-defined custom IDs.
 */
export const BUILT_IN_MODELS: readonly ModelDefinition[] = [
  {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    provider: "gemini",
    category: "recommended",
    description: "Best balance of speed, intelligence, vision, grounding, and thinking.",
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
    id: "gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    provider: "gemini",
    category: "reasoning",
    description: "Flagship reasoning for architecture, debugging, math, and long-context synthesis.",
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
    id: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    provider: "gemini",
    category: "fast",
    description: "Ultra-low latency model ideal for quick replies and high-volume tasks.",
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
    id: "gemini-3-flash-preview",
    label: "Gemini 3 Flash (Preview)",
    provider: "gemini",
    category: "preview",
    description: "Next-gen preview Flash model for bleeding-edge coding and multimodal speed.",
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsVision: true,
    supportsPdf: true,
    supportsAudio: true,
    supportsThinking: true,
    supportsSearchGrounding: true,
    speedTier: "fast",
    costTier: "standard",
  },
  {
    id: "gemini-3-pro-preview",
    label: "Gemini 3 Pro (Preview)",
    provider: "gemini",
    category: "preview",
    description: "Next-gen preview Pro model for demanding agentic and deep analysis workflows.",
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
] as const;

export const DEFAULT_MODEL_ID = "gemini-2.5-flash";

/** Ordered default failover cascade when transient 429/503/500 errors occur. */
export const DEFAULT_FAILOVER_ORDER: readonly string[] = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-2.5-pro",
  "gemini-3-pro-preview",
] as const;

export function getAllModels(
  customModels: ModelDefinition[] = [],
  syncedModels: ModelDefinition[] = [],
): ModelDefinition[] {
  const seen = new Set<string>();
  const result: ModelDefinition[] = [];
  const source = syncedModels.length > 0
    ? [...syncedModels, ...customModels, ...BUILT_IN_MODELS]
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
    all.find((m) => m.id === DEFAULT_MODEL_ID) ??
    BUILT_IN_MODELS[0]!
  );
}

/**
 * Deterministic auto-router heuristic: chooses Pro/Thinking for deep coding or
 * architecture prompts, Flash-Lite for trivial greetings, and Flash otherwise.
 */
export function selectAutoRoutedModel(input: {
  promptText: string;
  hasAttachments: boolean;
  deepResearch: boolean;
  thinkingEffort: string;
}): string {
  const text = input.promptText.trim().toLowerCase();
  if (input.deepResearch || input.thinkingEffort === "high") {
    return "gemini-2.5-pro";
  }
  const complexSignals =
    /(architect|system design|refactor|optimize|race condition|deadlock|security audit|prove|derive|algorithm|migration|kubernetes|distributed|microservice|database schema|benchmark)/i;
  if (complexSignals.test(text) || text.length > 900) {
    return "gemini-2.5-pro";
  }
  if (!input.hasAttachments && text.length < 40 && /^(hi|hey|hello|hii|yo|thanks|thank you|ok|okay|bye|gm|gn)\b/.test(text)) {
    return "gemini-2.5-flash-lite";
  }
  return "gemini-2.5-flash";
}
