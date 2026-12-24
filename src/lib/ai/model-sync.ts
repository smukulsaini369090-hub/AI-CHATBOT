import { BUILT_IN_MODELS, DEFAULT_MODEL_ID } from "@/config/models";
import {
  createGeminiClient,
  getCandidateBackends,
  getKeyFingerprint,
  setKeyBackend,
  type KeyBackend,
  type ResolvedApiKey,
} from "@/lib/ai/client";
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

const NON_CHAT_PATTERNS =
  /(embedding|embed|imagen|veo|lyria|aqa|robotics|computer-use|tts|native-audio|whisper|bison|gecko|learnlm|live-preview|dialog|realtime|transcribe|image-generation|image-preview|nano-banana)/i;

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

function inferSpeedTier(id: string): ModelSpeedTier {
  if (/flash-lite|lite|nano/i.test(id)) return "ultra-fast";
  if (/flash/i.test(id)) return "fast";
  if (/pro|ultra|deep/i.test(id)) return "deep";
  return "balanced";
}

function inferCostTier(id: string): ModelDefinition["costTier"] {
  if (/flash-lite|lite|flash/i.test(id)) return "free-friendly";
  if (/pro|ultra/i.test(id)) return "premium";
  return "standard";
}

export function scoreDefaultModel(model: ModelDefinition): number {
  const ver = extractVersionScore(model.id);
  let score = ver * 100;
  if (/flash/i.test(model.id) && !/flash-lite|lite/i.test(model.id)) score += 35;
  else if (/pro/i.test(model.id)) score += 20;
  else if (/flash-lite|lite/i.test(model.id)) score += 12;

  if (!isPreviewOrExp(model.id)) score += 18;
  if (isLatestAlias(model.id)) score += 320; // Beats retired 2.x/2.5/3.0; explicit 3.5+/4.x still rank higher
  if (/exp|experimental/i.test(model.id)) score -= 25;
  if (model.supportsThinking) score += 10;
  if (model.supportsSearchGrounding) score += 8;
  if (ver > 0 && ver < 2.5) score -= 200;
  return score;
}

export function scoreReasoningModel(model: ModelDefinition): number {
  const ver = extractVersionScore(model.id);
  let score = ver * 100;
  if (/pro/i.test(model.id)) score += 45;
  else if (/thinking/i.test(model.id)) score += 35;
  else if (/flash/i.test(model.id) && !/lite/i.test(model.id)) score += 15;
  if (model.supportsThinking) score += 25;
  if (!isPreviewOrExp(model.id)) score += 14;
  if (/pro-latest$/i.test(model.id)) score += 320;
  if (/exp|experimental/i.test(model.id)) score -= 20;
  if (ver > 0 && ver < 2.5) score -= 200;
  return score;
}

export function scoreFastModel(model: ModelDefinition): number {
  const ver = extractVersionScore(model.id);
  let score = ver * 100;
  if (/flash-lite|lite/i.test(model.id)) score += 50;
  else if (/flash/i.test(model.id)) score += 30;
  if (!isPreviewOrExp(model.id)) score += 14;
  if (/flash-lite-latest$/i.test(model.id)) score += 320;
  if (/exp|experimental/i.test(model.id)) score -= 20;
  if (ver > 0 && ver < 2.5) score -= 200;
  return score;
}

/**
 * Filter raw Google `models.list()` entries to usable generative chat models,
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
    const rawName = (raw.name ?? "").trim();
    const id = rawName.replace(/^models\//, "");
    if (!id || seen.has(id)) continue;
    if (!/^gemini-/i.test(id)) continue;
    if (NON_CHAT_PATTERNS.test(id)) continue;

    if (
      raw.supportedActions &&
      raw.supportedActions.length > 0 &&
      !raw.supportedActions.includes("generateContent")
    ) {
      continue;
    }
    const ver = extractVersionScore(id);
    if (ver > 0 && ver < 2.0) continue;

    seen.add(id);

    const supportsThinking =
      raw.thinking === true ||
      /(gemini-(?:2\.5|3|4)|thinking|flash-latest|pro-latest)/i.test(id);
    const speedTier = inferSpeedTier(id);
    const category: ModelDefinition["category"] = /preview|exp/i.test(id)
      ? "preview"
      : /pro/i.test(id)
        ? "reasoning"
        : /lite/i.test(id)
          ? "fast"
          : "recommended";

    models.push({
      id,
      label: (raw.displayName ?? id).trim().slice(0, 80),
      provider: "gemini",
      category,
      description:
        (raw.description ?? `Live synced Gemini model (${id})`).trim().slice(0, 260),
      contextWindow: raw.inputTokenLimit && raw.inputTokenLimit > 0 ? raw.inputTokenLimit : 1_048_576,
      maxOutputTokens: raw.outputTokenLimit && raw.outputTokenLimit > 0 ? raw.outputTokenLimit : 65_536,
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
      recommendedReasoning: "gemini-3.5-pro",
      recommendedFast: "gemini-3.5-flash-lite",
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
    recommendedReasoning: "gemini-3.5-pro",
    recommendedFast: "gemini-3.5-flash-lite",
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
