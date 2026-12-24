import Dexie, { type Table } from "dexie";
import type {
  AppSettings,
  ArtifactRecord,
  AttachmentRecord,
  ChatRecord,
  FolderRecord,
  MemoryRecord,
  MessageNode,
  PersonaRecord,
  PromptTemplateRecord,
} from "@/types";

export class NexusDatabase extends Dexie {
  chats!: Table<ChatRecord, string>;
  messages!: Table<MessageNode, string>;
  artifacts!: Table<ArtifactRecord, string>;
  folders!: Table<FolderRecord, string>;
  personas!: Table<PersonaRecord, string>;
  memories!: Table<MemoryRecord, string>;
  prompts!: Table<PromptTemplateRecord, string>;
  attachments!: Table<AttachmentRecord, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super("nexus-ai-3d-v2");
    this.version(1).stores({
      chats: "id, updatedAt, folderId, isPinned, isArchived, personaId",
      messages: "id, chatId, parentId, createdAt, isBookmarked",
      artifacts: "id, chatId, messageId, kind, updatedAt",
      folders: "id, name, updatedAt",
      personas: "id, isPinned, isBuiltIn, updatedAt",
      memories: "id, category, enabled, updatedAt",
      prompts: "id, category, isFavorite, usageCount, updatedAt",
      attachments: "id, sha256, createdAt",
      settings: "id",
    });
  }
}

let dbInstance: NexusDatabase | null = null;

export function getDb(): NexusDatabase | null {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new NexusDatabase();
  }
  return dbInstance;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  supported: boolean;
}

export async function getStorageUsageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, supported: false };
  }
  try {
    const est = await navigator.storage.estimate();
    const usage = est.usage ?? 0;
    const quota = est.quota ?? 0;
    const percentUsed = quota > 0 ? Math.round((usage / quota) * 1000) / 10 : 0;
    return { usageBytes: usage, quotaBytes: quota, percentUsed, supported: true };
  } catch {
    return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, supported: false };
  }
}
