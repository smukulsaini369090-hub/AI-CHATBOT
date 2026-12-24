"use client";

import { create } from "zustand";
import { STORAGE_KEYS } from "@/config/constants";
import { DEFAULT_MODEL_ID } from "@/config/models";
import { BUILT_IN_PERSONAS, DEFAULT_PERSONA_ID } from "@/config/personas";
import { BUILT_IN_PROMPT_TEMPLATES } from "@/config/starters";
import { collectSubtreeIds, indexMessagesById, selfHealTree } from "@/lib/db/dag";
import { getRepository } from "@/lib/db/repository";
import { publishSyncEvent } from "@/lib/db/sync";
import { createId } from "@/lib/utils/tokens";
import type {
  ArtifactRecord,
  ChatOverrides,
  ChatRecord,
  FailoverAttempt,
  FolderRecord,
  MemoryRecord,
  MessageFeedback,
  MessageNode,
  PersonaRecord,
  PromptTemplateRecord,
  ThinkingEffort,
} from "@/types";

export interface StreamStatus {
  phase: "planning" | "searching" | "thinking" | "streaming" | "synthesizing" | "failover";
  label: string;
  activeModel: string;
  messageId: string;
  startedAt: number;
  thinkingStartedAt?: number;
  queries?: string[];
  failoverHistory: FailoverAttempt[];
}

export type SidebarFilter = "all" | "pinned" | "archived" | "bookmarked" | "artifacts" | "grounding" | "attachments";

interface DeletedSubtreeUndo {
  chatId: string;
  messages: MessageNode[];
  parentId: string | null;
  removedChildId: string;
  prevActiveChildIndex: number;
}

interface ChatState {
  hydrated: boolean;
  chats: ChatRecord[];
  activeChatId: string | null;
  isTemporaryDraft: boolean;
  temporaryChat: ChatRecord | null;

  /** Loaded DAG messages keyed by chatId -> messageId -> MessageNode */
  messagesByChat: Record<string, Record<string, MessageNode>>;
  /** Loaded artifacts keyed by chatId */
  artifactsByChat: Record<string, ArtifactRecord[]>;

  folders: FolderRecord[];
  customPersonas: PersonaRecord[];
  memories: MemoryRecord[];
  customPrompts: PromptTemplateRecord[];

  /** Concurrent per-chat active streams (enables switching tabs while streaming!) */
  activeStreams: Record<string, StreamStatus>;
  /** Session-scoped composer config for new chats before first message */
  composerModelId: string;
  composerPersonaId: string;
  composerThinkingEffort: ThinkingEffort;
  composerSearchEnabled: boolean;
  composerDeepResearch: boolean;
  composerJsonMode: boolean;
  composerDraft: string;

  /** Sidebar search & filters */
  searchQuery: string;
  sidebarFilter: SidebarFilter;
  selectedFolderId: string | null;
  lastUndo: DeletedSubtreeUndo | null;

  hydrate: () => Promise<void>;
  refreshSidebar: () => Promise<void>;
  refreshVault: (kind?: "personas" | "memories" | "prompts" | "folders") => Promise<void>;

  startNewChat: (opts?: { temporary?: boolean; personaId?: string; folderId?: string | null }) => void;
  selectChat: (chatId: string) => Promise<void>;
  createPersistedChatIfNeeded: (firstPrompt: string) => Promise<ChatRecord>;
  updateChatMeta: (chatId: string, patch: Partial<ChatRecord>) => Promise<void>;
  updateChatOverrides: (chatId: string, overrides: ChatOverrides) => Promise<void>;
  deleteChat: (chatId: string) => Promise<void>;
  duplicateChat: (chatId: string) => Promise<string | null>;

  upsertMessage: (msg: MessageNode, persist?: boolean) => Promise<void>;
  switchBranch: (chatId: string, parentId: string | null, childIndex: number) => Promise<void>;
  deleteSubtree: (chatId: string, messageId: string) => Promise<void>;
  undoDeleteSubtree: () => Promise<void>;
  toggleBookmark: (chatId: string, messageId: string) => Promise<void>;
  setFeedback: (chatId: string, messageId: string, feedback: MessageFeedback) => Promise<void>;

  saveArtifact: (artifact: ArtifactRecord) => Promise<void>;
  updateArtifactVersion: (
    chatId: string,
    artifactId: string,
    code: string,
    source: "user-edit" | "ai-fix",
  ) => Promise<void>;
  setArtifactActiveVersion: (chatId: string, artifactId: string, version: number) => Promise<void>;

  saveFolder: (folder: FolderRecord) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;
  savePersona: (persona: PersonaRecord) => Promise<void>;
  deletePersona: (personaId: string) => Promise<void>;
  saveMemory: (memory: MemoryRecord) => Promise<void>;
  deleteMemory: (memoryId: string) => Promise<void>;
  savePrompt: (prompt: PromptTemplateRecord) => Promise<void>;
  deletePrompt: (promptId: string) => Promise<void>;
  incrementPromptUsage: (promptId: string) => Promise<void>;

  setStreamStatus: (chatId: string, status: StreamStatus | null) => void;
  setComposerModel: (id: string) => void;
  setComposerPersona: (id: string) => void;
  setComposerThinkingEffort: (effort: ThinkingEffort) => void;
  setComposerSearchEnabled: (enabled: boolean) => void;
  setComposerDeepResearch: (enabled: boolean) => void;
  setComposerJsonMode: (enabled: boolean) => void;
  setComposerDraft: (draft: string, chatId?: string | null) => void;

  setSearchQuery: (q: string) => void;
  setSidebarFilter: (f: SidebarFilter) => void;
  setSelectedFolderId: (id: string | null) => void;

  getAllPersonas: () => PersonaRecord[];
  getAllPrompts: () => PromptTemplateRecord[];
  wipeAllLocalState: () => Promise<void>;
}

function readDraft(chatId: string | null): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(`${STORAGE_KEYS.DRAFT_PREFIX}${chatId ?? "new"}`) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(chatId: string | null, text: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${STORAGE_KEYS.DRAFT_PREFIX}${chatId ?? "new"}`;
    if (text) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage quota errors
  }
}

export const useChatStore = create<ChatState>((set, get) => ({
  hydrated: false,
  chats: [],
  activeChatId: null,
  isTemporaryDraft: false,
  temporaryChat: null,

  messagesByChat: {},
  artifactsByChat: {},

  folders: [],
  customPersonas: [],
  memories: [],
  customPrompts: [],

  activeStreams: {},
  composerModelId: DEFAULT_MODEL_ID,
  composerPersonaId: DEFAULT_PERSONA_ID,
  composerThinkingEffort: "auto",
  composerSearchEnabled: false,
  composerDeepResearch: false,
  composerJsonMode: false,
  composerDraft: "",

  searchQuery: "",
  sidebarFilter: "all",
  selectedFolderId: null,
  lastUndo: null,

  hydrate: async () => {
    const repo = getRepository();
    const [chats, folders, customPersonas, memories, customPrompts] = await Promise.all([
      repo.listChats({ limit: 200, includeArchived: true }),
      repo.listFolders(),
      repo.listPersonas(),
      repo.listMemories(),
      repo.listPrompts(),
    ]);
    set({
      hydrated: true,
      chats,
      folders,
      customPersonas: customPersonas.filter((p) => !p.isBuiltIn),
      memories,
      customPrompts: customPrompts.filter((p) => !p.isBuiltIn),
      composerDraft: readDraft(null),
    });
  },

  refreshSidebar: async () => {
    const chats = await getRepository().listChats({ limit: 200, includeArchived: true });
    set({ chats });
  },

  refreshVault: async (kind) => {
    const repo = getRepository();
    if (!kind || kind === "folders") set({ folders: await repo.listFolders() });
    if (!kind || kind === "personas") {
      set({ customPersonas: (await repo.listPersonas()).filter((p) => !p.isBuiltIn) });
    }
    if (!kind || kind === "memories") set({ memories: await repo.listMemories() });
    if (!kind || kind === "prompts") {
      set({ customPrompts: (await repo.listPrompts()).filter((p) => !p.isBuiltIn) });
    }
  },

  startNewChat: (opts) => {
    const personaId = opts?.personaId ?? get().composerPersonaId;
    set({
      activeChatId: null,
      isTemporaryDraft: Boolean(opts?.temporary),
      temporaryChat: null,
      composerPersonaId: personaId,
      selectedFolderId: opts?.folderId !== undefined ? opts.folderId : get().selectedFolderId,
      composerDraft: readDraft(null),
    });
  },

  selectChat: async (chatId) => {
    const repo = getRepository();
    const existingChat = get().chats.find((c) => c.id === chatId);
    const loadedMsgs = get().messagesByChat[chatId];
    if (!loadedMsgs) {
      const [msgs, arts] = await Promise.all([
        repo.listMessages(chatId),
        repo.listArtifacts(chatId),
      ]);
      const byId = indexMessagesById(msgs);
      const { patched } = selfHealTree(byId);
      for (const p of patched) {
        void repo.saveMessage(p);
      }
      set((s) => ({
        messagesByChat: { ...s.messagesByChat, [chatId]: byId },
        artifactsByChat: { ...s.artifactsByChat, [chatId]: arts },
      }));
    }

    set({
      activeChatId: chatId,
      isTemporaryDraft: false,
      temporaryChat: null,
      composerModelId: existingChat?.overrides?.modelId ?? existingChat?.modelId ?? get().composerModelId,
      composerPersonaId: existingChat?.personaId ?? get().composerPersonaId,
      composerDraft: readDraft(chatId),
    });
  },

  createPersistedChatIfNeeded: async (firstPrompt) => {
    const state = get();
    if (state.activeChatId) {
      const existing =
        state.temporaryChat?.id === state.activeChatId
          ? state.temporaryChat
          : state.chats.find((c) => c.id === state.activeChatId);
      if (existing) return existing;
    }

    const now = Date.now();
    const titleWords = firstPrompt.replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
    const title = titleWords
      ? titleWords.length > 48
        ? `${titleWords.slice(0, 45).trim()}…`
        : titleWords.charAt(0).toUpperCase() + titleWords.slice(1)
      : "New Conversation";

    const chat: ChatRecord = {
      id: createId(),
      title,
      folderId: state.isTemporaryDraft ? null : state.selectedFolderId,
      tags: [],
      personaId: state.composerPersonaId,
      modelId: state.composerModelId,
      rootMessageId: null,
      messageCount: 0,
      isPinned: false,
      isArchived: false,
      isTemporary: state.isTemporaryDraft,
      hasAttachments: false,
      hasArtifacts: false,
      hasGrounding: false,
      hasBookmarkedMessage: false,
      lastMessagePreview: firstPrompt.slice(0, 120),
      createdAt: now,
      updatedAt: now,
    };

    if (chat.isTemporary) {
      set({
        activeChatId: chat.id,
        temporaryChat: chat,
        messagesByChat: { ...state.messagesByChat, [chat.id]: {} },
        artifactsByChat: { ...state.artifactsByChat, [chat.id]: [] },
      });
    } else {
      await getRepository().saveChat(chat);
      set((s) => ({
        activeChatId: chat.id,
        chats: [chat, ...s.chats],
        messagesByChat: { ...s.messagesByChat, [chat.id]: {} },
        artifactsByChat: { ...s.artifactsByChat, [chat.id]: [] },
      }));
      publishSyncEvent({ type: "chats-changed", chatId: chat.id });
    }

    return chat;
  },

  updateChatMeta: async (chatId, patch) => {
    const state = get();
    if (state.temporaryChat?.id === chatId) {
      set({ temporaryChat: { ...state.temporaryChat, ...patch, updatedAt: Date.now() } });
      return;
    }
    const target = state.chats.find((c) => c.id === chatId);
    if (!target) return;
    const updated: ChatRecord = { ...target, ...patch, updatedAt: patch.updatedAt ?? Date.now() };
    set((s) => ({
      chats: s.chats
        .map((c) => (c.id === chatId ? updated : c))
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        }),
    }));
    await getRepository().saveChat(updated);
    publishSyncEvent({ type: "chats-changed", chatId });
  },

  updateChatOverrides: async (chatId, overrides) => {
    const target =
      get().temporaryChat?.id === chatId
        ? get().temporaryChat
        : get().chats.find((c) => c.id === chatId);
    if (!target) return;
    await get().updateChatMeta(chatId, {
      overrides: { ...(target.overrides ?? {}), ...overrides },
    });
  },

  deleteChat: async (chatId) => {
    const isTemp = get().temporaryChat?.id === chatId;
    set((s) => {
      const nextMsgs = { ...s.messagesByChat };
      const nextArts = { ...s.artifactsByChat };
      delete nextMsgs[chatId];
      delete nextArts[chatId];
      return {
        chats: s.chats.filter((c) => c.id !== chatId),
        activeChatId: s.activeChatId === chatId ? null : s.activeChatId,
        temporaryChat: isTemp ? null : s.temporaryChat,
        messagesByChat: nextMsgs,
        artifactsByChat: nextArts,
      };
    });
    if (!isTemp) {
      await getRepository().deleteChatCascade(chatId);
      publishSyncEvent({ type: "chats-changed", chatId });
    }
  },

  duplicateChat: async (chatId) => {
    const orig = get().chats.find((c) => c.id === chatId);
    if (!orig) return null;
    const repo = getRepository();
    const msgs = get().messagesByChat[chatId]
      ? Object.values(get().messagesByChat[chatId]!)
      : await repo.listMessages(chatId);

    const newChatId = createId();
    const idMap = new Map<string, string>();
    for (const m of msgs) idMap.set(m.id, createId());

    const clonedMsgs: MessageNode[] = msgs.map((m) => ({
      ...m,
      id: idMap.get(m.id)!,
      chatId: newChatId,
      parentId: m.parentId ? idMap.get(m.parentId) ?? null : null,
      childrenIds: m.childrenIds.map((cid) => idMap.get(cid) ?? cid),
    }));

    const now = Date.now();
    const newChat: ChatRecord = {
      ...orig,
      id: newChatId,
      title: `${orig.title} (Copy)`,
      rootMessageId: orig.rootMessageId ? idMap.get(orig.rootMessageId) ?? null : null,
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    };

    for (const m of clonedMsgs) await repo.saveMessage(m);
    await repo.saveChat(newChat);

    set((s) => ({
      chats: [newChat, ...s.chats],
      messagesByChat: { ...s.messagesByChat, [newChatId]: indexMessagesById(clonedMsgs) },
    }));
    publishSyncEvent({ type: "chats-changed", chatId: newChatId });
    return newChatId;
  },

  upsertMessage: async (msg, persist = true) => {
    const isTemp = get().temporaryChat?.id === msg.chatId;
    set((s) => {
      const existing = s.messagesByChat[msg.chatId] ?? {};
      return {
        messagesByChat: {
          ...s.messagesByChat,
          [msg.chatId]: { ...existing, [msg.id]: msg },
        },
      };
    });
    if (persist && !isTemp) {
      await getRepository().saveMessage(msg);
    }
  },

  switchBranch: async (chatId, parentId, childIndex) => {
    if (!parentId) {
      const msgs = Object.values(get().messagesByChat[chatId] ?? {})
        .filter((m) => m.parentId === null && !m.deletedAt)
        .sort((a, b) => a.createdAt - b.createdAt);
      const target = msgs[childIndex];
      if (!target) return;
      await get().updateChatMeta(chatId, { rootMessageId: target.id });
      return;
    }

    const parent = get().messagesByChat[chatId]?.[parentId];
    if (!parent) return;
    const clamped = Math.min(Math.max(0, childIndex), Math.max(0, parent.childrenIds.length - 1));
    await get().upsertMessage({ ...parent, activeChildIndex: clamped, updatedAt: Date.now() });
  },

  deleteSubtree: async (chatId, messageId) => {
    const byId = get().messagesByChat[chatId];
    const target = byId?.[messageId];
    if (!byId || !target) return;

    const idsToDelete = collectSubtreeIds(byId, messageId);
    const removedMessages = idsToDelete
      .map((id) => byId[id])
      .filter((m): m is MessageNode => Boolean(m));

    const parent = target.parentId ? byId[target.parentId] : undefined;
    const prevActiveChildIndex = parent?.activeChildIndex ?? 0;

    const nextById = { ...byId };
    for (const id of idsToDelete) delete nextById[id];

    let nextRoot = get().chats.find((c) => c.id === chatId)?.rootMessageId ?? null;
    if (parent && nextById[parent.id]) {
      const newChildren = parent.childrenIds.filter((cid) => cid !== messageId);
      const updatedParent: MessageNode = {
        ...parent,
        childrenIds: newChildren,
        activeChildIndex: Math.min(parent.activeChildIndex, Math.max(0, newChildren.length - 1)),
        updatedAt: Date.now(),
      };
      nextById[parent.id] = updatedParent;
      if (get().temporaryChat?.id !== chatId) {
        await getRepository().saveMessage(updatedParent);
      }
    } else if (nextRoot === messageId) {
      const fallbackRoot = Object.values(nextById)
        .filter((m) => m.parentId === null)
        .sort((a, b) => a.createdAt - b.createdAt)[0];
      nextRoot = fallbackRoot?.id ?? null;
    }

    set((s) => ({
      messagesByChat: { ...s.messagesByChat, [chatId]: nextById },
      lastUndo: {
        chatId,
        messages: removedMessages,
        parentId: target.parentId,
        removedChildId: messageId,
        prevActiveChildIndex,
      },
    }));

    if (get().temporaryChat?.id !== chatId) {
      await getRepository().deleteMessages(idsToDelete);
    }
    await get().updateChatMeta(chatId, {
      rootMessageId: nextRoot,
      messageCount: Object.keys(nextById).length,
    });
  },

  undoDeleteSubtree: async () => {
    const undo = get().lastUndo;
    if (!undo) return;
    const isTemp = get().temporaryChat?.id === undo.chatId;
    const repo = getRepository();

    const byId = { ...(get().messagesByChat[undo.chatId] ?? {}) };
    for (const m of undo.messages) {
      byId[m.id] = m;
      if (!isTemp) await repo.saveMessage(m);
    }
    if (undo.parentId && byId[undo.parentId]) {
      const parent = byId[undo.parentId]!;
      const updatedParent: MessageNode = {
        ...parent,
        childrenIds: Array.from(new Set([...parent.childrenIds, undo.removedChildId])),
        activeChildIndex: undo.prevActiveChildIndex,
      };
      byId[parent.id] = updatedParent;
      if (!isTemp) await repo.saveMessage(updatedParent);
    }

    set((s) => ({
      messagesByChat: { ...s.messagesByChat, [undo.chatId]: byId },
      lastUndo: null,
    }));
    await get().updateChatMeta(undo.chatId, { messageCount: Object.keys(byId).length });
  },

  toggleBookmark: async (chatId, messageId) => {
    const msg = get().messagesByChat[chatId]?.[messageId];
    if (!msg) return;
    const next = { ...msg, isBookmarked: !msg.isBookmarked, updatedAt: Date.now() };
    await get().upsertMessage(next);
    const hasAny = Object.values(get().messagesByChat[chatId] ?? {}).some((m) => m.isBookmarked);
    await get().updateChatMeta(chatId, { hasBookmarkedMessage: hasAny });
  },

  setFeedback: async (chatId, messageId, feedback) => {
    const msg = get().messagesByChat[chatId]?.[messageId];
    if (!msg) return;
    await get().upsertMessage({ ...msg, feedback, updatedAt: Date.now() });
  },

  saveArtifact: async (artifact) => {
    const isTemp = get().temporaryChat?.id === artifact.chatId;
    set((s) => {
      const list = s.artifactsByChat[artifact.chatId] ?? [];
      const idx = list.findIndex((a) => a.id === artifact.id);
      const next = idx >= 0 ? list.map((a, i) => (i === idx ? artifact : a)) : [...list, artifact];
      return { artifactsByChat: { ...s.artifactsByChat, [artifact.chatId]: next } };
    });
    if (!isTemp) {
      await getRepository().saveArtifact(artifact);
      await get().updateChatMeta(artifact.chatId, { hasArtifacts: true });
    }
  },

  updateArtifactVersion: async (chatId, artifactId, code, source) => {
    const art = (get().artifactsByChat[chatId] ?? []).find((a) => a.id === artifactId);
    if (!art) return;
    const nextVersionNum = (art.versions[art.versions.length - 1]?.version ?? 0) + 1;
    const updated: ArtifactRecord = {
      ...art,
      versions: [
        ...art.versions,
        {
          version: nextVersionNum,
          code,
          title: art.title,
          language: art.language,
          createdAt: Date.now(),
          source,
        },
      ],
      activeVersion: nextVersionNum,
      updatedAt: Date.now(),
    };
    await get().saveArtifact(updated);
  },

  setArtifactActiveVersion: async (chatId, artifactId, version) => {
    const art = (get().artifactsByChat[chatId] ?? []).find((a) => a.id === artifactId);
    if (!art) return;
    await get().saveArtifact({ ...art, activeVersion: version, updatedAt: Date.now() });
  },

  saveFolder: async (folder) => {
    set((s) => {
      const exists = s.folders.some((f) => f.id === folder.id);
      return {
        folders: exists
          ? s.folders.map((f) => (f.id === folder.id ? folder : f))
          : [...s.folders, folder].sort((a, b) => a.name.localeCompare(b.name)),
      };
    });
    await getRepository().saveFolder(folder);
    publishSyncEvent({ type: "vault-changed", kind: "folders" });
  },

  deleteFolder: async (folderId) => {
    set((s) => ({
      folders: s.folders.filter((f) => f.id !== folderId),
      chats: s.chats.map((c) => (c.folderId === folderId ? { ...c, folderId: null } : c)),
      selectedFolderId: s.selectedFolderId === folderId ? null : s.selectedFolderId,
    }));
    await getRepository().deleteFolder(folderId);
    publishSyncEvent({ type: "vault-changed", kind: "folders" });
  },

  savePersona: async (persona) => {
    set((s) => {
      const exists = s.customPersonas.some((p) => p.id === persona.id);
      return {
        customPersonas: exists
          ? s.customPersonas.map((p) => (p.id === persona.id ? persona : p))
          : [persona, ...s.customPersonas],
      };
    });
    await getRepository().savePersona(persona);
    publishSyncEvent({ type: "vault-changed", kind: "personas" });
  },

  deletePersona: async (personaId) => {
    set((s) => ({ customPersonas: s.customPersonas.filter((p) => p.id !== personaId) }));
    await getRepository().deletePersona(personaId);
    publishSyncEvent({ type: "vault-changed", kind: "personas" });
  },

  saveMemory: async (memory) => {
    set((s) => {
      const exists = s.memories.some((m) => m.id === memory.id);
      return {
        memories: exists
          ? s.memories.map((m) => (m.id === memory.id ? memory : m))
          : [memory, ...s.memories],
      };
    });
    await getRepository().saveMemory(memory);
    publishSyncEvent({ type: "vault-changed", kind: "memories" });
  },

  deleteMemory: async (memoryId) => {
    set((s) => ({ memories: s.memories.filter((m) => m.id !== memoryId) }));
    await getRepository().deleteMemory(memoryId);
    publishSyncEvent({ type: "vault-changed", kind: "memories" });
  },

  savePrompt: async (prompt) => {
    set((s) => {
      const exists = s.customPrompts.some((p) => p.id === prompt.id);
      return {
        customPrompts: exists
          ? s.customPrompts.map((p) => (p.id === prompt.id ? prompt : p))
          : [prompt, ...s.customPrompts],
      };
    });
    await getRepository().savePrompt(prompt);
    publishSyncEvent({ type: "vault-changed", kind: "prompts" });
  },

  deletePrompt: async (promptId) => {
    set((s) => ({ customPrompts: s.customPrompts.filter((p) => p.id !== promptId) }));
    await getRepository().deletePrompt(promptId);
    publishSyncEvent({ type: "vault-changed", kind: "prompts" });
  },

  incrementPromptUsage: async (promptId) => {
    const custom = get().customPrompts.find((p) => p.id === promptId);
    if (!custom) return;
    await get().savePrompt({ ...custom, usageCount: custom.usageCount + 1, updatedAt: Date.now() });
  },

  setStreamStatus: (chatId, status) =>
    set((s) => {
      const next = { ...s.activeStreams };
      if (status) next[chatId] = status;
      else delete next[chatId];
      return { activeStreams: next };
    }),

  setComposerModel: (composerModelId) => set({ composerModelId }),
  setComposerPersona: (composerPersonaId) => set({ composerPersonaId }),
  setComposerThinkingEffort: (composerThinkingEffort) => set({ composerThinkingEffort }),
  setComposerSearchEnabled: (composerSearchEnabled) => set({ composerSearchEnabled }),
  setComposerDeepResearch: (composerDeepResearch) => set({ composerDeepResearch }),
  setComposerJsonMode: (composerJsonMode) => set({ composerJsonMode }),
  setComposerDraft: (composerDraft, chatId) => {
    set({ composerDraft });
    writeDraft(chatId !== undefined ? chatId : get().activeChatId, composerDraft);
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSidebarFilter: (sidebarFilter) => set({ sidebarFilter }),
  setSelectedFolderId: (selectedFolderId) => set({ selectedFolderId }),

  getAllPersonas: () => [...BUILT_IN_PERSONAS, ...get().customPersonas],
  getAllPrompts: () => [...BUILT_IN_PROMPT_TEMPLATES, ...get().customPrompts],

  wipeAllLocalState: async () => {
    await getRepository().deleteAllData();
    publishSyncEvent({ type: "data-wiped" });
    set({
      chats: [],
      activeChatId: null,
      temporaryChat: null,
      messagesByChat: {},
      artifactsByChat: {},
      folders: [],
      customPersonas: [],
      memories: [],
      customPrompts: [],
      activeStreams: {},
      composerDraft: "",
    });
  },
}));
