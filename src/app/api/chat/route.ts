import { CORE_IDENTITY_RULE, LIMITS } from "@/config/constants";
import { resolveModel, selectAutoRoutedModel } from "@/config/models";
import {
  createGeminiClient,
  getCandidateBackends,
  markKeyCooldown,
  markKeyModelCooldown,
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  setKeyBackend,
  verifyAccessPasscode,
  type KeyBackend,
  type ResolvedApiKey,
} from "@/lib/ai/client";
import {
  buildFailoverQueue,
  buildRotationPlan,
  classifyGeminiError,
  createFailoverAttempt,
  getBackoffDelayMs,
  markModelCooldown,
  sleepWithAbort,
} from "@/lib/ai/failover";
import {
  mergeGroundingMetadata,
  normalizeGroundingMetadata,
  type RawGeminiGroundingMetadata,
} from "@/lib/ai/grounding";
import {
  buildGenerateConfig,
  isConfigRejectedError,
  isModelDeprecated,
  stripOptionalConfig,
} from "@/lib/ai/model-capabilities";
import { syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { serializeMessagesForGemini } from "@/lib/ai/prompt-compiler";
import {
  formatSseEvent,
  formatSseHeartbeat,
  SSE_RESPONSE_HEADERS,
} from "@/lib/ai/sse";
import {
  extractCandidateParts,
  ThinkTagStreamSplitter,
} from "@/lib/ai/thinking";
import {
  checkDistributedRateLimit,
  getClientIp,
  logServerEvent,
} from "@/lib/utils/rate-limiter";
import {
  createErrorResponse,
  formatPublicErrorMessage,
  isAllowedOrigin,
} from "@/lib/utils/security";
import { chatApiRequestSchema, verifyMagicBytes } from "@/lib/utils/validators";
import type { GroundingMetadata, ModelDefinition, TokenUsage } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function decodeBase64Prefix(base64: string, maxBytes = 16): Uint8Array | null {
  try {
    const cleaned = base64.includes(",") ? base64.split(",")[1] ?? "" : base64;
    const prefixChars = Math.ceil((maxBytes * 4) / 3) + 4;
    const buf = Buffer.from(cleaned.slice(0, prefixChars), "base64");
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }

  if (!verifyAccessPasscode(request.headers)) {
    return createErrorResponse(
      401,
      "ACCESS_CODE_REQUIRED",
      "Invalid or missing workspace access code.",
      requestId,
    );
  }

  const clientIp = getClientIp(request.headers);
  const rateLimit = await checkDistributedRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return createErrorResponse(
      429,
      "RATE_LIMITED",
      "Too many requests. Please wait a few seconds before sending again.",
      requestId,
      {
        "Retry-After": String(Math.ceil(rateLimit.resetMs / 1000)),
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": "0",
      },
    );
  }

  const rawKeyPool = resolveGeminiApiKeys(request.headers);
  if (rawKeyPool.length === 0) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "No Gemini API key configured. Add GEMINI_API_KEY / GEMINI_API_KEYS on the server or add keys in Settings -> API Key Vault.",
      requestId,
    );
  }

  const maxBytes = Number.parseInt(
    process.env.MAX_CHAT_PAYLOAD_BYTES ?? String(LIMITS.MAX_TOTAL_PAYLOAD_BYTES),
    10,
  );
  const contentLength = Number.parseInt(request.headers.get("content-length") ?? "0", 10);
  if (contentLength > maxBytes) {
    return createErrorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      `Request exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB). Remove large attachments and retry.`,
      requestId,
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return createErrorResponse(400, "INVALID_BODY", "Unable to read request body.", requestId);
  }

  if (rawBody.length > maxBytes) {
    return createErrorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "Request payload exceeds maximum allowed size.",
      requestId,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return createErrorResponse(400, "INVALID_JSON", "Malformed JSON request payload.", requestId);
  }

  const validated = chatApiRequestSchema.safeParse(parsedJson);
  if (!validated.success) {
    return createErrorResponse(
      400,
      "VALIDATION_ERROR",
      validated.error.issues[0]?.message ?? "Invalid chat request parameters.",
      requestId,
    );
  }

  const body = validated.data;
  const keyRotationEnabled = body.keyRotation ?? true;

  // Verify magic bytes on inline image/PDF binary payloads
  let requiresVision = false;
  let requiresPdf = false;
  let requiresAudio = false;

  for (const msg of body.messages) {
    for (const att of msg.attachments ?? []) {
      if (att.kind === "image") requiresVision = true;
      if (att.kind === "pdf") requiresPdf = true;
      if (att.kind === "audio") requiresAudio = true;

      if (att.base64Data && (att.kind === "image" || att.kind === "pdf")) {
        const prefix = decodeBase64Prefix(att.base64Data, 16);
        if (!prefix || !verifyMagicBytes(prefix, att.mimeType)) {
          return createErrorResponse(
            400,
            "INVALID_ATTACHMENT_TYPE",
            `Attachment "${att.name}" content does not match declared MIME type (${att.mimeType}).`,
            requestId,
          );
        }
      }
    }
  }

  // Auto-discover active live models enabled for this key pool (cached 5m) so any
  // retired/deprecated model ID is automatically upgraded without user clicks.
  let liveModels: ModelDefinition[] = [];
  let liveFallbackIds = (body.fallbackModelIds ?? []).filter((id) => !isModelDeprecated(id));
  let effectivePrimaryModel = body.modelId;
  let autoSwitchedBestModel = false;
  let bestDefaultId: string | undefined;
  let bestReasoningId: string | undefined;
  let bestFastId: string | undefined;

  try {
    const liveSync = await syncModelsWithKeyPool(rawKeyPool, false);
    if (liveSync.models.length > 0) {
      liveModels = liveSync.models;
      bestDefaultId = liveSync.recommendedDefault;
      bestReasoningId = liveSync.recommendedReasoning;
      bestFastId = liveSync.recommendedFast;
      const liveSet = new Set(liveSync.models.map((m) => m.id));
      liveFallbackIds = Array.from(
        new Set([
          liveSync.recommendedDefault,
          liveSync.recommendedFast,
          liveSync.recommendedReasoning,
          ...liveSync.models.slice(0, 6).map((m) => m.id),
          ...liveFallbackIds,
        ]),
      );
      if (isModelDeprecated(effectivePrimaryModel) || !liveSet.has(effectivePrimaryModel)) {
        effectivePrimaryModel = liveSync.recommendedDefault;
        autoSwitchedBestModel = true;
      }
    }
  } catch {
    // Non-fatal: continue with built-in active failover queue; actual request surfaces any auth error
  }

  const lastUserPrompt = [...body.messages].reverse().find((m) => m.role === "user")?.text ?? "";
  if (body.autoRouter) {
    effectivePrimaryModel = selectAutoRoutedModel({
      promptText: lastUserPrompt,
      hasAttachments: requiresVision || requiresPdf || requiresAudio,
      deepResearch: Boolean(body.deepResearch),
      thinkingEffort: body.thinkingEffort,
      bestDefaultId,
      bestReasoningId,
      bestFastId,
    });
    autoSwitchedBestModel = true;
  }

  const modelQueue = buildFailoverQueue({
    primaryModelId: effectivePrimaryModel,
    autoFailover: body.autoFailover ?? true,
    customFallbackIds: liveFallbackIds,
    syncedModels: liveModels,
    requiresVision,
    requiresPdf,
    requiresAudio,
  });

  const orderedKeys = prioritizeHealthyKeys(rawKeyPool, effectivePrimaryModel);
  const rotationPlan = buildRotationPlan<ResolvedApiKey>(
    modelQueue,
    orderedKeys,
    keyRotationEnabled,
  );

  // Guard runaway attempts when user has 10 keys × 5 models
  const maxAttempts = Math.min(rotationPlan.length, 24);
  const boundedPlan = rotationPlan.slice(0, maxAttempts);

  const geminiContents = serializeMessagesForGemini(body.messages);
  if (geminiContents.length === 0) {
    return createErrorResponse(400, "EMPTY_MESSAGES", "Conversation requires at least one user message.", requestId);
  }

  const systemInstruction = body.systemInstruction.trim() || CORE_IDENTITY_RULE;
  const timeoutMs = Number.parseInt(
    process.env.GEMINI_TIMEOUT_MS ?? String(LIMITS.DEFAULT_TIMEOUT_MS),
    10,
  );

  const abortController = new AbortController();
  const timeoutHandle = setTimeout(() => abortController.abort("timeout"), Math.max(10_000, timeoutMs));
  request.signal.addEventListener("abort", () => abortController.abort("client_disconnect"), {
    once: true,
  });

  const firstKey = boundedPlan[0]?.key ?? rawKeyPool[0]!;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (bytes: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(bytes);
        } catch {
          closed = true;
        }
      };

      const heartbeat = setInterval(() => {
        if (!closed && !abortController.signal.aborted) {
          safeEnqueue(formatSseHeartbeat());
        }
      }, 15_000);

      let failoverCount = 0;
      let activeModel = boundedPlan[0]?.model ?? effectivePrimaryModel;
      let activeKey = firstKey;
      const deadKeyFingerprints = new Set<string>();
      const deadModels = new Set<string>();

      try {
        if (body.deepResearch) {
          safeEnqueue(
            formatSseEvent({
              type: "status",
              phase: "planning",
              label: "Planning multi-angle research...",
            }),
          );
        }

        let succeeded = false;
        let lastErrorMessage = "All API keys and Gemini engines failed to respond.";
        let lastErrorCode = "GEMINI_ERROR";
        let lastStatusCode = 502;
        let attemptCounter = 0;

        for (let i = 0; i < boundedPlan.length; i += 1) {
          if (abortController.signal.aborted) break;

          const candidateSlot = boundedPlan[i]!;
          if (deadKeyFingerprints.has(candidateSlot.key.fingerprint)) continue;
          if (deadModels.has(candidateSlot.model)) continue;

          activeModel = candidateSlot.model;
          activeKey = candidateSlot.key;
          attemptCounter += 1;

          const modelDef = resolveModel(activeModel, [], liveModels);
          const thinkingSupported = modelDef.supportsThinking;
          const searchSupported = modelDef.supportsSearchGrounding;

          const config = buildGenerateConfig({
            modelId: activeModel,
            systemInstruction,
            temperature: body.temperature,
            topP: body.topP,
            topK: body.topK,
            maxOutputTokens: body.maxOutputTokens,
            thinkingEffort: body.thinkingEffort,
            thinkingSupported,
            searchEnabled: body.searchEnabled,
            searchSupported,
            jsonMode: body.jsonMode,
            stopSequences: body.stopSequences,
            seed: body.seed,
            abortSignal: abortController.signal,
          });

          safeEnqueue(
            formatSseEvent({
              type: "meta",
              requestId,
              model: activeModel,
              keyLabel: activeKey.label,
              resolvedFromAutoRouter: Boolean(body.autoRouter || autoSwitchedBestModel),
              thinkingSupported,
              searchSupported: Boolean(body.searchEnabled && searchSupported),
            }),
          );

          if (body.searchEnabled && searchSupported) {
            safeEnqueue(
              formatSseEvent({
                type: "status",
                phase: "searching",
                label: "Checking live Google Search...",
              }),
            );
          }

          const candidateBackends: KeyBackend[] = getCandidateBackends(activeKey.key);
          const xmlSplitter = new ThinkTagStreamSplitter();
          let emittedAnyOutput = false;
          let ttftMs: number | undefined;
          let mergedGrounding: GroundingMetadata | null = null;
          let finalUsage: TokenUsage | null = null;
          let finishReason: string | undefined;
          const attemptStart = Date.now();

          try {
            let winningBackend: KeyBackend = candidateBackends[0] ?? "gemini";
            let streamOpened = false;
            let primaryOpenErr: unknown;
            let lastOpenErr: unknown;
            let responseStream: Awaited<ReturnType<ReturnType<typeof createGeminiClient>["models"]["generateContentStream"]>> | null = null;

            for (let bIdx = 0; bIdx < candidateBackends.length; bIdx += 1) {
              const backend = candidateBackends[bIdx]!;
              try {
                const ai = createGeminiClient(activeKey.key, backend);
                try {
                  responseStream = await ai.models.generateContentStream({
                    model: activeModel,
                    contents: geminiContents,
                    config,
                  });
                } catch (cfgErr) {
                  if (!isConfigRejectedError(cfgErr)) throw cfgErr;
                  // Auto-recover from future model parameter schema changes
                  responseStream = await ai.models.generateContentStream({
                    model: activeModel,
                    contents: geminiContents,
                    config: stripOptionalConfig(config),
                  });
                }
                winningBackend = backend;
                setKeyBackend(activeKey.key, backend);
                streamOpened = true;
                break;
              } catch (openErr) {
                if (bIdx === 0) primaryOpenErr = openErr;
                const rawMsg = openErr instanceof Error ? openErr.message : String(openErr ?? "");
                const isVertexOAuth =
                  backend === "vertex-express" && /api keys are not supported/i.test(rawMsg);
                if (!isVertexOAuth) lastOpenErr = openErr;
                const openClassified = classifyGeminiError(openErr);
                if (openClassified.code !== "INVALID_API_KEY") {
                  throw openErr;
                }
              }
            }

            if (!streamOpened || !responseStream) {
              throw primaryOpenErr ?? lastOpenErr ?? new Error("Unable to authenticate with Gemini API.");
            }
            void winningBackend;

            for await (const chunk of responseStream) {
              if (abortController.signal.aborted) break;

              const candidate = chunk.candidates?.[0];
              if (candidate?.finishReason) {
                finishReason = String(candidate.finishReason);
              }

              const rawGrounding = candidate?.groundingMetadata as
                | RawGeminiGroundingMetadata
                | undefined;
              const normalized = normalizeGroundingMetadata(rawGrounding);
              if (normalized) {
                mergedGrounding = mergeGroundingMetadata(mergedGrounding, normalized);
                safeEnqueue(formatSseEvent({ type: "grounding", metadata: mergedGrounding }));
              }

              const parts = candidate?.content?.parts as
                | readonly { text?: string; thought?: boolean }[]
                | undefined;
              const split = parts?.length
                ? extractCandidateParts(parts, xmlSplitter)
                : chunk.text
                  ? xmlSplitter.push(chunk.text)
                  : { thoughts: "", answer: "" };

              if (split.thoughts) {
                if (!emittedAnyOutput && ttftMs === undefined) {
                  ttftMs = Date.now() - attemptStart;
                }
                emittedAnyOutput = true;
                safeEnqueue(formatSseEvent({ type: "thought", text: split.thoughts }));
              }

              if (split.answer) {
                if (ttftMs === undefined) {
                  ttftMs = Date.now() - attemptStart;
                }
                emittedAnyOutput = true;
                safeEnqueue(formatSseEvent({ type: "token", text: split.answer }));
              }

              if (chunk.usageMetadata) {
                const um = chunk.usageMetadata;
                const elapsedSec = Math.max(0.05, (Date.now() - attemptStart) / 1000);
                const outputTokens = um.candidatesTokenCount ?? 0;
                const thoughtTokens = um.thoughtsTokenCount ?? 0;
                finalUsage = {
                  promptTokens: um.promptTokenCount ?? 0,
                  outputTokens,
                  thoughtTokens,
                  totalTokens: um.totalTokenCount ?? (um.promptTokenCount ?? 0) + outputTokens + thoughtTokens,
                  ...(ttftMs !== undefined ? { ttftMs } : {}),
                  totalLatencyMs: Date.now() - attemptStart,
                  tokensPerSecond: Math.round(((outputTokens + thoughtTokens) / elapsedSec) * 10) / 10,
                };
              }
            }

            const flushed = xmlSplitter.flush();
            if (flushed.thoughts) {
              emittedAnyOutput = true;
              safeEnqueue(formatSseEvent({ type: "thought", text: flushed.thoughts }));
            }
            if (flushed.answer) {
              emittedAnyOutput = true;
              safeEnqueue(formatSseEvent({ type: "token", text: flushed.answer }));
            }

            if (abortController.signal.aborted) {
              safeEnqueue(formatSseEvent({ type: "done", finishReason: "ABORTED" }));
              succeeded = true;
              break;
            }

            if (!emittedAnyOutput && !finishReason) {
              throw new Error("503 Empty response stream received from model.");
            }

            // Mark this key healthy for UI vault telemetry
            safeEnqueue(
              formatSseEvent({
                type: "key_status",
                keyLabel: activeKey.label,
                masked: activeKey.masked,
                status: "ok",
              }),
            );

            if (body.searchEnabled && searchSupported && !mergedGrounding) {
              safeEnqueue(
                formatSseEvent({
                  type: "grounding",
                  metadata: {
                    queries: [],
                    sources: [],
                    supports: [],
                    answeredFromMemory: true,
                  },
                }),
              );
            }

            if (finalUsage) {
              safeEnqueue(
                formatSseEvent({
                  type: "usage",
                  usage: finalUsage,
                  ...(finishReason ? { finishReason } : {}),
                }),
              );
            }

            safeEnqueue(
              formatSseEvent({
                type: "done",
                ...(finishReason ? { finishReason } : {}),
              }),
            );

            logServerEvent({
              level: "info",
              event: "chat_complete",
              requestId,
              model: activeModel,
              latencyMs: Date.now() - startedAt,
              status: 200,
              failoverCount,
              detail: activeKey.id,
            });
            succeeded = true;
            break;
          } catch (attemptErr) {
            if (abortController.signal.aborted) {
              safeEnqueue(formatSseEvent({ type: "done", finishReason: "ABORTED" }));
              succeeded = true;
              break;
            }

            const classified = classifyGeminiError(attemptErr);
            lastErrorMessage = classified.userMessage;
            lastErrorCode = classified.code;
            lastStatusCode = classified.statusCode;

            if (classified.code === "INVALID_API_KEY") {
              deadKeyFingerprints.add(activeKey.fingerprint);
              markKeyCooldown(activeKey.key, 10 * 60_000, classified.code);
              safeEnqueue(
                formatSseEvent({
                  type: "key_status",
                  keyLabel: activeKey.label,
                  masked: activeKey.masked,
                  status: "invalid",
                  statusCode: classified.statusCode,
                  reason: classified.code,
                }),
              );
            } else if (classified.isRateLimit) {
              markKeyModelCooldown(activeKey.key, activeModel, 90_000, classified.code);
              safeEnqueue(
                formatSseEvent({
                  type: "key_status",
                  keyLabel: activeKey.label,
                  masked: activeKey.masked,
                  status: "rate_limited",
                  statusCode: classified.statusCode,
                  reason: classified.code,
                }),
              );
            } else if (classified.code === "MODEL_NOT_FOUND") {
              deadModels.add(activeModel);
              markModelCooldown(activeModel);
            } else if (classified.statusCode === 503) {
              markModelCooldown(activeModel, 30_000);
            }

            logServerEvent({
              level: classified.retryable || classified.code === "INVALID_API_KEY" ? "warn" : "error",
              event: "chat_attempt_failed",
              requestId,
              model: activeModel,
              status: classified.statusCode,
              failoverCount,
              detail: `${activeKey.id}:${classified.code}`,
            });

            // Bad request parameters (400) won't succeed on another key or model
            if (classified.code === "INVALID_ARGUMENT") {
              break;
            }

            // Find the next viable (model, key) slot in the rotation plan
            const nextSlot = boundedPlan
              .slice(i + 1)
              .find(
                (slot) =>
                  !deadKeyFingerprints.has(slot.key.fingerprint) &&
                  !deadModels.has(slot.model),
              );

            if (nextSlot) {
              failoverCount += 1;
              const attempt = createFailoverAttempt(
                activeModel,
                classified,
                emittedAnyOutput,
                activeKey.label,
              );

              if (emittedAnyOutput) {
                safeEnqueue(
                  formatSseEvent({
                    type: "reset",
                    reason: classified.code,
                    nextModel: nextSlot.model,
                    nextKeyLabel: nextSlot.key.label,
                  }),
                );
              }

              safeEnqueue(
                formatSseEvent({
                  type: "failover",
                  attempt,
                  nextModel: nextSlot.model,
                  nextKeyLabel: nextSlot.key.label,
                }),
              );

              await sleepWithAbort(getBackoffDelayMs(Math.min(attemptCounter - 1, 2)), abortController.signal);
              continue;
            }

            break;
          }
        }

        if (!succeeded && !abortController.signal.aborted) {
          safeEnqueue(
            formatSseEvent({
              type: "error",
              code: lastErrorCode,
              message: lastErrorMessage,
              statusCode: lastStatusCode,
              retryable: lastStatusCode === 429 || lastStatusCode >= 500,
            }),
          );
        }
      } catch (outerErr) {
        logServerEvent({
          level: "error",
          event: "chat_stream_fatal",
          requestId,
          model: activeModel,
          latencyMs: Date.now() - startedAt,
          detail: outerErr instanceof Error ? outerErr.message : "fatal",
        });
        safeEnqueue(
          formatSseEvent({
            type: "error",
            code: "INTERNAL_STREAM_ERROR",
            message: formatPublicErrorMessage(outerErr, "Stream interrupted unexpectedly."),
            statusCode: 500,
            retryable: true,
          }),
        );
      } finally {
        clearInterval(heartbeat);
        clearTimeout(timeoutHandle);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
        }
      }
    },
    cancel() {
      abortController.abort("client_cancelled");
      clearTimeout(timeoutHandle);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...SSE_RESPONSE_HEADERS,
      "X-Request-Id": requestId,
      "X-Key-Source": firstKey.source,
      "X-Key-Pool-Size": String(rawKeyPool.length),
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    },
  });
}
