import { APP_CREATOR, APP_NAME, APP_VERSION } from "@/config/constants";
import { BUILT_IN_MODELS } from "@/config/models";
import {
  createGeminiClient,
  getServerKeyCount,
  isAccessCodeConfigured,
  isServerKeyConfigured,
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  verifyAccessPasscode,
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
  status: KeyHealthStatus;
  latencyMs?: number;
  model?: string;
  error?: string;
}

/**
 * POST /api/health — Live multi-key validator & latency ping tester.
 * Tests every key in the supplied pool across fallback Gemini models and
 * returns masked per-key health (NEVER echoes raw keys).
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
    const ai = createGeminiClient(keyEntry.key);
    const keyStart = Date.now();
    let passed = false;
    let lastStatus: KeyHealthStatus = "error";
    let lastError = "Key check failed.";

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
        results.push({
          id: keyEntry.id,
          label: keyEntry.label,
          masked: keyEntry.masked,
          source: keyEntry.source,
          status: "ok",
          latencyMs: Date.now() - keyStart,
          model,
        });
        passed = true;
        break;
      } catch (err) {
        const classified = classifyGeminiError(err);
        lastError = classified.userMessage;
        if (classified.code === "INVALID_API_KEY") {
          lastStatus = "invalid";
          break;
        }
        if (classified.isRateLimit) {
          lastStatus = "rate_limited";
          continue;
        }
        lastStatus = "error";
      }
    }

    if (!passed) {
      results.push({
        id: keyEntry.id,
        label: keyEntry.label,
        masked: keyEntry.masked,
        source: keyEntry.source,
        status: lastStatus,
        latencyMs: Date.now() - keyStart,
        error: lastError,
      });
    }
  }

  const firstOk = results.find((r) => r.status === "ok");
  return Response.json(
    {
      status: firstOk ? "ok" : "error",
      healthyCount: results.filter((r) => r.status === "ok").length,
      totalCount: results.length,
      ...(firstOk
        ? {
            keySource: firstOk.source,
            model: firstOk.model,
            latencyMs: firstOk.latencyMs,
          }
        : {}),
      results,
      requestId,
    },
    {
      status: firstOk ? 200 : 401,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
