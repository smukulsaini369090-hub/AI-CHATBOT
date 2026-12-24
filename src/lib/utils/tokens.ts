import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind CSS classes cleanly without conflicting utilities. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Generate a time-ordered UUIDv7-style identifier suitable for IndexedDB and
 * future distributed PostgreSQL/Supabase sync without central coordination.
 */
export function createId(): string {
  const ts = BigInt(Date.now());
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  // 48-bit big-endian Unix ms timestamp
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 & RFC 4122 variant bits
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Compute SHA-256 hex digest for attachment blob deduplication. */
export async function sha256Hex(data: ArrayBuffer | string): Promise<string> {
  const buffer = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Fast client-side token estimate (handles English, code punctuation, and
 * slightly denser Devanagari Unicode characters).
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const devanagariMatches = text.match(/[\u0900-\u097F]/g);
  const devanagariCount = devanagariMatches?.length ?? 0;
  const restCount = Math.max(0, text.length - devanagariCount);
  return Math.max(1, Math.ceil(restCount / 3.8 + devanagariCount / 1.8));
}

export function formatTokenCount(tokens: number): string {
  if (tokens < 1000) return `${tokens}`;
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${(tokens / 1_000_000).toFixed(2)}M`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604_800) return `${Math.floor(diffSec / 86_400)}d ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(timestamp);
}

export function formatExactTime(timestamp: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Generate a clean 4-6 word title synchronously from the first user prompt. */
export function generateSmartTitle(firstPrompt: string): string {
  const cleaned = firstPrompt
    .replace(/```[\s\S]*?```/g, " code ")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "New Conversation";
  const words = cleaned.split(" ").slice(0, 6);
  const title = words.join(" ");
  return title.length > 48 ? `${title.slice(0, 45).trim()}…` : title.charAt(0).toUpperCase() + title.slice(1);
}

/** Check whether a text string contains Devanagari script (Hindi). */
export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/** Produce 3 lightweight contextual follow-up chips based on response content. */
export function suggestFollowUps(userPrompt: string, assistantContent: string): string[] {
  const lower = `${userPrompt} ${assistantContent}`.toLowerCase();
  if (containsDevanagari(userPrompt)) {
    return [
      "इसे एक आसान उदाहरण से समझाइए",
      "इसके मुख्य फ़ायदे और सीमाएँ बताइए",
      "आगे क्या सीखना या करना चाहिए?",
    ];
  }
  if (/\b(bhai|mera|kaise|samjha|karna|kya hai|chahiye)\b/.test(lower)) {
    return [
      "Iska practical example de Hinglish me",
      "Common bugs ya mistakes kya hoti hain?",
      "Production checklist bana de iske liye",
    ];
  }
  if (/(```|function|const |class |def |import |fastapi|react|sql)/.test(lower)) {
    return [
      "Add unit tests & edge-case coverage",
      "Audit this for security and performance issues",
      "Refactor into smaller reusable modules",
    ];
  }
  if (/(architect|design|pipeline|system|mermaid|database)/.test(lower)) {
    return [
      "List failure modes and mitigation strategies",
      "Estimate latency, cost, and scaling bottlenecks",
      "Turn this into a step-by-step implementation plan",
    ];
  }
  return [
    "Summarize the key takeaways in 5 bullets",
    "Give me a concrete real-world example",
    "What are the main counterarguments or tradeoffs?",
  ];
}

/** Categorize chat timestamp into chronological sidebar groups. */
export function getDateGroupLabel(
  timestamp: number,
): "Today" | "Yesterday" | "Previous 7 Days" | "Previous 30 Days" | "Older" {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 86_400_000;
  if (timestamp >= startOfToday) return "Today";
  if (timestamp >= startOfToday - oneDay) return "Yesterday";
  if (timestamp >= startOfToday - oneDay * 7) return "Previous 7 Days";
  if (timestamp >= startOfToday - oneDay * 30) return "Previous 30 Days";
  return "Older";
}

/** Strip markdown & code blocks so TTS Read-Aloud sounds natural. */
export function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " Code snippet omitted. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/#{1,6}\s*/g, "")
    .replace(/[*_~>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Return reading time label in minutes for long answers. */
export function estimateReadingTime(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 220));
  return `${words.toLocaleString()} words • ${mins} min read`;
}

/** Copy text to clipboard safely across secure & fallback browser contexts. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Trigger a browser file download safely with automatic ObjectURL cleanup. */
export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
