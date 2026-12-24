import {
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import { classifyGeminiError } from "@/lib/ai/failover";
import { getBuiltinSyncFallback, syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { checkRateLimit, getClientIp, logServerEvent } from "@/lib/utils/rate-limiter";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models — Returns live synced models from server key pool (cached 5m),
 * or falls back cleanly to the built-in Gemini registry when no server key is set.
 */
export async function GET(): Promise<Response> {
  const serverKeys = prioritizeHealthyKeys(resolveGeminiApiKeys(new Headers()));
  if (serverKeys.length === 0) {
    return Response.json(getBuiltinSyncFallback(), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const result = await syncModelsWithKeyPool(serverKeys, false);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(getBuiltinSyncFallback(), {
      headers: { "Cache-Control": "no-store" },
    });
  }
}

/**
 * POST /api/models — Live model sync using the client's encrypted BYOK key pool
 * (plus any server keys) with automatic key rotation and force-refresh option.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }
  if (!verifyAccessPasscode(request.headers)) {
    return createErrorResponse(401, "ACCESS_CODE_REQUIRED", "Invalid or missing workspace access code.", requestId);
  }

  const rl = checkRateLimit(`models:${getClientIp(request.headers)}`);
  if (!rl.allowed) {
    return createErrorResponse(429, "RATE_LIMITED", "Too many model sync requests. Wait a few seconds.", requestId);
  }

  let forceRefresh = false;
  try {
    const body = (await request.json()) as { force?: boolean } | null;
    forceRefresh = Boolean(body?.force);
  } catch {
    forceRefresh = false;
  }

  const keys = prioritizeHealthyKeys(resolveGeminiApiKeys(request.headers));
  if (keys.length === 0) {
    return Response.json(getBuiltinSyncFallback(), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const result = await syncModelsWithKeyPool(keys, forceRefresh);
    logServerEvent({
      level: "info",
      event: "models_synced",
      requestId,
      model: result.recommendedDefault,
      latencyMs: Date.now() - startedAt,
      status: 200,
    });
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    return createErrorResponse(classified.statusCode, classified.code, classified.userMessage, requestId);
  }
}
