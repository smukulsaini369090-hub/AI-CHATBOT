import { CORE_IDENTITY_RULE, LIMITS, THINKING_BUDGETS } from "@/config/constants";
import { resolveModel, selectAutoRoutedModel } from "@/config/models";
import {
  createGeminiClient,
  resolveGeminiApiKey,
  verifyAccessPasscode,
} from "@/lib/ai/client";
import {
  buildFailoverQueue,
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
  checkRateLimit,
  getClientIp,
  logServerEvent,
} from "@/lib/utils/rate-limiter";
import {
  createErrorResponse,
  formatPublicErrorMessage,
  isAllowedOrigin,
} from "@/lib/utils/security";
import { chatApiRequestSchema, verifyMagicBytes } from "@/lib/utils/validators";
import type { GroundingMetadata, TokenUsage } from "@/types";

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
  const rateLimit = checkRateLimit(clientIp);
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

  const resolvedKey = resolveGeminiApiKey(request.headers);
  if (!resolvedKey) {
    return createErrorResponse(
      401,
      "API_KEY_MISSING",
      "No Gemini API key configured. Add GEMINI_API_KEY on the server or enter your personal key in Settings -> API Key Vault.",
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

  const lastUserPrompt = [...body.messages].reverse().find((m) => m.role === "user")?.text ?? "";
  const effectivePrimaryModel = body.autoRouter
    ? selectAutoRoutedModel({
        promptText: lastUserPrompt,
        hasAttachments: requiresVision || requiresPdf || requiresAudio,
        deepResearch: Boolean(body.deepResearch),
        thinkingEffort: body.thinkingEffort,
      })
    : body.modelId;

  const modelQueue = buildFailoverQueue({
    primaryModelId: effectivePrimaryModel,
    autoFailover: body.autoFailover ?? true,
    customFallbackIds: body.fallbackModelIds,
    requiresVision,
    requiresPdf,
    requiresAudio,
  });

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
      let activeModel = modelQueue[0] ?? effectivePrimaryModel;

      try {
        const ai = createGeminiClient(resolvedKey.key);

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
        let lastErrorMessage = "All Gemini engines failed to respond.";
        let lastErrorCode = "GEMINI_ERROR";
        let lastStatusCode = 502;

        for (let i = 0; i < modelQueue.length; i += 1) {
          if (abortController.signal.aborted) break;

          activeModel = modelQueue[i] ?? effectivePrimaryModel;
          const modelDef = resolveModel(activeModel);
          const thinkingSupported = modelDef.supportsThinking;
          const searchSupported = modelDef.supportsSearchGrounding;
          const thinkingBudget = THINKING_BUDGETS[body.thinkingEffort].budget;

          const config: Record<string, unknown> = {
            systemInstruction,
            temperature: body.temperature,
            topP: body.topP,
            ...(body.topK !== undefined ? { topK: body.topK } : {}),
            ...(body.maxOutputTokens !== undefined ? { maxOutputTokens: body.maxOutputTokens } : {}),
            ...(body.stopSequences?.length ? { stopSequences: body.stopSequences } : {}),
            ...(body.seed !== undefined ? { seed: body.seed } : {}),
            ...(body.jsonMode ? { responseMimeType: "application/json" } : {}),
            abortSignal: abortController.signal,
          };

          if (body.searchEnabled && searchSupported && !body.jsonMode) {
            config.tools = [{ googleSearch: {} }];
          }

          if (thinkingSupported && body.thinkingEffort !== "off") {
            config.thinkingConfig = {
              includeThoughts: true,
              thinkingBudget,
            };
          } else if (thinkingSupported && body.thinkingEffort === "off") {
            config.thinkingConfig = {
              thinkingBudget: 0,
            };
          }

          safeEnqueue(
            formatSseEvent({
              type: "meta",
              requestId,
              model: activeModel,
              resolvedFromAutoRouter: Boolean(body.autoRouter),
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

          const xmlSplitter = new ThinkTagStreamSplitter();
          let emittedAnyOutput = false;
          let ttftMs: number | undefined;
          let mergedGrounding: GroundingMetadata | null = null;
          let finalUsage: TokenUsage | null = null;
          let finishReason: string | undefined;
          const attemptStart = Date.now();

          try {
            const responseStream = await ai.models.generateContentStream({
              model: activeModel,
              contents: geminiContents,
              config,
            });

            for await (const chunk of responseStream) {
              if (abortController.signal.aborted) break;

              const candidate = chunk.candidates?.[0];
              if (candidate?.finishReason) {
                finishReason = String(candidate.finishReason);
              }

              // Extract incremental Google Search grounding metadata
              const rawGrounding = candidate?.groundingMetadata as
                | RawGeminiGroundingMetadata
                | undefined;
              const normalized = normalizeGroundingMetadata(rawGrounding);
              if (normalized) {
                mergedGrounding = mergeGroundingMetadata(mergedGrounding, normalized);
                safeEnqueue(formatSseEvent({ type: "grounding", metadata: mergedGrounding }));
              }

              // Separate native `part.thought === true` vs. final answer (and XML <think> fallback)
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

            // Flush any carried partial XML tag buffer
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

            const hasNextModel = i < modelQueue.length - 1;
            if (classified.isRateLimit || classified.statusCode === 503) {
              markModelCooldown(activeModel);
            }

            logServerEvent({
              level: classified.retryable ? "warn" : "error",
              event: "chat_attempt_failed",
              requestId,
              model: activeModel,
              status: classified.statusCode,
              failoverCount,
              detail: classified.code,
            });

            if (classified.retryable && hasNextModel) {
              failoverCount += 1;
              const nextModel = modelQueue[i + 1]!;
              const attempt = createFailoverAttempt(activeModel, classified, emittedAnyOutput);

              // Transactional buffer reset: never mix partial chunks from Model A with Model B
              if (emittedAnyOutput) {
                safeEnqueue(
                  formatSseEvent({
                    type: "reset",
                    reason: classified.code,
                    nextModel,
                  }),
                );
              }

              safeEnqueue(
                formatSseEvent({
                  type: "failover",
                  attempt,
                  nextModel,
                }),
              );

              await sleepWithAbort(getBackoffDelayMs(i), abortController.signal);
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
      "X-Key-Source": resolvedKey.source,
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    },
  });
}
