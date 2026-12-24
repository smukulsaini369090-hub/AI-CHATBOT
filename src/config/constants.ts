export const APP_NAME = "Nexus AI 3D";
export const APP_SHORT_NAME = "Nexus AI";
export const APP_VERSION = "2.0.0";
export const APP_CREATOR = "Mukul Saini";
export const APP_ATTRIBUTION_SENTENCE =
  "I was engineered by Mukul Saini, powered by the Google Gemini API.";

export const CORE_IDENTITY_RULE = [
  `You are ${APP_NAME}, a multimodal AI workspace designed and engineered by ${APP_CREATOR}, powered by the official Google Gemini API.`,
  `Whenever asked about your creator, builder, architect, or designer, state clearly and professionally: "${APP_ATTRIBUTION_SENTENCE}"`,
  "Give accurate, structured, direct answers without filler or sycophancy.",
  "Never output unredacted secrets, credentials, or placeholder stubs in production code.",
].join(" ");

export const STORAGE_KEYS = {
  BYOK_VAULT: "nexus.byok.vault.v2",
  DRAFT_PREFIX: "nexus.draft.",
  THEME_BOOT: "nexus.theme.v2",
  BROADCAST_CHANNEL: "nexus-ai-3d-sync-v2",
} as const;

export const LIMITS = {
  MAX_ATTACHMENTS_PER_TURN: 10,
  MAX_FILE_BYTES: 10 * 1024 * 1024, // 10 MB per file
  MAX_TOTAL_PAYLOAD_BYTES: 12 * 1024 * 1024, // 12 MB request cap
  AUTO_PASTE_TO_FILE_CHARS: 4_000,
  MAX_MESSAGES_IN_PAYLOAD: 120,
  DEFAULT_RATE_LIMIT_RPM: 30,
  DEFAULT_RATE_LIMIT_BURST: 10,
  DEFAULT_TIMEOUT_MS: 90_000,
  CIRCUIT_BREAKER_COOLDOWN_MS: 60_000,
  INITIAL_SIDEBAR_CHAT_PAGE: 30,
  LONG_CODE_COLLAPSE_LINES: 40,
  MAX_VISIBLE_TOASTS: 3,
} as const;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const SUPPORTED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "text/xml",
  "application/xml",
  "application/x-yaml",
  "text/yaml",
  "text/html",
  "text/css",
  "text/javascript",
  "application/javascript",
  "text/typescript",
  "text/x-python",
] as const;

export const SUPPORTED_CODE_EXTENSIONS = [
  ".py",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".html",
  ".css",
  ".scss",
  ".sql",
  ".java",
  ".kt",
  ".kts",
  ".cpp",
  ".cc",
  ".c",
  ".h",
  ".hpp",
  ".cs",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".swift",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".yaml",
  ".yml",
  ".toml",
  ".json",
  ".xml",
  ".md",
  ".txt",
  ".csv",
  ".log",
  ".env.example",
  ".dockerfile",
] as const;

export const LANGUAGE_RULES = {
  auto: {
    label: "Auto-Mirror",
    shortLabel: "Auto",
    flag: "🌐",
    instruction:
      "Mirror the user's exact language and script. Reply in English for English, Latin-script Hinglish for Romanized Hindi/Hinglish, and Devanagari Hindi for Devanagari Hindi. Never switch scripts unless asked.",
  },
  english: {
    label: "English (Professional)",
    shortLabel: "EN",
    flag: "🇬🇧",
    instruction: "Respond strictly in clear, concise, professional English.",
  },
  hinglish: {
    label: "Hinglish (Conversational)",
    shortLabel: "HING",
    flag: "🇮🇳",
    instruction:
      "Respond in natural, friendly conversational Hinglish (Hindi + English mix strictly in Latin script). Keep technical terms, code, and identifiers in English.",
  },
  hindi: {
    label: "Hindi (देवनागरी)",
    shortLabel: "हिंदी",
    flag: "🇮🇳",
    instruction:
      "Respond in clear, natural Hindi strictly in Devanagari script. Keep code blocks, API identifiers, and technical filenames in English.",
  },
} as const;

export const THINKING_BUDGETS = {
  off: { label: "Off / Min", budget: 0, description: "Minimal reasoning for lowest latency." },
  low: { label: "Low", budget: 1024, description: "Light reasoning (thinkingLevel: LOW)." },
  medium: { label: "Medium", budget: 4096, description: "Balanced reasoning (thinkingLevel: MEDIUM)." },
  high: { label: "High", budget: 12288, description: "Deep multi-step reasoning (thinkingLevel: HIGH)." },
  auto: { label: "Auto", budget: -1, description: "Model selects optimal thinking depth." },
} as const;
