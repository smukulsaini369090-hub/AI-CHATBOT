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
import {
  buildGenerateConfig,
  isConfigRejectedError,
  stripOptionalConfig,
} from "@/lib/ai/model-capabilities";
import { fetchLiveGeminiModels, normalizeAndRankModels } from "@/lib/ai/model-sync";
import { getBillingStatus } from "@/lib/billing/provider";
import { getCloudSyncConfig } from "@/lib/db/cloud-adapter";
import { getRateLimitBackend } from "@/lib/utils/rate-limiter";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";
import type { KeyHealthStatus, ModelDefinition } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const billing = getBillingStatus();
  const cloudSync = getCloudSyncConfig();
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
      rateLimitBackend: getRateLimitBackend(),
      cloudSyncEnabled: cloudSync.enabled,
      billingMode: billing.mode,
      billingProvider: billing.provider,
      billingNote: billing.checkoutNote,
      licenseVerifierReady: billing.licenseVerifierReady,
      powerCheckoutUrl: billing.powerCheckoutUrl,
      commercialCheckoutUrl: billing.commercialCheckoutUrl,
      supportEmail: billing.supportEmail,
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
 *   1. Calls `ai.models.list()` to discover the EXACT active Gemini models enabled for THAT key
 *      (retired/deprecated models are permanently filtered out!).
 *   2. Ranks the live models automatically (Default / Reasoning / Fast).
 *   3. Probes the top live candidates starting with `recommendedDefault` using a model-safe
 *      config (`thinkingLevel: LOW/MINIMAL`, zero deprecated `temperature`/`topP`/`topK`).
 *   4. Promotes the FIRST actually verified working model and returns the full synced list
 *      in ONE round-trip so the client immediately auto-switches with zero manual sync clicks.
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
          ranked.recommendedDefault,
          ranked.recommendedFast,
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
        const probeConfig = buildGenerateConfig({
          modelId: model,
          maxOutputTokens: 32,
          thinkingEffort: "off",
          includeThoughts: false,
          abortSignal: AbortSignal.timeout(8_000),
        });
        try {
          try {
            await ai.models.generateContent({
              model,
              contents: "OK",
              config: probeConfig,
            });
          } catch (cfgErr) {
            if (!isConfigRejectedError(cfgErr)) throw cfgErr;
            await ai.models.generateContent({
              model,
              contents: "OK",
              config: stripOptionalConfig(probeConfig),
            });
          }
          setKeyBackend(keyEntry.key, backend);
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

  // Always promote the actually verified working model as default when the top pick failed
  const verifiedDefault = firstOk?.model ?? bestSync?.recommendedDefault;
  const promotedSync =
    bestSync && verifiedDefault
      ? {
          ...bestSync,
          recommendedDefault: verifiedDefault,
          models: bestSync.models.map((m) => ({
            ...m,
            isDefault: m.id === verifiedDefault,
          })),
        }
      : bestSync;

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
      ...(promotedSync
        ? {
            syncedModels: promotedSync.models,
            recommendedDefault: promotedSync.recommendedDefault,
            recommendedReasoning: promotedSync.recommendedReasoning,
            recommendedFast: promotedSync.recommendedFast,
            syncedAt: promotedSync.syncedAt,
            totalModelsFound: promotedSync.totalFound,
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
