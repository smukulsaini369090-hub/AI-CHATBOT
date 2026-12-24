import { LIMITS } from "@/config/constants";

interface RateBucket {
  timestamps: number[];
  lastSeen: number;
}

const buckets = new Map<string, RateBucket>();
let lastPruneMs = 0;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  limit: number;
}

function getEnvNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function pruneStaleBuckets(now: number, windowMs: number): void {
  if (now - lastPruneMs < windowMs) return;
  lastPruneMs = now;
  for (const [key, bucket] of buckets.entries()) {
    if (now - bucket.lastSeen > windowMs * 2) {
      buckets.delete(key);
    }
  }
}

/**
 * Extract client IP safely from standard proxy headers without trusting arbitrary blobs.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return "local";
}

/**
 * Sliding-window in-memory IP rate limiter with burst tolerance.
 * Configurable via RATE_LIMIT_RPM and RATE_LIMIT_BURST environment variables.
 */
export function checkRateLimit(clientKey: string): RateLimitResult {
  const rpm = getEnvNumber("RATE_LIMIT_RPM", LIMITS.DEFAULT_RATE_LIMIT_RPM, 1, 600);
  const burst = getEnvNumber("RATE_LIMIT_BURST", LIMITS.DEFAULT_RATE_LIMIT_BURST, 1, 120);
  const windowMs = 60_000;
  const burstWindowMs = 10_000;
  const now = Date.now();

  pruneStaleBuckets(now, windowMs);

  let bucket = buckets.get(clientKey);
  if (!bucket) {
    bucket = { timestamps: [], lastSeen: now };
    buckets.set(clientKey, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  bucket.lastSeen = now;

  const recentBurstCount = bucket.timestamps.filter((t) => now - t < burstWindowMs).length;
  const overMinuteLimit = bucket.timestamps.length >= rpm;
  const overBurstLimit = recentBurstCount >= burst;

  if (overMinuteLimit || overBurstLimit) {
    const oldest = bucket.timestamps[0] ?? now;
    const resetMs = overBurstLimit
      ? Math.max(1000, burstWindowMs - (now - (bucket.timestamps[bucket.timestamps.length - burst] ?? now)))
      : Math.max(1000, windowMs - (now - oldest));
    return {
      allowed: false,
      remaining: 0,
      resetMs,
      limit: rpm,
    };
  }

  bucket.timestamps.push(now);
  return {
    allowed: true,
    remaining: Math.max(0, rpm - bucket.timestamps.length),
    resetMs: windowMs,
    limit: rpm,
  };
}

export type RateLimitBackend = "redis" | "memory";

export function isDistributedRateLimitConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  );
}

export function getRateLimitBackend(): RateLimitBackend {
  return isDistributedRateLimitConfigured() ? "redis" : "memory";
}

/**
 * Zero-dependency Upstash Redis REST sliding-window counter (free tier: 500k cmds/mo).
 * Falls back safely to the local in-memory limiter if unconfigured, slow (>2s), or unreachable.
 */
export async function checkDistributedRateLimit(clientKey: string): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    return checkRateLimit(clientKey);
  }

  const rpm = getEnvNumber("RATE_LIMIT_RPM", LIMITS.DEFAULT_RATE_LIMIT_RPM, 1, 600);
  const windowSec = 60;
  const bucketKey = `nexus:rl:${Math.floor(Date.now() / (windowSec * 1000))}:${clientKey.slice(0, 64)}`;

  try {
    const endpoint = `${url.replace(/\/+$/, "")}/pipeline`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", bucketKey],
        ["EXPIRE", bucketKey, String(windowSec + 5)],
      ]),
      signal: AbortSignal.timeout(2_000),
      cache: "no-store",
    });

    if (!res.ok) {
      return checkRateLimit(clientKey);
    }
    const payload = (await res.json()) as { result?: number }[];
    const count = Number(payload?.[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) {
      return checkRateLimit(clientKey);
    }

    const resetMs = Math.max(1000, windowSec * 1000 - (Date.now() % (windowSec * 1000)));
    return {
      allowed: count <= rpm,
      remaining: Math.max(0, rpm - count),
      resetMs,
      limit: rpm,
    };
  } catch {
    // Graceful degradation keeps chat live during Redis outages
    return checkRateLimit(clientKey);
  }
}

/* ────────────────── SECRET-REDACTING STRUCTURED LOGGER ────────────────── */
const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/g,
  /AQ\.[0-9A-Za-z._-]{20,}/g,
  /sk-[0-9A-Za-z_-]{20,}/g,
  /Bearer\s+[0-9A-Za-z._-]+/gi,
  /(api[_-]?key|token|secret|password|authorization)["']?\s*[:=]\s*["']?[^\s"',}]+/gi,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  return out;
}

export interface LogEvent {
  level: "info" | "warn" | "error";
  event: string;
  requestId?: string;
  model?: string;
  latencyMs?: number;
  status?: number;
  failoverCount?: number;
  detail?: string;
}

/**
 * Emit structured PII-free, secret-redacted JSON logs to server stdout/stderr.
 */
export function logServerEvent(entry: LogEvent): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level: entry.level,
    event: entry.event,
    ...(entry.requestId ? { requestId: entry.requestId } : {}),
    ...(entry.model ? { model: entry.model } : {}),
    ...(entry.latencyMs !== undefined ? { latencyMs: Math.round(entry.latencyMs) } : {}),
    ...(entry.status !== undefined ? { status: entry.status } : {}),
    ...(entry.failoverCount !== undefined ? { failoverCount: entry.failoverCount } : {}),
    ...(entry.detail ? { detail: redactSecrets(entry.detail).slice(0, 400) } : {}),
  };

  if (entry.level === "error") {
    console.error(JSON.stringify(payload));
  } else if (entry.level === "warn") {
    console.warn(JSON.stringify(payload));
  } else if (process.env.NODE_ENV !== "production" || entry.event === "chat_complete") {
    console.warn(JSON.stringify(payload));
  }
}
