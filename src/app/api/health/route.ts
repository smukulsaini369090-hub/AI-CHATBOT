import { APP_CREATOR, APP_NAME, APP_VERSION } from "@/config/constants";
import { BUILT_IN_MODELS } from "@/config/models";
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
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";
import type { KeyHealthStatus } from "@/types";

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
 * POST /api/health — Live multi-key validator & latency ping tester.
 * Automatically probes BOTH Google AI Studio (generativelanguage.googleapis.com)
 * and Vertex AI Express Mode (aiplatform.googleapis.com), caching the working
 * backend per SHA-256 fingerprint, and returning actionable sanitized errors.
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

  const testModels = ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-flash-latest"];
  const results: TestedKeyResult[] = [];

  for (const keyEntry of keys) {
    const keyStart = Date.now();
    let passed = false;
    let lastStatus: KeyHealthStatus = "error";
    let lastStatusCode = 401;
    let lastError = "Key check failed.";

    const backends = getCandidateBackends(keyEntry.key);

    for (const backend of backends) {
      if (passed) break;
      const ai = createGeminiClient(keyEntry.key, backend);
      let backendRejectedKey = false;

      for (const model of testModels) {
        try {
          await ai.models.generateContent({
            model,
            contents: "Reply with the single word: OK",
            config: {
              maxOutputTokens: 8,
              temperature: 0,
              abortSignal: AbortSignal.timeout(12_000),
            },
          });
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
          lastError = classified.userMessage;
          lastStatusCode = classified.statusCode;

          if (classified.code === "INVALID_API_KEY") {
            lastStatus = "invalid";
            backendRejectedKey = true;
            break; // Try next backend (e.g. vertex-express) instead of more models
          }
          if (classified.isRateLimit) {
            lastStatus = "rate_limited";
            continue;
          }
          lastStatus = "error";
        }
      }

      if (!passed && !backendRejectedKey && lastStatus === "rate_limited") {
        // Valid key on this backend, just rate-limited right now
        setKeyBackend(keyEntry.key, backend);
        break;
      }
    }

    if (!passed) {
      results.push({
        id: keyEntry.id,
        label: keyEntry.label,
        masked: keyEntry.masked,
        source: keyEntry.source,
        status: lastStatus,
        statusCode: lastStatusCode,
        latencyMs: Date.now() - keyStart,
        error: lastError,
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
      results,
      requestId,
    },
    {
      status: responseStatus,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
