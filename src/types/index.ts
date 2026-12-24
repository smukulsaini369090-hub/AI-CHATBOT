export type ThemeMode = "obsidian" | "oled" | "light" | "high-contrast" | "system";
export type ResolvedTheme = "obsidian" | "oled" | "light" | "high-contrast";
export type AccentHue = "indigo" | "cyan" | "emerald" | "violet" | "amber";
export type FontPreset = "sans" | "serif" | "mono";
export type DensityMode = "comfortable" | "compact";
export type LanguageMode = "auto" | "english" | "hinglish" | "hindi";
export type ThinkingEffort = "off" | "low" | "medium" | "high" | "auto";
export type ArtifactPaneMode = "preview" | "code" | "split";
export type ArtifactPreviewViewport = "desktop" | "tablet" | "mobile";
export type ModelSpeedTier = "ultra-fast" | "fast" | "balanced" | "deep";
export type ModelCostTier = "free-friendly" | "standard" | "premium";

export interface ModelDefinition {
  id: string;
  label: string;
  provider: "gemini";
  category: "recommended" | "reasoning" | "fast" | "preview" | "custom";
  description: string;
  contextWindow: number;
  maxOutputTokens: number;
  supportsVision: boolean;
  supportsPdf: boolean;
  supportsAudio: boolean;
  supportsThinking: boolean;
  supportsSearchGrounding: boolean;
  speedTier: ModelSpeedTier;
  costTier: ModelCostTier;
  isDefault?: boolean;
  isCustom?: boolean;
}

export interface GroundingQuery {
  query: string;
}

export interface GroundingSource {
  id: number;
  title: string;
  uri: string;
  domain: string;
  snippet?: string;
}

export interface GroundingSupport {
  segmentText: string;
  startIndex: number;
  endIndex: number;
  sourceIndices: number[];
}

export interface GroundingMetadata {
  queries: string[];
  sources: GroundingSource[];
  supports: GroundingSupport[];
  searchEntryPointHtml?: string;
  answeredFromMemory?: boolean;
}

export interface TokenUsage {
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  ttftMs?: number;
  totalLatencyMs?: number;
  tokensPerSecond?: number;
}

export interface FailoverAttempt {
  model: string;
  keyLabel?: string;
  reason: string;
  statusCode?: number;
  retryable: boolean;
  timestamp: number;
  hadPartialReset: boolean;
}

export type KeyHealthStatus = "untested" | "ok" | "rate_limited" | "invalid" | "error";

export interface ByokKeyMeta {
  id: string;
  label: string;
  masked: string;
  enabled: boolean;
  addedAt: number;
  lastStatus: KeyHealthStatus;
  lastLatencyMs?: number;
  lastModel?: string;
  lastError?: string;
  lastTestedAt?: number;
}

export interface ModelSyncResult {
  models: ModelDefinition[];
  recommendedDefault: string;
  recommendedReasoning: string;
  recommendedFast: string;
  syncedAt: number;
  source: "live" | "cache" | "builtin";
  keyLabel?: string;
  totalFound: number;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  kind: "image" | "pdf" | "code" | "text" | "audio" | "data";
  language?: string;
  width?: number;
  height?: number;
  estimatedTokens: number;
  /** Lightweight thumbnail data URL for history rendering */
  thumbnailDataUrl?: string;
  /** Preview snippet for CSV/JSON/text attachments */
  previewText?: string;
  /** Stored only for transient send payloads (not persisted inline in messages table) */
  base64Data?: string;
}

export interface AttachmentRecord extends Omit<AttachmentMeta, "base64Data"> {
  blob: Blob;
  refCount: number;
  createdAt: number;
}

export type ArtifactKind =
  | "html"
  | "react"
  | "svg"
  | "mermaid"
  | "markdown"
  | "json"
  | "csv"
  | "chart"
  | "code";

export interface ArtifactVersion {
  version: number;
  code: string;
  title: string;
  language: string;
  createdAt: number;
  source: "ai" | "user-edit" | "ai-fix";
}

export interface ArtifactRecord {
  id: string;
  chatId: string;
  messageId: string;
  kind: ArtifactKind;
  title: string;
  language: string;
  filename: string;
  versions: ArtifactVersion[];
  activeVersion: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface MessageFeedback {
  rating: "up" | "down";
  tags?: string[];
  note?: string;
  updatedAt: number;
}

export type MessageRole = "user" | "assistant" | "system";
export type MessageStatus = "streaming" | "complete" | "aborted" | "error";

export interface MessageNode {
  id: string;
  chatId: string;
  parentId: string | null;
  childrenIds: string[];
  activeChildIndex: number;
  role: MessageRole;
  content: string;
  reasoningContent?: string;
  reasoningDurationMs?: number;
  thinkingEffort?: ThinkingEffort;
  model?: string;
  personaId?: string;
  attachments?: Omit<AttachmentMeta, "base64Data">[];
  artifactIds?: string[];
  grounding?: GroundingMetadata;
  usage?: TokenUsage;
  failoverHistory?: FailoverAttempt[];
  followUps?: string[];
  finishReason?: string;
  status: MessageStatus;
  errorMessage?: string;
  isBookmarked?: boolean;
  feedback?: MessageFeedback;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface ChatOverrides {
  systemPrompt?: string;
  modelId?: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  thinkingEffort?: ThinkingEffort;
  searchEnabled?: boolean;
  deepResearch?: boolean;
  languageMode?: LanguageMode;
  pauseMemory?: boolean;
}

export interface ChatRecord {
  id: string;
  title: string;
  folderId: string | null;
  tags: string[];
  personaId: string;
  modelId: string;
  rootMessageId: string | null;
  messageCount: number;
  isPinned: boolean;
  isArchived: boolean;
  isTemporary: boolean;
  hasAttachments: boolean;
  hasArtifacts: boolean;
  hasGrounding: boolean;
  hasBookmarkedMessage: boolean;
  lastMessagePreview: string;
  overrides?: ChatOverrides;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface FolderRecord {
  id: string;
  name: string;
  color: AccentHue;
  icon: string;
  knowledgeNotes?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface PersonaKnowledgeFile {
  id: string;
  name: string;
  content: string;
  estimatedTokens: number;
}

export interface PersonaRecord {
  id: string;
  name: string;
  description: string;
  emoji: string;
  color: AccentHue;
  systemPrompt: string;
  defaultModelId: string;
  defaultTemperature: number;
  defaultTopP: number;
  defaultThinkingEffort: ThinkingEffort;
  defaultSearchEnabled: boolean;
  starterPrompts: string[];
  knowledgeFiles: PersonaKnowledgeFile[];
  isBuiltIn: boolean;
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface MemoryRecord {
  id: string;
  content: string;
  category: "preference" | "context" | "project" | "identity" | "other";
  sourceChatId?: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface PromptTemplateRecord {
  id: string;
  title: string;
  description: string;
  category:
    | "engineering"
    | "architecture"
    | "debugging"
    | "data"
    | "study"
    | "writing"
    | "growth"
    | "custom";
  content: string;
  tags: string[];
  isFavorite: boolean;
  isBuiltIn: boolean;
  usageCount: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface CustomInstructions {
  enabled: boolean;
  aboutUser: string;
  responseStyle: string;
}

export interface AppSettings {
  id: "singleton";
  theme: ThemeMode;
  accent: AccentHue;
  fontPreset: FontPreset;
  chatFontSize: number;
  density: DensityMode;
  reducedMotion: boolean;
  liteVisualsMode: boolean;
  dyslexiaFont: boolean;
  enterToSend: boolean;
  autoScroll: boolean;
  autoExpandThinking: boolean;
  keepAllThinkingExpanded: boolean;
  autoOpenArtifacts: boolean;
  autoFailover: boolean;
  keyRotationEnabled: boolean;
  autoSyncBestModel: boolean;
  includeReasoningInExport: boolean;
  piiRedactionMode: "off" | "warn" | "mask";
  defaultModelId: string;
  autoRouterEnabled: boolean;
  defaultLanguage: LanguageMode;
  defaultThinkingEffort: ThinkingEffort;
  defaultSearchEnabled: boolean;
  defaultTemperature: number;
  defaultTopP: number;
  defaultTopK: number;
  defaultMaxOutputTokens: number;
  voiceLang: "en-IN" | "hi-IN" | "en-US";
  ttsRate: number;
  ttsPitch: number;
  customModels: ModelDefinition[];
  syncedModels: ModelDefinition[];
  lastModelSyncAt: number;
  recommendedDefaultModelId: string;
  recommendedReasoningModelId: string;
  recommendedFastModelId: string;
  customInstructions: CustomInstructions;
  updatedAt: number;
}

/* ────────────────── DISCRIMINATED UNION: SSE STREAM EVENTS ────────────────── */
export type StreamEvent =
  | {
      type: "meta";
      requestId: string;
      model: string;
      keyLabel?: string;
      resolvedFromAutoRouter?: boolean;
      thinkingSupported: boolean;
      searchSupported: boolean;
    }
  | { type: "thought"; text: string }
  | { type: "token"; text: string }
  | { type: "grounding"; metadata: GroundingMetadata }
  | { type: "key_status"; keyLabel: string; masked: string; status: KeyHealthStatus; statusCode?: number; reason?: string }
  | { type: "failover"; attempt: FailoverAttempt; nextModel: string; nextKeyLabel?: string }
  | { type: "reset"; reason: string; nextModel: string; nextKeyLabel?: string }
  | { type: "usage"; usage: TokenUsage; finishReason?: string }
  | { type: "status"; phase: "planning" | "searching" | "thinking" | "streaming" | "synthesizing"; label: string }
  | { type: "error"; code: string; message: string; statusCode?: number; retryable: boolean }
  | { type: "done"; finishReason?: string };

/* ────────────────── API REQUEST / RESPONSE CONTRACTS ────────────────── */
export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}

export interface ChatPayloadMessage {
  role: "user" | "model";
  text: string;
  attachments?: {
    name: string;
    mimeType: string;
    kind: AttachmentMeta["kind"];
    base64Data?: string;
    textContent?: string;
  }[];
}

export interface ChatApiRequest {
  requestId?: string;
  modelId: string;
  autoRouter?: boolean;
  autoFailover?: boolean;
  keyRotation?: boolean;
  messages: ChatPayloadMessage[];
  systemInstruction: string;
  temperature: number;
  topP: number;
  topK?: number;
  maxOutputTokens?: number;
  thinkingEffort: ThinkingEffort;
  searchEnabled: boolean;
  deepResearch?: boolean;
  jsonMode?: boolean;
  stopSequences?: string[];
  seed?: number;
  fallbackModelIds?: string[];
}

export interface WorkspaceBackup {
  schemaVersion: 2;
  app: "nexus-ai-3d";
  exportedAt: string;
  chats: ChatRecord[];
  messages: MessageNode[];
  artifacts: ArtifactRecord[];
  folders: FolderRecord[];
  personas: PersonaRecord[];
  memories: MemoryRecord[];
  prompts: PromptTemplateRecord[];
  settings?: Omit<AppSettings, "id">;
}

/* ────────────────── STORAGE REPOSITORY ADAPTER (DOMAIN 14: P731) ────────────────── */
export interface ChatListQuery {
  limit?: number;
  beforeUpdatedAt?: number;
  folderId?: string | null;
  includeArchived?: boolean;
}

export interface StorageRepository {
  readonly mode: "indexeddb" | "memory" | "postgres";
  listChats(query?: ChatListQuery): Promise<ChatRecord[]>;
  getChat(chatId: string): Promise<ChatRecord | undefined>;
  saveChat(chat: ChatRecord): Promise<void>;
  deleteChatCascade(chatId: string): Promise<void>;
  listMessages(chatId: string): Promise<MessageNode[]>;
  saveMessage(message: MessageNode): Promise<void>;
  deleteMessages(messageIds: string[]): Promise<void>;
  listArtifacts(chatId: string): Promise<ArtifactRecord[]>;
  saveArtifact(artifact: ArtifactRecord): Promise<void>;
  deleteArtifact(artifactId: string): Promise<void>;
  listFolders(): Promise<FolderRecord[]>;
  saveFolder(folder: FolderRecord): Promise<void>;
  deleteFolder(folderId: string): Promise<void>;
  listPersonas(): Promise<PersonaRecord[]>;
  savePersona(persona: PersonaRecord): Promise<void>;
  deletePersona(personaId: string): Promise<void>;
  listMemories(): Promise<MemoryRecord[]>;
  saveMemory(memory: MemoryRecord): Promise<void>;
  deleteMemory(memoryId: string): Promise<void>;
  listPrompts(): Promise<PromptTemplateRecord[]>;
  savePrompt(prompt: PromptTemplateRecord): Promise<void>;
  deletePrompt(promptId: string): Promise<void>;
  getSettings(): Promise<AppSettings | undefined>;
  saveSettings(settings: AppSettings): Promise<void>;
  saveAttachment(record: AttachmentRecord): Promise<void>;
  getAttachment(id: string): Promise<AttachmentRecord | undefined>;
  deleteAllData(): Promise<void>;
  exportBackup(): Promise<WorkspaceBackup>;
}
