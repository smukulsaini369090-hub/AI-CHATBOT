import {
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import { classifyGeminiError } from "@/lib/ai/failover";
import { syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { checkDistributedRateLimit, getClientIp, logServerEvent } from "@/lib/utils/rate-limiter";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models — Returns live synced models from server key pool (cached 5m).
 * Returns 401 when no server API key is configured (never fakes a live sync).
 */
export async function GET(): Promise<Response> {
  const serverKeys = prioritizeHealthyKeys(resolveGeminiApiKeys(new Headers()));
  if (serverKeys.length === 0) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "Add a Gemini API key to discover live models.",
    );
  }

  try {
    const result = await syncModelsWithKeyPool(serverKeys, false);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    return createErrorResponse(classified.statusCode, classified.code, classified.userMessage);
  }
}

/**
 * POST /api/models — Live model discovery using the client's encrypted BYOK key pool
 * (plus any server keys). Strictly requires at least one real key (returns 401 otherwise).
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

  const rl = await checkDistributedRateLimit(`models:${getClientIp(request.headers)}`);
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
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "No Gemini API key configured. Add a key in Settings -> API Key Vault first.",
      requestId,
    );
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
