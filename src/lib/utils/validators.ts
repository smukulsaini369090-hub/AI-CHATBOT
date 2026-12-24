import { z } from "zod";
import { LIMITS } from "@/config/constants";

/* ────────────────── PRIMITIVE ENUMS ────────────────── */
export const themeModeSchema = z.enum(["obsidian", "oled", "light", "high-contrast", "system"]);
export const accentHueSchema = z.enum(["indigo", "cyan", "emerald", "violet", "amber"]);
export const fontPresetSchema = z.enum(["sans", "serif", "mono"]);
export const densityModeSchema = z.enum(["comfortable", "compact"]);
export const languageModeSchema = z.enum(["auto", "english", "hinglish", "hindi"]);
export const thinkingEffortSchema = z.enum(["off", "low", "medium", "high", "auto"]);
export const attachmentKindSchema = z.enum(["image", "pdf", "code", "text", "audio", "data"]);
export const artifactKindSchema = z.enum([
  "html",
  "react",
  "svg",
  "mermaid",
  "markdown",
  "json",
  "csv",
  "chart",
  "code",
]);

/* ────────────────── API BOUNDARY SCHEMAS ────────────────── */
export const chatAttachmentInputSchema = z.object({
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  kind: attachmentKindSchema,
  base64Data: z.string().max(15_000_000).optional(),
  textContent: z.string().max(600_000).optional(),
});

export const chatPayloadMessageSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().max(500_000),
  attachments: z.array(chatAttachmentInputSchema).max(LIMITS.MAX_ATTACHMENTS_PER_TURN).optional(),
});

export const chatApiRequestSchema = z.object({
  requestId: z.string().max(80).optional(),
  modelId: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+$/, "Invalid model identifier"),
  autoRouter: z.boolean().optional(),
  autoFailover: z.boolean().optional(),
  keyRotation: z.boolean().optional(),
  messages: z
    .array(chatPayloadMessageSchema)
    .min(1, "At least one message is required")
    .max(LIMITS.MAX_MESSAGES_IN_PAYLOAD),
  systemInstruction: z.string().max(64_000).default(""),
  temperature: z.number().min(0).max(2).default(0.7),
  topP: z.number().min(0.05).max(1).default(0.95),
  topK: z.number().int().min(1).max(100).optional(),
  maxOutputTokens: z.number().int().min(64).max(65_536).optional(),
  thinkingEffort: thinkingEffortSchema.default("auto"),
  searchEnabled: z.boolean().default(false),
  deepResearch: z.boolean().optional(),
  jsonMode: z.boolean().optional(),
  stopSequences: z.array(z.string().min(1).max(64)).max(5).optional(),
  seed: z.number().int().min(0).max(2_147_483_647).optional(),
  fallbackModelIds: z
    .array(z.string().regex(/^[a-zA-Z0-9._-]+$/))
    .max(8)
    .optional(),
});

export const enhancePromptRequestSchema = z.object({
  prompt: z.string().min(3, "Enter at least 3 characters").max(16_000),
  languageMode: languageModeSchema.default("auto"),
});

/* ────────────────── STORAGE & IMPORT SCHEMAS ────────────────── */
export const modelDefinitionSchema = z.object({
  id: z.string().min(3).max(120).regex(/^[a-zA-Z0-9._-]+$/),
  label: z.string().min(1).max(80),
  provider: z.literal("gemini"),
  category: z.enum(["recommended", "reasoning", "fast", "preview", "custom"]),
  description: z.string().max(300),
  contextWindow: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
  supportsVision: z.boolean(),
  supportsPdf: z.boolean(),
  supportsAudio: z.boolean(),
  supportsThinking: z.boolean(),
  supportsSearchGrounding: z.boolean(),
  speedTier: z.enum(["ultra-fast", "fast", "balanced", "deep"]),
  costTier: z.enum(["free-friendly", "standard", "premium"]),
  isDefault: z.boolean().optional(),
  isCustom: z.boolean().optional(),
});

export const personaRecordSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(80),
  description: z.string().max(400),
  emoji: z.string().min(1).max(12),
  color: accentHueSchema,
  systemPrompt: z.string().min(1).max(24_000),
  defaultModelId: z.string().min(3).max(120),
  defaultTemperature: z.number().min(0).max(2),
  defaultTopP: z.number().min(0.05).max(1),
  defaultThinkingEffort: thinkingEffortSchema,
  defaultSearchEnabled: z.boolean(),
  starterPrompts: z.array(z.string().max(500)).max(6),
  knowledgeFiles: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().max(255),
        content: z.string().max(200_000),
        estimatedTokens: z.number().int().nonnegative(),
      }),
    )
    .max(10),
  isBuiltIn: z.boolean(),
  isPinned: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().optional(),
});

export const promptTemplateSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  description: z.string().max(400),
  category: z.enum([
    "engineering",
    "architecture",
    "debugging",
    "data",
    "study",
    "writing",
    "growth",
    "custom",
  ]),
  content: z.string().min(1).max(20_000),
  tags: z.array(z.string().max(40)).max(12),
  isFavorite: z.boolean(),
  isBuiltIn: z.boolean(),
  usageCount: z.number().int().nonnegative(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().optional(),
});

export const memoryRecordSchema = z.object({
  id: z.string().min(1).max(120),
  content: z.string().min(1).max(2_000),
  category: z.enum(["preference", "context", "project", "identity", "other"]),
  sourceChatId: z.string().optional(),
  enabled: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().optional(),
});

export const folderRecordSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(80),
  color: accentHueSchema,
  icon: z.string().min(1).max(40),
  knowledgeNotes: z.string().max(32_000).optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().optional(),
});

export const workspaceBackupSchema = z.object({
  schemaVersion: z.literal(2),
  app: z.literal("nexus-ai-3d"),
  exportedAt: z.string(),
  chats: z.array(z.record(z.string(), z.unknown())),
  messages: z.array(z.record(z.string(), z.unknown())),
  artifacts: z.array(z.record(z.string(), z.unknown())).default([]),
  folders: z.array(folderRecordSchema).default([]),
  personas: z.array(personaRecordSchema).default([]),
  memories: z.array(memoryRecordSchema).default([]),
  prompts: z.array(promptTemplateSchema).default([]),
  settings: z.record(z.string(), z.unknown()).optional(),
});

/* ────────────────── SECURITY & SANITIZATION HELPERS ────────────────── */
const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** Allow only http:, https:, or mailto: links; reject javascript:/data:/vbscript:. */
export function sanitizeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Remove path traversal tokens and reserved OS filename characters. */
export function sanitizeFilename(name: string, fallback = "nexus_export"): string {
  const cleaned = name
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

/** Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) on CSV export. */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Lightweight header-safe sanity check for any Gemini API key format
 * (supports legacy AIza..., newer AQ...., OAuth/vertex-style dots/colons, etc.).
 * Blocks whitespace and control characters; Google's API performs authoritative validation.
 */
export function isPlausibleGeminiApiKey(key: string): boolean {
  const trimmed = key.trim();
  return (
    trimmed.length >= 10 &&
    trimmed.length <= 512 &&
    /^[a-zA-Z0-9._:=+/-]+$/.test(trimmed)
  );
}

/**
 * Parse single or bulk pasted API keys separated by newlines, commas, semicolons, or whitespace.
 * Automatically strips common copy-paste artifacts: zero-width spaces, surrounding quotes,
 * and `GEMINI_API_KEY=` / `export ` prefixes.
 */
export function parseBulkApiKeys(raw: string): { valid: string[]; rejectedCount: number } {
  const cleanedRaw = raw
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/^\s*(?:export\s+)?GEMINI_API_KEYS?\s*=\s*/gim, "");

  const parts = cleanedRaw
    .split(/[\r\n,;\s]+/)
    .map((p) => p.trim().replace(/^["'`]+|["'`]+$/g, ""))
    .filter(Boolean);

  const seen = new Set<string>();
  const valid: string[] = [];
  let rejectedCount = 0;

  for (const part of parts) {
    if (!isPlausibleGeminiApiKey(part)) {
      rejectedCount += 1;
      continue;
    }
    if (!seen.has(part)) {
      seen.add(part);
      valid.push(part);
    }
  }
  return { valid, rejectedCount };
}

/** Safely mask any secret value as XXXX...YYYY for diagnostics/UI. */
export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/** Validate magic bytes for common image types and PDF uploads. */
export function verifyMagicBytes(bytes: Uint8Array, declaredMime: string): boolean {
  if (bytes.length < 4) return false;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  switch (declaredMime) {
    case "image/png":
      return b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47;
    case "image/jpeg":
      return b0 === 0xff && b1 === 0xd8 && b2 === 0xff;
    case "image/gif":
      return b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38;
    case "image/webp":
      return (
        bytes.length >= 12 &&
        b0 === 0x52 &&
        b1 === 0x49 &&
        b2 === 0x46 &&
        b3 === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case "application/pdf":
      return b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46; // %PDF
    default:
      return true;
  }
}

export type ChatApiRequestValidated = z.infer<typeof chatApiRequestSchema>;
export type EnhancePromptRequestValidated = z.infer<typeof enhancePromptRequestSchema>;
