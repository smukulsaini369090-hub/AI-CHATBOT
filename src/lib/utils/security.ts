import type { ApiErrorEnvelope } from "@/types";
import { redactSecrets } from "@/lib/utils/rate-limiter";

/**
 * Build a consistent RFC-aligned JSON error envelope for Route Handlers.
 */
export function createErrorResponse(
  status: number,
  code: string,
  message: string,
  requestId?: string,
  extraHeaders?: Record<string, string>,
): Response {
  const safeMessage = redactSecrets(message);
  const body: ApiErrorEnvelope = {
    error: {
      code,
      message: safeMessage,
      ...(requestId ? { requestId } : {}),
    },
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(requestId ? { "X-Request-Id": requestId } : {}),
      ...(extraHeaders ?? {}),
    },
  });
}

/**
 * Safe JSON.parse wrapper returning a typed fallback instead of throwing.
 */
export function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Sanitize untrusted SVG before inline rendering (strips script, foreignObject,
 * event-handler attributes, and javascript: hrefs).
 */
export function sanitizeSvgBasic(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript|data|vbscript):[^"]*"|'\s*(?:javascript|data|vbscript):[^']*')/gi, "");
}

/**
 * Strict DOMPurify HTML sanitizer for browser environments with safe fallback on SSR.
 */
export async function sanitizeHtml(dirtyHtml: string): Promise<string> {
  if (typeof window === "undefined") {
    return sanitizeSvgBasic(dirtyHtml);
  }
  const mod = await import("dompurify");
  const purifier = mod.default;
  return purifier.sanitize(dirtyHtml, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onanimationstart"],
  });
}

/**
 * Strict CSP meta tag injected inside sandboxed Live Artifact iframes.
 * Allows inline styling/scripts only inside the null-origin sandbox and blocks
 * parent cookie/storage exfiltration.
 */
export function buildSandboxCspMeta(allowExternalCdn: boolean): string {
  const scriptSrc = allowExternalCdn
    ? "'unsafe-inline' 'unsafe-eval' https://unpkg.com https://cdn.jsdelivr.net https://cdn.tailwindcss.com"
    : "'unsafe-inline' 'unsafe-eval'";
  const connectSrc = allowExternalCdn ? "https:" : "'none'";
  const content = [
    "default-src 'none'",
    `script-src ${scriptSrc}`,
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src data: https://fonts.gstatic.com",
    "img-src data: blob: https:",
    `connect-src ${connectSrc}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
  return `<meta http-equiv="Content-Security-Policy" content="${content}">`;
}

/**
 * Same-origin enforcement guard for state-mutating API routes.
 */
export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser / curl / same-origin SSR calls
  try {
    const originHost = new URL(origin).host;
    const reqHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (!reqHost) return true;
    return originHost === reqHost.split(",")[0]?.trim();
  } catch {
    return false;
  }
}

/**
 * Constant-time string comparison to avoid timing leaks on access passcodes.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Escape HTML special characters for safe static text embedding.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Convert raw error objects into sanitized user-facing messages with zero paths or stack traces.
 */
export function formatPublicErrorMessage(error: unknown, fallback = "Unexpected server error."): string {
  if (!(error instanceof Error)) return fallback;
  const redacted = redactSecrets(error.message);
  if (process.env.NODE_ENV === "production") {
    return redacted.replace(/[A-Za-z]:\\[^\s]+|\/(?:home|app|usr|var|Users)\/[^\s]+/g, "[path]").slice(0, 320);
  }
  return redacted.slice(0, 480);
}
