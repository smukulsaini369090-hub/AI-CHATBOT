import { APP_CREATOR, APP_NAME, APP_VERSION } from "@/config/constants";
import { BUILT_IN_MODELS } from "@/config/models";
import {
  createGeminiClient,
  isAccessCodeConfigured,
  isServerKeyConfigured,
  resolveGeminiApiKey,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import { classifyGeminiError } from "@/lib/ai/failover";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";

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

/**
 * POST /api/health — Live Gemini API key validity & latency ping test
 * (used by Settings -> API Key Vault and Nexus Diagnostics HUD).
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }
  if (!verifyAccessPasscode(request.headers)) {
    return createErrorResponse(401, "ACCESS_CODE_REQUIRED", "Invalid or missing workspace access code.", requestId);
  }

  const resolvedKey = resolveGeminiApiKey(request.headers);
  if (!resolvedKey) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "No Gemini API key available to test.",
      requestId,
    );
  }

  const startedAt = Date.now();
  const testModels = ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-flash-latest"];
  const ai = createGeminiClient(resolvedKey.key);
  let lastErr: unknown;

  for (const model of testModels) {
    try {
      const result = await ai.models.generateContent({
        model,
        contents: "Reply with the single word: OK",
        config: {
          maxOutputTokens: 8,
          temperature: 0,
          abortSignal: AbortSignal.timeout(12_000),
        },
      });
      const latencyMs = Date.now() - startedAt;
      return Response.json(
        {
          status: "ok",
          keySource: resolvedKey.source,
          model,
          latencyMs,
          sample: (result.text ?? "OK").trim().slice(0, 16),
          requestId,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (err) {
      lastErr = err;
      const classified = classifyGeminiError(err);
      if (!classified.retryable) {
        return createErrorResponse(classified.statusCode, classified.code, classified.userMessage, requestId);
      }
    }
  }

  const classified = classifyGeminiError(lastErr);
  return createErrorResponse(classified.statusCode, classified.code, classified.userMessage, requestId);
}
