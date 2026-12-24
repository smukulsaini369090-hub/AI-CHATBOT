import { LIMITS } from "@/config/constants";
import { DEFAULT_FAILOVER_ORDER, resolveModel } from "@/config/models";
import { isModelDeprecated } from "@/lib/ai/model-capabilities";
import { redactSecrets } from "@/lib/utils/rate-limiter";
import type { FailoverAttempt, ModelDefinition } from "@/types";

export interface ClassifiedError {
  retryable: boolean;
  statusCode: number;
  code: string;
  userMessage: string;
  isRateLimit: boolean;
}

function summarizeProviderDetail(rawMessage: string): string {
  const redacted = redactSecrets(rawMessage).replace(/\s+/g, " ").trim();
  // Unwrap nested SDK JSON error strings cleanly (`{"error":{"message":"{\"error\":{\"message\":\"...\"}}"}}`)
  let current = redacted;
  for (let depth = 0; depth < 3; depth += 1) {
    try {
      const parsed = JSON.parse(current) as { error?: { message?: string }; message?: string };
      const inner = parsed?.error?.message ?? parsed?.message;
      if (typeof inner === "string" && inner.trim()) {
        current = inner.trim();
        continue;
      }
      break;
    } catch {
      const jsonMsg = current.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (jsonMsg?.[1]) {
        current = jsonMsg[1].replace(/\\"/g, '"').replace(/\\n/g, " ").trim();
        continue;
      }
      break;
    }
  }
  return current.slice(0, 180);
}

/** In-memory circuit-breaker cooldown map (modelId -> epoch ms until retryable). */
const cooldownUntil = new Map<string, number>();

export function markModelCooldown(modelId: string, cooldownMs: number = LIMITS.CIRCUIT_BREAKER_COOLDOWN_MS): void {
  cooldownUntil.set(modelId, Date.now() + cooldownMs);
}

export function isModelCoolingDown(modelId: string): boolean {
  const until = cooldownUntil.get(modelId);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntil.delete(modelId);
    return false;
  }
  return true;
}

export function clearModelCooldowns(): void {
  cooldownUntil.clear();
}

/**
 * Strictly classify Gemini API / network errors into retryable vs non-retryable.
 * Preserves Google's sanitized error detail so users see actionable causes
 * (never a blind "HTTP 401").
 */
export function classifyGeminiError(error: unknown): ClassifiedError {
  const rawMessage = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const lower = rawMessage.toLowerCase();
  const detail = summarizeProviderDetail(rawMessage);

  const statusMatch = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const statusFromErr =
    typeof error === "object" && error !== null && "status" in error && typeof (error as { status: unknown }).status === "number"
      ? (error as { status: number }).status
      : undefined;
  const status = statusFromErr ?? (statusMatch ? Number.parseInt(statusMatch[1] ?? "500", 10) : 500);

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_service_blocked") ||
    lower.includes("api_key_http_referrer_blocked") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated") ||
    lower.includes("api keys are not supported")
  ) {
    const httpStatus = status === 403 ? 403 : 401;
    const hint = lower.includes("api_key_http_referrer_blocked")
      ? "This key has HTTP referrer restrictions. Allow server/unrestricted access in Google Cloud Credentials or create a fresh AI Studio key."
      : lower.includes("api_key_service_blocked") || lower.includes("has not been used")
        ? "Enable the Generative Language API for this project in Google Cloud / AI Studio."
        : lower.includes("api key not valid") || lower.includes("api_key_invalid")
          ? "Google rejected this key as invalid or revoked. Copy a fresh key from Google AI Studio (aistudio.google.com/app/api-keys)."
          : lower.includes("api keys are not supported")
            ? "Use a standard Gemini API key created inside Google AI Studio (not an OAuth-only Vertex credential)."
            : lower.includes("permission_denied")
              ? "Key lacks permission or restrictions blocked this request. Check key restrictions in Google AI Studio."
              : "Check that your key is active in Google AI Studio.";
    return {
      retryable: false,
      statusCode: httpStatus,
      code: "INVALID_API_KEY",
      userMessage: detail && !detail.includes("API keys are not supported")
        ? `${hint} (${detail})`
        : hint,
      isRateLimit: false,
    };
  }

  if (status === 400 || lower.includes("invalid_argument")) {
    return {
      retryable: false,
      statusCode: 400,
      code: "INVALID_ARGUMENT",
      userMessage: detail
        ? `Request rejected by Gemini (${detail}).`
        : "The request parameters or attachment format were rejected by Gemini.",
      isRateLimit: false,
    };
  }

  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit")) {
    return {
      retryable: true,
      statusCode: 429,
      code: "RATE_LIMITED",
      userMessage: "Rate limit or quota reached on this model. Waiting or switching to a backup key/engine.",
      isRateLimit: true,
    };
  }

  if (status === 404 || lower.includes("not_found") || lower.includes("model not found")) {
    return {
      retryable: true,
      statusCode: 404,
      code: "MODEL_NOT_FOUND",
      userMessage: detail
        ? `Model unavailable for this key (${detail}).`
        : "Selected model is unavailable for this API key. Switching to a compatible model.",
      isRateLimit: false,
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("econnreset") ||
    lower.includes("fetch failed")
  ) {
    return {
      retryable: true,
      statusCode: status >= 500 ? status : 503,
      code: "UPSTREAM_UNAVAILABLE",
      userMessage: "Gemini engine is temporarily busy. Rotating through backup engine.",
      isRateLimit: false,
    };
  }

  return {
    retryable: false,
    statusCode: status,
    code: "GEMINI_ERROR",
    userMessage: detail || "Gemini failed to generate a response.",
    isRateLimit: false,
  };
}

export interface FailoverQueueOptions {
  primaryModelId: string;
  autoFailover: boolean;
  customFallbackIds?: string[];
  syncedModels?: ModelDefinition[];
  requiresVision: boolean;
  requiresPdf: boolean;
  requiresAudio: boolean;
  ignoreCooldowns?: boolean;
}

/**
 * Build capability-matched ordered failover queue of active models, deprioritizing
 * models currently in circuit-breaker cooldown unless every candidate is cooling down.
 */
export function buildFailoverQueue(opts: FailoverQueueOptions): string[] {
  if (!opts.autoFailover) {
    return [opts.primaryModelId];
  }

  const baseOrder = [
    ...(isModelDeprecated(opts.primaryModelId) ? [] : [opts.primaryModelId]),
    ...(opts.customFallbackIds ?? []).filter((id) => !isModelDeprecated(id)),
    ...DEFAULT_FAILOVER_ORDER,
  ];

  const unique = Array.from(new Set(baseOrder.filter(Boolean)));
  const compatible = unique.filter((id) => {
    const def = resolveModel(id, [], opts.syncedModels ?? []);
    if (opts.requiresVision && !def.supportsVision) return false;
    if (opts.requiresPdf && !def.supportsPdf) return false;
    if (opts.requiresAudio && !def.supportsAudio) return false;
    return true;
  });

  const candidates = compatible.length > 0 ? compatible : [...DEFAULT_FAILOVER_ORDER];
  if (opts.ignoreCooldowns) return candidates;

  const healthy = candidates.filter((id) => !isModelCoolingDown(id));
  const cooling = candidates.filter((id) => isModelCoolingDown(id));
  return [...healthy, ...cooling];
}

/**
 * Compute jittered exponential backoff (300ms -> 600ms -> 1200ms).
 */
export function getBackoffDelayMs(attemptIndex: number): number {
  const base = Math.min(1200, 300 * Math.pow(2, Math.max(0, attemptIndex)));
  const jitter = Math.floor(Math.random() * 140);
  return base + jitter;
}

export async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function createFailoverAttempt(
  model: string,
  classified: ClassifiedError,
  hadPartialReset: boolean,
  keyLabel?: string,
): FailoverAttempt {
  return {
    model,
    ...(keyLabel ? { keyLabel } : {}),
    reason: classified.code,
    statusCode: classified.statusCode,
    retryable: classified.retryable,
    timestamp: Date.now(),
    hadPartialReset,
  };
}

export interface RotationCandidate<TKey> {
  model: string;
  key: TKey;
}

/**
 * Pure 2D rotation planner: iterates every healthy key on the BEST model first,
 * then moves to fallback models across the key pool. Ensures a 429 quota hit
 * on Key #1 rotates to Key #2 on the SAME flagship model before downgrading!
 */
export function buildRotationPlan<TKey>(
  models: readonly string[],
  keys: readonly TKey[],
  keyRotationEnabled: boolean,
): RotationCandidate<TKey>[] {
  const activeKeys = keyRotationEnabled ? keys : keys.slice(0, 1);
  const plan: RotationCandidate<TKey>[] = [];
  for (const model of models) {
    for (const key of activeKeys) {
      plan.push({ model, key });
    }
  }
  return plan;
}
