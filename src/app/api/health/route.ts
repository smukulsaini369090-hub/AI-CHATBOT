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
 * Always tries Google AI Studio (generativelanguage.googleapis.com/v1beta) first.
 * Only tries Vertex AI Express Mode for `AQ.` keys, and never overwrites the real
 * AI Studio error with Vertex's misleading OAuth2 message.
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
    let primaryError: { status: KeyHealthStatus; statusCode: number; message: string } | null = null;

    const backends = getCandidateBackends(keyEntry.key);

    for (let bIdx = 0; bIdx < backends.length; bIdx += 1) {
      const backend = backends[bIdx]!;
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
          const rawMsg = err instanceof Error ? err.message : String(err ?? "");
          const isVertexOAuthRejection =
            backend === "vertex-express" && /api keys are not supported/i.test(rawMsg);

          if (bIdx === 0 && !primaryError) {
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
          if (!isVertexOAuthRejection) lastStatus = "error";
        }
      }

      if (!passed && !backendRejectedKey && lastStatus === "rate_limited") {
        setKeyBackend(keyEntry.key, backend);
        break;
      }
    }

    if (!passed) {
      const chosen = primaryError ?? { status: lastStatus, statusCode: lastStatusCode, message: lastError };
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
