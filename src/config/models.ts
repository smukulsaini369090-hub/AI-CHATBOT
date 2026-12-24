import type { ModelDefinition } from "@/types";

/**
 * Fallback Gemini Model Registry used only before a live API key connects.
 * Once any Gemini API key is saved, Nexus AI automatically discovers and
 * ranks live models from Google `models.list()` and switches to the best
 * verified working model with zero manual clicks.
 */
export const BUILT_IN_MODELS: readonly ModelDefinition[] = [
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    provider: "gemini",
    category: "recommended",
    description: "Default balanced flagship for fast chat, multimodal vision, grounding, and thinking.",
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
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    category: "fast",
    description: "Ultra-low latency model ideal for quick replies, high-volume free-tier use, and checks.",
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
    id: "gemini-3.5-pro",
    label: "Gemini 3.5 Pro",
    provider: "gemini",
    category: "reasoning",
    description: "Flagship reasoning engine for architecture, debugging, math, and long-context synthesis.",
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
    description: "Google's rolling latest Flash alias automatically pointing to current GA Flash.",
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
    id: "gemini-3-flash-preview",
    label: "Gemini 3 Flash (Preview)",
    provider: "gemini",
    category: "preview",
    description: "Preview Flash model for coding and multimodal speed.",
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
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash (Legacy)",
    provider: "gemini",
    category: "fast",
    description: "Legacy fallback retained strictly for older keys that still allow 2.5.",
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

export const DEFAULT_MODEL_ID = "gemini-3.5-flash";

/** Ordered fallback cascade used when live discovery isn't cached yet. */
export const DEFAULT_FAILOVER_ORDER: readonly string[] = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-3.5-pro",
  "gemini-2.5-flash",
] as const;

export function getAllModels(
  customModels: ModelDefinition[] = [],
  syncedModels: ModelDefinition[] = [],
): ModelDefinition[] {
  const seen = new Set<string>();
  const result: ModelDefinition[] = [];
  // When live synced models exist, show ONLY live synced models + user custom models
  // (never pollute the picker with dead/unavailable fallback IDs).
  const source =
    syncedModels.length > 0
      ? [...syncedModels, ...customModels]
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
 * Deterministic auto-router heuristic that prefers live discovered best picks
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
  const reasoningId = input.bestReasoningId || "gemini-3.5-pro";
  const fastId = input.bestFastId || "gemini-3.5-flash-lite";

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
