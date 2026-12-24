import { LIMITS } from "@/config/constants";
import { getDb } from "@/lib/db/schema";
import type {
  AppSettings,
  ArtifactRecord,
  AttachmentRecord,
  ChatListQuery,
  ChatRecord,
  FolderRecord,
  MemoryRecord,
  MessageNode,
  PersonaRecord,
  PromptTemplateRecord,
  StorageRepository,
  WorkspaceBackup,
} from "@/types";

function filterAndSortChats(all: ChatRecord[], query?: ChatListQuery): ChatRecord[] {
  const limit = query?.limit ?? LIMITS.INITIAL_SIDEBAR_CHAT_PAGE;
  const includeArchived = query?.includeArchived ?? true;
  return all
    .filter((c) => {
      if (c.deletedAt || c.isTemporary) return false;
      if (!includeArchived && c.isArchived) return false;
      if (query?.folderId !== undefined && c.folderId !== query.folderId) return false;
      if (query?.beforeUpdatedAt !== undefined && c.updatedAt >= query.beforeUpdatedAt) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, limit);
}

/**
 * Default local-first IndexedDB repository powered by Dexie.js.
 */
class IndexedDBRepository implements StorageRepository {
  readonly mode = "indexeddb" as const;

  private get db() {
    const instance = getDb();
    if (!instance) {
      throw new Error("IndexedDB unavailable in current context.");
    }
    return instance;
  }

  async listChats(query?: ChatListQuery): Promise<ChatRecord[]> {
    const all = await this.db.chats.toArray();
    return filterAndSortChats(all, query);
  }

  async getChat(chatId: string): Promise<ChatRecord | undefined> {
    return this.db.chats.get(chatId);
  }

  async saveChat(chat: ChatRecord): Promise<void> {
    if (chat.isTemporary) return;
    await this.db.chats.put(chat);
  }

  async deleteChatCascade(chatId: string): Promise<void> {
    await this.db.transaction(
      "rw",
      this.db.chats,
      this.db.messages,
      this.db.artifacts,
      this.db.attachments,
      async () => {
        const msgs = await this.db.messages.where("chatId").equals(chatId).toArray();
        const attIds = msgs.flatMap((m) => (m.attachments ?? []).map((a) => a.id));

        await this.db.messages.where("chatId").equals(chatId).delete();
        await this.db.artifacts.where("chatId").equals(chatId).delete();
        await this.db.chats.delete(chatId);

        // Decrement refCount / garbage collect unreferenced blobs
        for (const attId of new Set(attIds)) {
          const rec = await this.db.attachments.get(attId);
          if (!rec) continue;
          if (rec.refCount <= 1) {
            await this.db.attachments.delete(attId);
          } else {
            await this.db.attachments.update(attId, { refCount: rec.refCount - 1 });
          }
        }
      },
    );
  }

  async listMessages(chatId: string): Promise<MessageNode[]> {
    const list = await this.db.messages.where("chatId").equals(chatId).toArray();
    return list.filter((m) => !m.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
  }

  async saveMessage(message: MessageNode): Promise<void> {
    await this.db.messages.put(message);
  }

  async deleteMessages(messageIds: string[]): Promise<void> {
    if (messageIds.length === 0) return;
    await this.db.messages.bulkDelete(messageIds);
  }

  async listArtifacts(chatId: string): Promise<ArtifactRecord[]> {
    const list = await this.db.artifacts.where("chatId").equals(chatId).toArray();
    return list.filter((a) => !a.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
  }

  async saveArtifact(artifact: ArtifactRecord): Promise<void> {
    await this.db.artifacts.put(artifact);
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    await this.db.artifacts.delete(artifactId);
  }

  async listFolders(): Promise<FolderRecord[]> {
    const list = await this.db.folders.toArray();
    return list.filter((f) => !f.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
  }

  async saveFolder(folder: FolderRecord): Promise<void> {
    await this.db.folders.put(folder);
  }

  async deleteFolder(folderId: string): Promise<void> {
    await this.db.transaction("rw", this.db.folders, this.db.chats, async () => {
      await this.db.folders.delete(folderId);
      await this.db.chats.where("folderId").equals(folderId).modify({ folderId: null });
    });
  }

  async listPersonas(): Promise<PersonaRecord[]> {
    const list = await this.db.personas.toArray();
    return list.filter((p) => !p.deletedAt).sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  }

  async savePersona(persona: PersonaRecord): Promise<void> {
    await this.db.personas.put(persona);
  }

  async deletePersona(personaId: string): Promise<void> {
    await this.db.personas.delete(personaId);
  }

  async listMemories(): Promise<MemoryRecord[]> {
    const list = await this.db.memories.toArray();
    return list.filter((m) => !m.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async saveMemory(memory: MemoryRecord): Promise<void> {
    await this.db.memories.put(memory);
  }

  async deleteMemory(memoryId: string): Promise<void> {
    await this.db.memories.delete(memoryId);
  }

  async listPrompts(): Promise<PromptTemplateRecord[]> {
    const list = await this.db.prompts.toArray();
    return list.filter((p) => !p.deletedAt).sort((a, b) => b.usageCount - a.usageCount);
  }

  async savePrompt(prompt: PromptTemplateRecord): Promise<void> {
    await this.db.prompts.put(prompt);
  }

  async deletePrompt(promptId: string): Promise<void> {
    await this.db.prompts.delete(promptId);
  }

  async getSettings(): Promise<AppSettings | undefined> {
    return this.db.settings.get("singleton");
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await this.db.settings.put(settings);
  }

  async saveAttachment(record: AttachmentRecord): Promise<void> {
    const existingByHash = await this.db.attachments.where("sha256").equals(record.sha256).first();
    if (existingByHash) {
      await this.db.attachments.update(existingByHash.id, {
        refCount: existingByHash.refCount + 1,
      });
      return;
    }
    await this.db.attachments.put(record);
  }

  async getAttachment(id: string): Promise<AttachmentRecord | undefined> {
    return this.db.attachments.get(id);
  }

  async deleteAllData(): Promise<void> {
    await this.db.transaction(
      "rw",
      [
        this.db.chats,
        this.db.messages,
        this.db.artifacts,
        this.db.folders,
        this.db.personas,
        this.db.memories,
        this.db.prompts,
        this.db.attachments,
        this.db.settings,
      ],
      async () => {
        await Promise.all([
          this.db.chats.clear(),
          this.db.messages.clear(),
          this.db.artifacts.clear(),
          this.db.folders.clear(),
          this.db.personas.clear(),
          this.db.memories.clear(),
          this.db.prompts.clear(),
          this.db.attachments.clear(),
          this.db.settings.clear(),
        ]);
      },
    );
  }

  async exportBackup(): Promise<WorkspaceBackup> {
    const [chats, messages, artifacts, folders, personas, memories, prompts, settings] =
      await Promise.all([
        this.db.chats.toArray(),
        this.db.messages.toArray(),
        this.db.artifacts.toArray(),
        this.db.folders.toArray(),
        this.db.personas.toArray(),
        this.db.memories.toArray(),
        this.db.prompts.toArray(),
        this.db.settings.get("singleton"),
      ]);

    const settingsWithoutId = settings
      ? (({ id: _id, ...rest }) => rest)(settings)
      : undefined;

    return {
      schemaVersion: 2,
      app: "nexus-ai-3d",
      exportedAt: new Date().toISOString(),
      chats: chats.filter((c) => !c.isTemporary && !c.deletedAt),
      messages: messages.filter((m) => !m.deletedAt),
      artifacts: artifacts.filter((a) => !a.deletedAt),
      folders: folders.filter((f) => !f.deletedAt),
      personas: personas.filter((p) => !p.deletedAt && !p.isBuiltIn),
      memories: memories.filter((m) => !m.deletedAt),
      prompts: prompts.filter((p) => !p.deletedAt && !p.isBuiltIn),
      ...(settingsWithoutId ? { settings: settingsWithoutId } : {}),
    };
  }
}

/**
 * In-memory fallback repository used during SSR or strict private windows
 * where IndexedDB is unavailable/blocked.
 */
class InMemoryRepository implements StorageRepository {
  readonly mode = "memory" as const;
  private chats = new Map<string, ChatRecord>();
  private messages = new Map<string, MessageNode>();
  private artifacts = new Map<string, ArtifactRecord>();
  private folders = new Map<string, FolderRecord>();
  private personas = new Map<string, PersonaRecord>();
  private memories = new Map<string, MemoryRecord>();
  private prompts = new Map<string, PromptTemplateRecord>();
  private attachments = new Map<string, AttachmentRecord>();
  private settings?: AppSettings;

  async listChats(query?: ChatListQuery): Promise<ChatRecord[]> {
    return filterAndSortChats(Array.from(this.chats.values()), query);
  }
  async getChat(chatId: string): Promise<ChatRecord | undefined> { return this.chats.get(chatId); }
  async saveChat(chat: ChatRecord): Promise<void> { if (!chat.isTemporary) this.chats.set(chat.id, chat); }
  async deleteChatCascade(chatId: string): Promise<void> {
    this.chats.delete(chatId);
    for (const [id, m] of this.messages) if (m.chatId === chatId) this.messages.delete(id);
    for (const [id, a] of this.artifacts) if (a.chatId === chatId) this.artifacts.delete(id);
  }
  async listMessages(chatId: string): Promise<MessageNode[]> {
    return Array.from(this.messages.values())
      .filter((m) => m.chatId === chatId && !m.deletedAt)
      .sort((a, b) => a.createdAt - b.createdAt);
  }
  async saveMessage(message: MessageNode): Promise<void> { this.messages.set(message.id, message); }
  async deleteMessages(ids: string[]): Promise<void> { ids.forEach((id) => this.messages.delete(id)); }
  async listArtifacts(chatId: string): Promise<ArtifactRecord[]> {
    return Array.from(this.artifacts.values()).filter((a) => a.chatId === chatId && !a.deletedAt);
  }
  async saveArtifact(a: ArtifactRecord): Promise<void> { this.artifacts.set(a.id, a); }
  async deleteArtifact(id: string): Promise<void> { this.artifacts.delete(id); }
  async listFolders(): Promise<FolderRecord[]> { return Array.from(this.folders.values()); }
  async saveFolder(f: FolderRecord): Promise<void> { this.folders.set(f.id, f); }
  async deleteFolder(id: string): Promise<void> { this.folders.delete(id); }
  async listPersonas(): Promise<PersonaRecord[]> { return Array.from(this.personas.values()); }
  async savePersona(p: PersonaRecord): Promise<void> { this.personas.set(p.id, p); }
  async deletePersona(id: string): Promise<void> { this.personas.delete(id); }
  async listMemories(): Promise<MemoryRecord[]> { return Array.from(this.memories.values()); }
  async saveMemory(m: MemoryRecord): Promise<void> { this.memories.set(m.id, m); }
  async deleteMemory(id: string): Promise<void> { this.memories.delete(id); }
  async listPrompts(): Promise<PromptTemplateRecord[]> { return Array.from(this.prompts.values()); }
  async savePrompt(p: PromptTemplateRecord): Promise<void> { this.prompts.set(p.id, p); }
  async deletePrompt(id: string): Promise<void> { this.prompts.delete(id); }
  async getSettings(): Promise<AppSettings | undefined> { return this.settings; }
  async saveSettings(s: AppSettings): Promise<void> { this.settings = s; }
  async saveAttachment(r: AttachmentRecord): Promise<void> { this.attachments.set(r.id, r); }
  async getAttachment(id: string): Promise<AttachmentRecord | undefined> { return this.attachments.get(id); }
  async deleteAllData(): Promise<void> {
    this.chats.clear();
    this.messages.clear();
    this.artifacts.clear();
    this.folders.clear();
    this.personas.clear();
    this.memories.clear();
    this.prompts.clear();
    this.attachments.clear();
    this.settings = undefined;
  }
  async exportBackup(): Promise<WorkspaceBackup> {
    return {
      schemaVersion: 2,
      app: "nexus-ai-3d",
      exportedAt: new Date().toISOString(),
      chats: Array.from(this.chats.values()),
      messages: Array.from(this.messages.values()),
      artifacts: Array.from(this.artifacts.values()),
      folders: Array.from(this.folders.values()),
      personas: Array.from(this.personas.values()),
      memories: Array.from(this.memories.values()),
      prompts: Array.from(this.prompts.values()),
    };
  }
}

let cachedRepo: StorageRepository | null = null;
let fallbackWarned = false;

export function getRepository(): StorageRepository {
  if (cachedRepo) return cachedRepo;
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return new InMemoryRepository();
  }
  try {
    const db = getDb();
    if (!db) throw new Error("No IndexedDB");
    cachedRepo = new IndexedDBRepository();
    return cachedRepo;
  } catch {
    if (!fallbackWarned) {
      fallbackWarned = true;
      console.warn("[Nexus] IndexedDB blocked — falling back to in-memory storage.");
    }
    cachedRepo = new InMemoryRepository();
    return cachedRepo;
  }
}
