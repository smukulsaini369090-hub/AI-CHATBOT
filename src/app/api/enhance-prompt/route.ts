import { LANGUAGE_RULES } from "@/config/constants";
import {
  createGeminiClient,
  getCandidateBackends,
  markKeyCooldown,
  markKeyModelCooldown,
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  setKeyBackend,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import { buildRotationPlan, classifyGeminiError } from "@/lib/ai/failover";
import {
  buildGenerateConfig,
  isConfigRejectedError,
  stripOptionalConfig,
} from "@/lib/ai/model-capabilities";
import { syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { checkDistributedRateLimit, getClientIp, logServerEvent } from "@/lib/utils/rate-limiter";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";
import { enhancePromptRequestSchema } from "@/lib/utils/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }
  if (!verifyAccessPasscode(request.headers)) {
    return createErrorResponse(401, "ACCESS_CODE_REQUIRED", "Invalid or missing workspace access code.", requestId);
  }

  const rl = await checkDistributedRateLimit(`enhance:${getClientIp(request.headers)}`);
  if (!rl.allowed) {
    return createErrorResponse(429, "RATE_LIMITED", "Please wait a moment before enhancing again.", requestId);
  }

  const keys = prioritizeHealthyKeys(resolveGeminiApiKeys(request.headers));
  if (keys.length === 0) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "Configure a Gemini API key to use Magic Prompt Enhancer.",
      requestId,
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return createErrorResponse(400, "INVALID_JSON", "Malformed JSON body.", requestId);
  }

  const parsed = enhancePromptRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return createErrorResponse(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid prompt input.",
      requestId,
    );
  }

  const { prompt, languageMode } = parsed.data;
  const systemInstruction = [
    "You are an expert prompt engineer.",
    "Rewrite the user's draft prompt so it is crystal clear, specific, structured, and yields maximum quality from Gemini.",
    "Preserve the user's exact goal and constraints. Do not answer the prompt and do not add preamble or quotes.",
    LANGUAGE_RULES[languageMode].instruction,
  ].join(" ");

  let models = ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-flash-latest"];
  try {
    const live = await syncModelsWithKeyPool(keys, false);
    if (live.models.length > 0) {
      models = Array.from(
        new Set([live.recommendedFast, live.recommendedDefault, ...live.models.slice(0, 3).map((m) => m.id)]),
      );
    }
  } catch {
    // Fallback to modern defaults
  }
  const plan = buildRotationPlan(models, keys, true).slice(0, 12);
  let lastError: unknown;

  for (const slot of plan) {
    try {
      const backends = getCandidateBackends(slot.key.key);
      let enhanced = "";
      let primaryOpenErr: unknown;
      let lastOpenErr: unknown;

      for (let bIdx = 0; bIdx < backends.length; bIdx += 1) {
        const backend = backends[bIdx]!;
        try {
          const ai = createGeminiClient(slot.key.key, backend);
          const config = buildGenerateConfig({
            modelId: slot.model,
            systemInstruction,
            temperature: 0.4,
            maxOutputTokens: 1024,
            thinkingEffort: "off",
            includeThoughts: false,
            abortSignal: AbortSignal.timeout(15_000),
          });
          let result;
          try {
            result = await ai.models.generateContent({
              model: slot.model,
              contents: prompt,
              config,
            });
          } catch (cfgErr) {
            if (!isConfigRejectedError(cfgErr)) throw cfgErr;
            result = await ai.models.generateContent({
              model: slot.model,
              contents: prompt,
              config: stripOptionalConfig(config),
            });
          }
          setKeyBackend(slot.key.key, backend);
          enhanced = (result.text ?? "").trim();
          primaryOpenErr = undefined;
          lastOpenErr = undefined;
          break;
        } catch (openErr) {
          if (bIdx === 0) primaryOpenErr = openErr;
          const rawMsg = openErr instanceof Error ? openErr.message : String(openErr ?? "");
          const isVertexOAuth =
            backend === "vertex-express" && /api keys are not supported/i.test(rawMsg);
          if (!isVertexOAuth) lastOpenErr = openErr;
          if (classifyGeminiError(openErr).code !== "INVALID_API_KEY") {
            throw openErr;
          }
        }
      }
      if (primaryOpenErr || lastOpenErr) throw primaryOpenErr ?? lastOpenErr;
      if (!enhanced) continue;

      logServerEvent({
        level: "info",
        event: "prompt_enhanced",
        requestId,
        model: slot.model,
        latencyMs: Date.now() - startedAt,
        status: 200,
      });

      return Response.json(
        { enhanced, model: slot.model, keyLabel: slot.key.label, requestId },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (err) {
      lastError = err;
      const classified = classifyGeminiError(err);
      if (classified.code === "INVALID_API_KEY") {
        markKeyCooldown(slot.key.key, 10 * 60_000, classified.code);
        continue;
      }
      if (classified.isRateLimit) {
        markKeyModelCooldown(slot.key.key, slot.model, 90_000, classified.code);
        continue;
      }
      if (!classified.retryable) break;
    }
  }

  const classified = classifyGeminiError(lastError);
  return createErrorResponse(classified.statusCode, classified.code, classified.userMessage, requestId);
}
