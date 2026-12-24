import { createHash, timingSafeEqual } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { isPlausibleGeminiApiKey, maskSecret, parseBulkApiKeys } from "@/lib/utils/validators";

/**
 * Constant-time string comparison using SHA-256 digests so neither content nor
 * passcode length leaks via timing side-channels (server-only).
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

export type KeyBackend = "gemini" | "vertex-express";

export interface ResolvedApiKey {
  id: string;
  label: string;
  masked: string;
  key: string;
  fingerprint: string;
  source: "byok" | "server";
}

/* ────────────────── IN-MEMORY KEY HEALTH & COOLDOWN TRACKER ────────────────── */
/** Tracks cooldowns and working backend strictly by SHA-256 fingerprint — never stores raw keys. */
const keyCooldownUntil = new Map<string, { until: number; reason: string }>();
const keyModelCooldownUntil = new Map<string, { until: number; reason: string }>();
const keyBackendCache = new Map<string, KeyBackend>();

export function getKeyBackend(apiKey: string): KeyBackend | undefined {
  return keyBackendCache.get(getKeyFingerprint(apiKey));
}

export function setKeyBackend(apiKey: string, backend: KeyBackend): void {
  keyBackendCache.set(getKeyFingerprint(apiKey), backend);
}

/**
 * Return ordered backends to probe for a given key:
 * - Standard `AIza...` keys belong strictly to Google AI Studio (never Vertex AI,
 *   which always rejects standard API keys with misleading OAuth2 errors).
 * - `AQ.` keys can be Google AI Studio Auth keys or Vertex Express Mode keys,
 *   so probe AI Studio first and Vertex Express second (caching any winner).
 */
export function getCandidateBackends(apiKey: string): KeyBackend[] {
  const cached = getKeyBackend(apiKey);
  if (cached === "vertex-express") return ["vertex-express", "gemini"];
  if (cached === "gemini") return ["gemini"];
  if (apiKey.trim().startsWith("AQ.")) {
    return ["gemini", "vertex-express"];
  }
  return ["gemini"];
}

export function getKeyFingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
}

export function markKeyCooldown(apiKey: string, durationMs: number, reason: string): void {
  const fp = getKeyFingerprint(apiKey);
  keyCooldownUntil.set(fp, { until: Date.now() + durationMs, reason });
}

export function markKeyModelCooldown(
  apiKey: string,
  modelId: string,
  durationMs: number,
  reason: string,
): void {
  const fp = getKeyFingerprint(apiKey);
  keyModelCooldownUntil.set(`${fp}::${modelId}`, { until: Date.now() + durationMs, reason });
}

export function isKeyCoolingDown(apiKey: string): boolean {
  const fp = getKeyFingerprint(apiKey);
  const entry = keyCooldownUntil.get(fp);
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    keyCooldownUntil.delete(fp);
    return false;
  }
  return true;
}

export function isKeyModelCoolingDown(apiKey: string, modelId: string): boolean {
  if (isKeyCoolingDown(apiKey)) return true;
  const fp = getKeyFingerprint(apiKey);
  const key = `${fp}::${modelId}`;
  const entry = keyModelCooldownUntil.get(key);
  if (!entry) return false;
  if (Date.now() >= entry.until) {
    keyModelCooldownUntil.delete(key);
    return false;
  }
  return true;
}

export function clearKeyCooldowns(): void {
  keyCooldownUntil.clear();
  keyModelCooldownUntil.clear();
  keyBackendCache.clear();
}

export function prioritizeHealthyKeys(
  keys: readonly ResolvedApiKey[],
  modelId?: string,
): ResolvedApiKey[] {
  const healthy: ResolvedApiKey[] = [];
  const cooling: ResolvedApiKey[] = [];

  for (const k of keys) {
    const busy = modelId ? isKeyModelCoolingDown(k.key, modelId) : isKeyCoolingDown(k.key);
    if (busy) cooling.push(k);
    else healthy.push(k);
  }
  return [...healthy, ...cooling];
}

/**
 * Verify optional self-hosted NEXUS_ACCESS_CODE gate when configured on server.
 * Returns true if no passcode is set or if client supplies a matching header.
 */
export function verifyAccessPasscode(headers: Headers): boolean {
  const configured = process.env.NEXUS_ACCESS_CODE?.trim();
  if (!configured) return true;
  const supplied = headers.get("x-nexus-access-code")?.trim() ?? "";
  if (!supplied) return false;
  return timingSafeEqualStrings(configured, supplied);
}

/**
 * Parse all Gemini API keys from BYOK headers (`x-gemini-api-keys` JSON array
 * or CSV + `x-gemini-api-key`) and server env vars (`GEMINI_API_KEYS` +
 * `GEMINI_API_KEY`), deduplicating cleanly while preserving priority order.
 * NEVER logs or returns raw key strings to the client.
 */
export function resolveGeminiApiKeys(headers: Headers): ResolvedApiKey[] {
  const pool: ResolvedApiKey[] = [];
  const seen = new Set<string>();

  const pushKey = (raw: string, source: "byok" | "server", idx: number) => {
    const trimmed = raw.trim();
    if (!isPlausibleGeminiApiKey(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    const masked = maskSecret(trimmed);
    const prefix = source === "byok" ? "BYOK" : "Server";
    pool.push({
      id: `${source}-${idx + 1}`,
      label: `${prefix} Key #${idx + 1} (${masked})`,
      masked,
      key: trimmed,
      fingerprint: getKeyFingerprint(trimmed),
      source,
    });
  };

  // 1) Client BYOK multi-key header (JSON array or delimited string)
  const byokMulti = headers.get("x-gemini-api-keys")?.trim();
  if (byokMulti) {
    let candidates: string[] = [];
    if (byokMulti.startsWith("[")) {
      try {
        const parsed = JSON.parse(byokMulti) as unknown;
        if (Array.isArray(parsed)) {
          candidates = parsed.filter((v): v is string => typeof v === "string");
        }
      } catch {
        candidates = parseBulkApiKeys(byokMulti).valid;
      }
    } else {
      candidates = parseBulkApiKeys(byokMulti).valid;
    }
    candidates.slice(0, 20).forEach((k, i) => pushKey(k, "byok", i));
  }

  // 2) Legacy single BYOK header (backwards compatibility)
  const byokSingle = headers.get("x-gemini-api-key")?.trim();
  if (byokSingle) {
    pushKey(byokSingle, "byok", pool.filter((k) => k.source === "byok").length);
  }

  // 3) Server multi-key pool (`GEMINI_API_KEYS`) + primary (`GEMINI_API_KEY`)
  const serverRaw = [process.env.GEMINI_API_KEYS ?? "", process.env.GEMINI_API_KEY ?? ""].join("\n");
  const serverKeys = parseBulkApiKeys(serverRaw).valid;
  const serverStartIdx = pool.filter((k) => k.source === "server").length;
  serverKeys.slice(0, 20).forEach((k, i) => pushKey(k, "server", serverStartIdx + i));

  return pool;
}

/** Backwards-compatible single-key helper returning the highest-priority healthy key. */
export function resolveGeminiApiKey(headers: Headers): ResolvedApiKey | null {
  const pool = resolveGeminiApiKeys(headers);
  if (pool.length === 0) return null;
  return prioritizeHealthyKeys(pool)[0] ?? pool[0] ?? null;
}

/**
 * Construct an official GoogleGenAI SDK client instance.
 * - "gemini" -> Google AI Studio / Gemini Developer API (v1beta for full preview + thinking + grounding support)
 * - "vertex-express" -> Vertex AI Express Mode (aiplatform.googleapis.com)
 */
export function createGeminiClient(apiKey: string, backend?: KeyBackend): GoogleGenAI {
  const resolved = backend ?? getKeyBackend(apiKey) ?? "gemini";
  if (resolved === "vertex-express") {
    return new GoogleGenAI({ vertexai: true, apiKey });
  }
  return new GoogleGenAI({
    vertexai: false,
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
}

export function getServerKeyCount(): number {
  const serverRaw = [process.env.GEMINI_API_KEYS ?? "", process.env.GEMINI_API_KEY ?? ""].join("\n");
  return parseBulkApiKeys(serverRaw).valid.length;
}

export function isServerKeyConfigured(): boolean {
  return getServerKeyCount() > 0;
}

export function isAccessCodeConfigured(): boolean {
  return (process.env.NEXUS_ACCESS_CODE?.trim() ?? "").length > 0;
}
