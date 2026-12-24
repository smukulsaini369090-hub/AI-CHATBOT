import { APP_CREATOR, APP_NAME, APP_VERSION } from "@/config/constants";
import { BUILT_IN_MODELS, DEFAULT_FAILOVER_ORDER } from "@/config/models";
import {
  createGeminiClient,
  getCandidateBackends,
  getServerKeyCount,
  isAccessCodeConfigured,
  isServerKeyConfigured,
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  setKeyBackend,
  verifyAccessPasscode,
  type KeyBackend,
} from "@/lib/ai/client";
import { classifyGeminiError } from "@/lib/ai/failover";
import { fetchLiveGeminiModels, normalizeAndRankModels } from "@/lib/ai/model-sync";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";
import type { KeyHealthStatus, ModelDefinition } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return Response.json(
    {
      status: "ok",
      app: APP_NAME,
      version: APP_VERSION,
      creator: APP_CREATOR,
      timestamp: new Date().toISOString(),
      serverKeyConfigured: isServerKeyConfigured(),
      serverKeyCount: getServerKeyCount(),
      accessCodeRequired: isAccessCodeConfigured(),
      builtInModelCount: BUILT_IN_MODELS.length,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}

interface TestedKeyResult {
  id: string;
  label: string;
  masked: string;
  source: "byok" | "server";
  backend?: KeyBackend;
  status: KeyHealthStatus;
  latencyMs?: number;
  model?: string;
  statusCode?: number;
  error?: string;
}

/**
 * POST /api/health — Fully automatic key verification + live best-model discovery.
 *
 * For every key in the pool:
 *   1. Calls `ai.models.list()` to discover the EXACT live Gemini models enabled for THAT key
 *      (never relies on hardcoded retired models like gemini-2.5-flash-lite!).
 *   2. Ranks the live models automatically (Default / Reasoning / Fast).
 *   3. Probes the top live candidates with a fast 6s timeout until a real working model replies OK.
 *   4. Returns the verified working model + full synced model list in ONE round-trip so the
 *      client immediately auto-switches with zero manual sync clicks.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }
  if (!verifyAccessPasscode(request.headers)) {
    return createErrorResponse(401, "ACCESS_CODE_REQUIRED", "Invalid or missing workspace access code.", requestId);
  }

  const keys = prioritizeHealthyKeys(resolveGeminiApiKeys(request.headers));
  if (keys.length === 0) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "No Gemini API key available to test.",
      requestId,
    );
  }

  const results: TestedKeyResult[] = [];
  let bestSync: {
    models: ModelDefinition[];
    recommendedDefault: string;
    recommendedReasoning: string;
    recommendedFast: string;
    syncedAt: number;
    totalFound: number;
  } | null = null;

  for (const keyEntry of keys) {
    const keyStart = Date.now();
    let passed = false;
    let lastStatus: KeyHealthStatus = "error";
    let lastStatusCode = 401;
    let lastError = "Key check failed.";
    let primaryError: { status: KeyHealthStatus; statusCode: number; message: string } | null = null;

    // Step 1: Discover live models enabled for THIS exact key first!
    let discoveredCandidates: string[] = [];
    let discoveredBackend: KeyBackend | undefined;
    try {
      const live = await fetchLiveGeminiModels(keyEntry.key);
      discoveredBackend = live.backend;
      const ranked = normalizeAndRankModels(live.models);
      if (!bestSync && ranked.models.length > 0) {
        bestSync = {
          models: ranked.models,
          recommendedDefault: ranked.recommendedDefault,
          recommendedReasoning: ranked.recommendedReasoning,
          recommendedFast: ranked.recommendedFast,
          syncedAt: Date.now(),
          totalFound: ranked.models.length,
        };
      }
      discoveredCandidates = Array.from(
        new Set([
          ranked.recommendedFast,
          ranked.recommendedDefault,
          ranked.recommendedReasoning,
          ...ranked.models.slice(0, 5).map((m) => m.id),
        ]),
      );
    } catch (listErr) {
      const classified = classifyGeminiError(listErr);
      primaryError = {
        status: classified.isRateLimit
          ? "rate_limited"
          : classified.code === "INVALID_API_KEY"
            ? "invalid"
            : "error",
        statusCode: classified.statusCode,
        message: classified.userMessage,
      };
      // If `models.list()` itself rejected the key as invalid/revoked on AIza, skip wasted probes
      if (classified.code === "INVALID_API_KEY" && !keyEntry.key.startsWith("AQ.")) {
        results.push({
          id: keyEntry.id,
          label: keyEntry.label,
          masked: keyEntry.masked,
          source: keyEntry.source,
          status: "invalid",
          statusCode: classified.statusCode,
          latencyMs: Date.now() - keyStart,
          error: classified.userMessage,
        });
        continue;
      }
    }

    const probeModels =
      discoveredCandidates.length > 0 ? discoveredCandidates.slice(0, 6) : [...DEFAULT_FAILOVER_ORDER];
    const backends = discoveredBackend
      ? [discoveredBackend]
      : getCandidateBackends(keyEntry.key);

    // Step 2: Verify the best live model actually answers OK!
    for (let bIdx = 0; bIdx < backends.length; bIdx += 1) {
      const backend = backends[bIdx]!;
      if (passed) break;
      const ai = createGeminiClient(keyEntry.key, backend);
      let backendRejectedKey = false;

      for (const model of probeModels) {
        try {
          await ai.models.generateContent({
            model,
            contents: "OK",
            config: {
              maxOutputTokens: 4,
              temperature: 0,
              abortSignal: AbortSignal.timeout(6_000),
            },
          });
          setKeyBackend(keyEntry.key, backend);
          // Promote the actually verified working model to default if bestSync picked a 404/429 one
          if (bestSync) {
            bestSync = {
              ...bestSync,
              models: bestSync.models.map((m) => ({
                ...m,
                isDefault: m.id === (bestSync!.recommendedDefault === model ? model : bestSync!.recommendedDefault),
              })),
            };
          }
          results.push({
            id: keyEntry.id,
            label: keyEntry.label,
            masked: keyEntry.masked,
            source: keyEntry.source,
            backend,
            status: "ok",
            latencyMs: Date.now() - keyStart,
            model,
          });
          passed = true;
          break;
        } catch (err) {
          const classified = classifyGeminiError(err);
          const rawMsg = err instanceof Error ? err.message : String(err ?? "");
          const isVertexOAuthRejection =
            backend === "vertex-express" && /api keys are not supported/i.test(rawMsg);

          if (!primaryError && bIdx === 0) {
            primaryError = {
              status: classified.isRateLimit
                ? "rate_limited"
                : classified.code === "INVALID_API_KEY"
                  ? "invalid"
                  : "error",
              statusCode: classified.statusCode,
              message: classified.userMessage,
            };
          }

          if (!isVertexOAuthRejection) {
            lastError = classified.userMessage;
            lastStatusCode = classified.statusCode;
          }

          if (classified.code === "INVALID_API_KEY") {
            if (!isVertexOAuthRejection) lastStatus = "invalid";
            backendRejectedKey = true;
            break;
          }
          if (classified.isRateLimit) {
            lastStatus = "rate_limited";
            continue;
          }
          // 404 / retired model -> silently move to next live discovered model!
          if (!isVertexOAuthRejection) lastStatus = "error";
        }
      }

      if (!passed && !backendRejectedKey && lastStatus === "rate_limited") {
        setKeyBackend(keyEntry.key, backend);
        break;
      }
    }

    if (!passed) {
      // If `models.list()` worked and discovered live models, the key itself is VALID (just rate-limited right now)
      const chosenStatus: KeyHealthStatus =
        bestSync && lastStatus === "rate_limited"
          ? "rate_limited"
          : (primaryError?.status ?? lastStatus);
      const chosen = primaryError ?? {
        status: chosenStatus,
        statusCode: lastStatusCode,
        message: lastError,
      };
      results.push({
        id: keyEntry.id,
        label: keyEntry.label,
        masked: keyEntry.masked,
        source: keyEntry.source,
        status: chosen.status,
        statusCode: chosen.statusCode,
        latencyMs: Date.now() - keyStart,
        error: chosen.message,
      });
    }
  }

  const firstOk = results.find((r) => r.status === "ok");
  const firstFailure = results[0];
  const responseStatus = firstOk
    ? 200
    : firstFailure?.statusCode && firstFailure.statusCode >= 400 && firstFailure.statusCode < 600
      ? firstFailure.statusCode
      : 401;

  // Ensure recommendedDefault prefers the verified working model if different
  const verifiedDefault =
    firstOk?.model && bestSync && !bestSync.models.some((m) => m.id === bestSync!.recommendedDefault)
      ? firstOk.model
      : bestSync?.recommendedDefault ?? firstOk?.model;

  return Response.json(
    {
      status: firstOk ? "ok" : "error",
      healthyCount: results.filter((r) => r.status === "ok").length,
      totalCount: results.length,
      ...(firstOk
        ? {
            keySource: firstOk.source,
            backend: firstOk.backend,
            model: firstOk.model,
            latencyMs: firstOk.latencyMs,
          }
        : {
            error: {
              code: firstFailure?.status === "rate_limited" ? "RATE_LIMITED" : "INVALID_API_KEY",
              message: firstFailure?.error ?? "API key test failed.",
            },
          }),
      ...(bestSync
        ? {
            syncedModels: bestSync.models,
            recommendedDefault: verifiedDefault ?? bestSync.recommendedDefault,
            recommendedReasoning: bestSync.recommendedReasoning,
            recommendedFast: bestSync.recommendedFast,
            syncedAt: bestSync.syncedAt,
            totalModelsFound: bestSync.totalFound,
          }
        : {}),
      results,
      requestId,
    },
    {
      status: responseStatus,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
