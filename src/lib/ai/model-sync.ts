import {
  BUILT_IN_MODELS,
  DEFAULT_FAST_MODEL_ID,
  DEFAULT_MODEL_ID,
  DEFAULT_REASONING_MODEL_ID,
} from "@/config/models";
import {
  createGeminiClient,
  getCandidateBackends,
  getKeyFingerprint,
  setKeyBackend,
  type KeyBackend,
  type ResolvedApiKey,
} from "@/lib/ai/client";
import { isActiveChatModel, normalizeModelId } from "@/lib/ai/model-capabilities";
import type { ModelDefinition, ModelSpeedTier, ModelSyncResult } from "@/types";

export interface RawListedGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedActions?: string[];
  thinking?: boolean;
}

const SYNC_CACHE_TTL_MS = 5 * 60 * 1000;
const syncCache = new Map<string, { expiresAt: number; result: ModelSyncResult }>();

function extractVersionScore(id: string): number {
  const match = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  if (!match?.[1]) return 0;
  return Number.parseFloat(match[1]);
}

function isLatestAlias(id: string): boolean {
  return /-latest$/i.test(id);
}

function isPreviewOrExp(id: string): boolean {
  return /(preview|exp|experimental|001|002|-\d{2}-\d{4}|-\d{3})/i.test(id);
}

function getGemini4Tier(id: string): "carbon" | "neon" | "hydrogen" | null {
  if (/^gemini-4-carbon(?:-|$)/i.test(id)) return "carbon";
  if (/^gemini-4-neon(?:-|$)/i.test(id)) return "neon";
  if (/^gemini-4-hydrogen(?:-|$)/i.test(id)) return "hydrogen";
  return null;
}

function inferSpeedTier(id: string): ModelSpeedTier {
  const g4 = getGemini4Tier(id);
  if (g4 === "hydrogen") return "fast";
  if (g4 === "neon") return "balanced";
  if (g4 === "carbon") return "deep";
  if (/flash-lite|lite|nano/i.test(id)) return "ultra-fast";
  if (/flash/i.test(id)) return "fast";
  if (/pro|ultra|deep/i.test(id)) return "deep";
  return "balanced";
}

function inferCostTier(id: string): ModelDefinition["costTier"] {
  const g4 = getGemini4Tier(id);
  if (g4 === "hydrogen") return "free-friendly";
  if (g4 === "neon") return "standard";
  if (g4 === "carbon") return "premium";
  if (/flash-lite|lite|flash/i.test(id)) return "free-friendly";
  if (/pro|ultra/i.test(id)) return "premium";
  return "standard";
}

export function scoreDefaultModel(model: ModelDefinition): number {
  const id = model.id;
  const g4 = getGemini4Tier(id);
  const ver = extractVersionScore(id);
  let score = ver * 100;

  // Late-2026 active flagship preference: hydrogen > 3.8-flash > flash-latest > neon > 3.5-flash-lite > carbon
  if (g4 === "hydrogen") score += 90;
  else if (g4 === "neon") score += 65;
  else if (g4 === "carbon") score += 45;
  else if (/flash/i.test(id) && !/flash-lite|lite/i.test(id)) score += 55;
  else if (/pro/i.test(id)) score += 25;
  else if (/flash-lite|lite/i.test(id)) score += 18;

  if (!isPreviewOrExp(id)) score += 18;
  if (isLatestAlias(id)) {
    if (/^gemini-flash-latest$/i.test(id)) score += 410;
    else if (/^gemini-pro-latest$/i.test(id)) score += 370;
    else if (/^gemini-flash-lite-latest$/i.test(id)) score += 340;
    else score += 320;
  }
  if (/exp|experimental/i.test(id)) score -= 35;
  if (model.supportsThinking) score += 10;
  if (model.supportsSearchGrounding) score += 8;
  return score;
}

export function scoreReasoningModel(model: ModelDefinition): number {
  const id = model.id;
  const g4 = getGemini4Tier(id);
  const ver = extractVersionScore(id);
  let score = ver * 100;

  // Deep reasoning preference: carbon > neon > pro-latest > hydrogen > 3.8-flash > 3.5-flash-lite
  if (g4 === "carbon") score += 120;
  else if (g4 === "neon") score += 95;
  else if (g4 === "hydrogen") score += 55;
  else if (/pro/i.test(id)) score += 50;
  else if (/thinking/i.test(id)) score += 40;
  else if (/flash/i.test(id) && !/lite/i.test(id)) score += 30;
  else if (/flash-lite|lite/i.test(id)) score += 5;

  if (model.supportsThinking) score += 25;
  if (!isPreviewOrExp(id)) score += 14;
  if (/^gemini-pro-latest$/i.test(id)) score += 440;
  else if (/^gemini-flash-latest$/i.test(id)) score += 350;
  if (/exp|experimental/i.test(id)) score -= 30;
  return score;
}

export function scoreFastModel(model: ModelDefinition): number {
  const id = model.id;
  const g4 = getGemini4Tier(id);
  const ver = extractVersionScore(id);
  let score = ver * 100;

  // Ultra-fast preference: 3.5-flash-lite > flash-lite-latest > hydrogen > 3.8-flash > flash-latest
  if (/flash-lite|lite/i.test(id)) score += 120;
  else if (g4 === "hydrogen") score += 55;
  else if (/flash/i.test(id)) score += 40;
  else if (g4 === "neon") score += 15;
  else if (g4 === "carbon") score -= 30;

  if (!isPreviewOrExp(id)) score += 14;
  if (/^gemini-flash-lite-latest$/i.test(id)) score += 440;
  else if (/^gemini-flash-latest$/i.test(id)) score += 360;
  if (/exp|experimental/i.test(id)) score -= 25;
  return score;
}

/**
 * Filter raw Google `models.list()` entries strictly to ACTIVE generative chat models
 * (purging 1.x, 2.0, 2.5, 3.5-flash, 3.5-pro, 3.7-flash, 4-argon, 4-live, and non-chat models),
 * enrich capability metadata, and compute ranked default / reasoning / fast picks.
 */
export function normalizeAndRankModels(rawModels: readonly RawListedGeminiModel[]): {
  models: ModelDefinition[];
  recommendedDefault: string;
  recommendedReasoning: string;
  recommendedFast: string;
} {
  const seen = new Set<string>();
  const models: ModelDefinition[] = [];

  for (const raw of rawModels) {
    const id = normalizeModelId(raw.name ?? "");
    if (!id || seen.has(id)) continue;
    if (!isActiveChatModel(id)) continue;

    if (
      raw.supportedActions &&
      raw.supportedActions.length > 0 &&
      !raw.supportedActions.includes("generateContent")
    ) {
      continue;
    }

    seen.add(id);

    const g4 = getGemini4Tier(id);
    const supportsThinking =
      raw.thinking === true ||
      g4 !== null ||
      /(gemini-(?:3|4)|thinking|flash-latest|pro-latest|flash-lite-latest)/i.test(id);
    const speedTier = inferSpeedTier(id);
    const category: ModelDefinition["category"] = /preview|exp/i.test(id)
      ? "preview"
      : g4 === "carbon" || g4 === "neon" || /pro/i.test(id)
        ? "reasoning"
        : /lite/i.test(id)
          ? "fast"
          : "recommended";

    models.push({
      id,
      label: (raw.displayName ?? id).trim().slice(0, 80),
      provider: "gemini",
      category,
      description: (raw.description ?? `Live active Gemini model (${id})`).trim().slice(0, 260),
      contextWindow:
        raw.inputTokenLimit && raw.inputTokenLimit > 0 ? raw.inputTokenLimit : 1_048_576,
      maxOutputTokens:
        raw.outputTokenLimit && raw.outputTokenLimit > 0 ? raw.outputTokenLimit : 65_536,
      supportsVision: true,
      supportsPdf: true,
      supportsAudio: true,
      supportsThinking,
      supportsSearchGrounding: !/exp-image|lite-exp/i.test(id),
      speedTier,
      costTier: inferCostTier(id),
    });
  }

  if (models.length === 0) {
    return {
      models: [...BUILT_IN_MODELS],
      recommendedDefault: DEFAULT_MODEL_ID,
      recommendedReasoning: DEFAULT_REASONING_MODEL_ID,
      recommendedFast: DEFAULT_FAST_MODEL_ID,
    };
  }

  const byDefault = [...models].sort((a, b) => scoreDefaultModel(b) - scoreDefaultModel(a));
  const byReasoning = [...models].sort((a, b) => scoreReasoningModel(b) - scoreReasoningModel(a));
  const byFast = [...models].sort((a, b) => scoreFastModel(b) - scoreFastModel(a));

  const recommendedDefault = byDefault[0]?.id ?? DEFAULT_MODEL_ID;
  const recommendedReasoning = byReasoning[0]?.id ?? recommendedDefault;
  const recommendedFast = byFast[0]?.id ?? recommendedDefault;

  const sortedModels = byDefault.map((m) => ({
    ...m,
    isDefault: m.id === recommendedDefault,
  }));

  return {
    models: sortedModels,
    recommendedDefault,
    recommendedReasoning,
    recommendedFast,
  };
}

/**
 * Fetch live models via official `@google/genai` SDK `ai.models.list()`
 * (supports Google AI Studio `v1beta` and remembers the winning backend).
 */
export async function fetchLiveGeminiModels(
  apiKey: string,
  preferredBackend?: KeyBackend,
  maxItems = 200,
): Promise<{ models: RawListedGeminiModel[]; backend: KeyBackend }> {
  const backends = preferredBackend ? [preferredBackend] : getCandidateBackends(apiKey);
  let lastErr: unknown;

  for (const backend of backends) {
    try {
      const ai = createGeminiClient(apiKey, backend);
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      const collected: RawListedGeminiModel[] = [];

      for await (const model of pager) {
        collected.push({
          name: model.name,
          displayName: model.displayName,
          description: model.description,
          inputTokenLimit: model.inputTokenLimit,
          outputTokenLimit: model.outputTokenLimit,
          supportedActions: model.supportedActions,
          thinking: model.thinking,
        });
        if (collected.length >= maxItems) break;
      }

      if (collected.length > 0) {
        setKeyBackend(apiKey, backend);
        return { models: collected, backend };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr ?? new Error("No live Gemini models returned for this API key.");
}

export function clearSyncCache(): void {
  syncCache.clear();
}

export function getBuiltinSyncFallback(): ModelSyncResult {
  return {
    models: [...BUILT_IN_MODELS],
    recommendedDefault: DEFAULT_MODEL_ID,
    recommendedReasoning: DEFAULT_REASONING_MODEL_ID,
    recommendedFast: DEFAULT_FAST_MODEL_ID,
    syncedAt: Date.now(),
    source: "builtin",
    totalFound: BUILT_IN_MODELS.length,
  };
}

/**
 * Sync live Gemini models directly from Google using a real API key pool.
 * Throws if zero valid keys succeed (never fakes a successful sync!).
 */
export async function syncModelsWithKeyPool(
  keys: readonly ResolvedApiKey[],
  forceRefresh = false,
): Promise<ModelSyncResult> {
  if (keys.length === 0) {
    throw new Error("No API key provided for live model discovery.");
  }

  const poolFingerprint = getKeyFingerprint(keys.map((k) => k.fingerprint).join(","));
  if (!forceRefresh) {
    const cached = syncCache.get(poolFingerprint);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.result, source: "cache" };
    }
  }

  let lastErr: unknown;
  for (const keyEntry of keys) {
    try {
      const { models: raw } = await fetchLiveGeminiModels(keyEntry.key);
      const ranked = normalizeAndRankModels(raw);
      const result: ModelSyncResult = {
        ...ranked,
        syncedAt: Date.now(),
        source: "live",
        keyLabel: keyEntry.label,
        totalFound: ranked.models.length,
      };
      syncCache.set(poolFingerprint, {
        expiresAt: Date.now() + SYNC_CACHE_TTL_MS,
        result,
      });
      return result;
    } catch (err) {
      lastErr = err;
      continue;
    }
  }

  throw lastErr ?? new Error("Failed to discover live Gemini models from Google.");
}
