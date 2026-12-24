import { LANGUAGE_RULES } from "@/config/constants";
import {
  createGeminiClient,
  resolveGeminiApiKey,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import { classifyGeminiError } from "@/lib/ai/failover";
import { checkRateLimit, getClientIp, logServerEvent } from "@/lib/utils/rate-limiter";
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

  const rl = checkRateLimit(`enhance:${getClientIp(request.headers)}`);
  if (!rl.allowed) {
    return createErrorResponse(429, "RATE_LIMITED", "Please wait a moment before enhancing again.", requestId);
  }

  const resolvedKey = resolveGeminiApiKey(request.headers);
  if (!resolvedKey) {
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
  const ai = createGeminiClient(resolvedKey.key);

  const systemInstruction = [
    "You are an expert prompt engineer.",
    "Rewrite the user's draft prompt so it is crystal clear, specific, structured, and yields maximum quality from Gemini.",
    "Preserve the user's exact goal and constraints. Do not answer the prompt and do not add preamble or quotes.",
    LANGUAGE_RULES[languageMode].instruction,
  ].join(" ");

  try {
    const models = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
    let enhanced = "";
    let usedModel = models[0]!;
    let lastError: unknown;

    for (const model of models) {
      try {
        usedModel = model;
        const result = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            temperature: 0.4,
            maxOutputTokens: 1024,
            abortSignal: AbortSignal.timeout(15_000),
          },
        });
        enhanced = (result.text ?? "").trim();
        if (enhanced) break;
      } catch (err) {
        lastError = err;
        const classified = classifyGeminiError(err);
        if (!classified.retryable) throw err;
      }
    }

    if (!enhanced) {
      throw lastError ?? new Error("Empty enhancement result.");
    }

    logServerEvent({
      level: "info",
      event: "prompt_enhanced",
      requestId,
      model: usedModel,
      latencyMs: Date.now() - startedAt,
      status: 200,
    });

    return Response.json(
      { enhanced, model: usedModel, requestId },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const classified = classifyGeminiError(err);
    return createErrorResponse(classified.statusCode, classified.code, classified.userMessage, requestId);
  }
}
