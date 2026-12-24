"use client";

import { useDeferredValue, useMemo, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Archive,
  BookOpen,
  Brain,
  Copy,
  Download,
  EyeOff,
  Folder,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { APP_CREATOR, APP_NAME } from "@/config/constants";
import { getActivePath } from "@/lib/db/dag";
import { downloadChatMarkdown } from "@/lib/db/import-export";
import { cn, createId, getDateGroupLabel } from "@/lib/utils/tokens";
import { useChatStore, type SidebarFilter } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { ChatRecord } from "@/types";
import { NexusLogo } from "@/components/layout/NexusLogo";

const FILTER_PILLS: readonly { id: SidebarFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pinned", label: "Pinned" },
  { id: "bookmarked", label: "Saved" },
  { id: "artifacts", label: "Canvas" },
  { id: "grounding", label: "Web" },
  { id: "archived", label: "Archive" },
];

export function Sidebar() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const sidebarWidth = useUiStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUiStore((s) => s.setSidebarWidth);
  const mobileDrawerOpen = useUiStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useUiStore((s) => s.setMobileDrawerOpen);
  const openModal = useUiStore((s) => s.openModal);

  const chats = useChatStore((s) => s.chats);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeStreams = useChatStore((s) => s.activeStreams);
  const messagesByChat = useChatStore((s) => s.messagesByChat);
  const folders = useChatStore((s) => s.folders);
  const selectedFolderId = useChatStore((s) => s.selectedFolderId);
  const setSelectedFolderId = useChatStore((s) => s.setSelectedFolderId);
  const searchQuery = useChatStore((s) => s.searchQuery);
  const setSearchQuery = useChatStore((s) => s.setSearchQuery);
  const sidebarFilter = useChatStore((s) => s.sidebarFilter);
  const setSidebarFilter = useChatStore((s) => s.setSidebarFilter);

  const startNewChat = useChatStore((s) => s.startNewChat);
  const selectChat = useChatStore((s) => s.selectChat);
  const updateChatMeta = useChatStore((s) => s.updateChatMeta);
  const deleteChat = useChatStore((s) => s.deleteChat);
  const duplicateChat = useChatStore((s) => s.duplicateChat);
  const saveFolder = useChatStore((s) => s.saveFolder);
  const deleteFolder = useChatStore((s) => s.deleteFolder);

  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const serverKeyCount = useSettingsStore((s) => s.serverKeyCount);
  const byokKeysMeta = useSettingsStore((s) => s.byokKeysMeta);
  const byokMasked = useSettingsStore((s) => s.byokMasked);
  const includeReasoningInExport = useSettingsStore((s) => s.settings.includeReasoningInExport);

  const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase());
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const filteredChats = useMemo(() => {
    return chats.filter((c) => {
      if (sidebarFilter === "archived") {
        if (!c.isArchived) return false;
      } else if (c.isArchived) {
        return false;
      }
      if (sidebarFilter === "pinned" && !c.isPinned) return false;
      if (sidebarFilter === "bookmarked" && !c.hasBookmarkedMessage) return false;
      if (sidebarFilter === "artifacts" && !c.hasArtifacts) return false;
      if (sidebarFilter === "grounding" && !c.hasGrounding) return false;
      if (selectedFolderId !== null && c.folderId !== selectedFolderId) return false;

      if (!deferredQuery) return true;
      if (c.title.toLowerCase().includes(deferredQuery)) return true;
      if (c.lastMessagePreview.toLowerCase().includes(deferredQuery)) return true;
      const loaded = messagesByChat[c.id];
      if (loaded) {
        return Object.values(loaded).some((m) => m.content.toLowerCase().includes(deferredQuery));
      }
      return false;
    });
  }, [chats, deferredQuery, messagesByChat, selectedFolderId, sidebarFilter]);

  const groupedChats = useMemo(() => {
    const pinned = filteredChats.filter((c) => c.isPinned);
    const unpinned = filteredChats.filter((c) => !c.isPinned);
    const buckets = new Map<string, ChatRecord[]>();
    if (pinned.length > 0) buckets.set("Pinned", pinned);

    for (const chat of unpinned) {
      const label = getDateGroupLabel(chat.updatedAt);
      const list = buckets.get(label) ?? [];
      list.push(chat);
      buckets.set(label, list);
    }
    return Array.from(buckets.entries());
  }, [filteredChats]);

  const handleResizeStart = (ev: React.MouseEvent) => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startW = sidebarWidth;
    const onMove = (m: MouseEvent) => setSidebarWidth(startW + (m.clientX - startX));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    await saveFolder({
      id: createId(),
      name,
      color: "indigo",
      icon: "folder",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    setNewFolderName("");
    setCreatingFolder(false);
    toast.success(`Folder "${name}" created.`);
  };

  const activeByokCount = byokKeysMeta.filter((k) => k.enabled).length;
  const totalKeyCount = activeByokCount + serverKeyCount;
  const hasApiKey = serverKeyConfigured || Boolean(byokMasked);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[var(--bg-surface-1)] text-[var(--text-primary)]">
      {/* Brand header + Close on mobile */}
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <NexusLogo size={26} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-bold tracking-tight">{APP_NAME}</div>
            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  hasApiKey ? "bg-[var(--status-emerald)] pulse-dot" : "bg-[var(--status-amber)]",
                )}
                aria-hidden="true"
              />
              {hasApiKey
                ? totalKeyCount > 1
                  ? `${totalKeyCount} Keys Rotating`
                  : byokMasked
                    ? "BYOK Ready"
                    : "Server Ready"
                : "Key Required"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Close sidebar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] lg:hidden"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Primary actions: New Chat + Temporary */}
      <div className="flex gap-1.5 p-2.5 pb-1.5">
        <button
          type="button"
          onClick={() => {
            startNewChat({ temporary: false });
            setMobileDrawerOpen(false);
          }}
          className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          New chat
        </button>
        <button
          type="button"
          onClick={() => {
            startNewChat({ temporary: true });
            setMobileDrawerOpen(false);
            toast.info("Temporary chat active (not saved to history).");
          }}
          aria-label="New temporary incognito chat"
          title="Temporary chat (zero local history)"
          className="touch-target inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] transition hover:border-[var(--status-amber)]/50 hover:text-[var(--status-amber)]"
        >
          <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Search */}
      <div className="px-2.5 py-1.5">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats..."
            aria-label="Search conversations"
            className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
          />
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1 px-2.5 pb-2">
        {FILTER_PILLS.map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setSidebarFilter(pill.id)}
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition",
              sidebarFilter === pill.id
                ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
            )}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Folders strip */}
      <div className="border-y border-[var(--border-subtle)]/70 px-2.5 py-1.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.08em] transition",
              selectedFolderId === null ? "text-[var(--accent-base)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            Folders
          </button>
          <button
            type="button"
            onClick={() => setCreatingFolder((p) => !p)}
            aria-label="Create folder"
            className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
          >
            <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {creatingFolder && (
          <div className="mt-1.5 flex gap-1">
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreateFolder();
                if (e.key === "Escape") setCreatingFolder(false);
              }}
              placeholder="Folder name..."
              autoFocus
              className="h-7 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-2 text-xs outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreateFolder()}
              className="rounded-md bg-[var(--accent-base)] px-2 text-[11px] font-medium text-[var(--accent-fg)]"
            >
              Add
            </button>
          </div>
        )}

        {folders.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {folders.map((f) => (
              <div key={f.id} className="group inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(selectedFolderId === f.id ? null : f.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition",
                    selectedFolderId === f.id
                      ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]",
                  )}
                >
                  <Folder className="h-3 w-3" strokeWidth={1.75} />
                  {f.name}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteFolder(f.id)}
                  aria-label={`Delete folder ${f.name}`}
                  className="hidden h-4 w-4 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--status-crimson)] group-hover:inline-flex"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Chat List */}
      <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2 py-2">
        {groupedChats.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
            {searchQuery ? "No matching chats found." : "Start a conversation to build your local history."}
          </div>
        ) : (
          groupedChats.map(([groupLabel, items]) => (
            <div key={groupLabel} className="mb-3">
              <div className="sticky top-0 z-10 bg-[var(--bg-surface-1)]/95 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)] backdrop-blur-sm">
                {groupLabel}
              </div>
              <div className="space-y-0.5">
                {items.map((chat) => {
                  const isActive = chat.id === activeChatId;
                  const isStreaming = Boolean(activeStreams[chat.id]);
                  return (
                    <div
                      key={chat.id}
                      className={cn(
                        "group relative flex items-center gap-1 rounded-lg px-2 py-1.5 transition",
                        isActive
                          ? "bg-[var(--bg-surface-3)] text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--accent-base)]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void selectChat(chat.id);
                          setMobileDrawerOpen(false);
                        }}
                        aria-current={isActive ? "page" : undefined}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        {isStreaming ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-base)]" />
                        ) : chat.isPinned ? (
                          <Pin className="h-3 w-3 shrink-0 text-[var(--accent-base)]" strokeWidth={1.75} />
                        ) : chat.hasGrounding ? (
                          <Globe className="h-3 w-3 shrink-0 text-[var(--status-cyan)]" strokeWidth={1.75} />
                        ) : chat.hasArtifacts ? (
                          <Layers className="h-3 w-3 shrink-0 text-[var(--status-violet)]" strokeWidth={1.75} />
                        ) : null}
                        <span className="truncate text-xs font-medium">{chat.title}</span>
                      </button>

                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`Actions for ${chat.title}`}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] opacity-0 transition hover:bg-[var(--bg-surface-4)] hover:text-[var(--text-primary)] focus:opacity-100 group-hover:opacity-100"
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            sideOffset={4}
                            className="z-[var(--z-dropdown)] w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--shadow-popover)]"
                          >
                            <DropdownMenu.Item
                              onSelect={() => {
                                const next = window.prompt("Rename conversation", chat.title);
                                if (next?.trim()) void updateChatMeta(chat.id, { title: next.trim() });
                              }}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs outline-none hover:bg-[var(--bg-surface-3)]"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} /> Rename
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => void updateChatMeta(chat.id, { isPinned: !chat.isPinned })}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs outline-none hover:bg-[var(--bg-surface-3)]"
                            >
                              <Pin className="h-3.5 w-3.5" strokeWidth={1.75} />
                              {chat.isPinned ? "Unpin" : "Pin to top"}
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => void updateChatMeta(chat.id, { isArchived: !chat.isArchived })}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs outline-none hover:bg-[var(--bg-surface-3)]"
                            >
                              <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
                              {chat.isArchived ? "Unarchive" : "Archive"}
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => void duplicateChat(chat.id).then((id) => id && toast.success("Chat duplicated."))}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs outline-none hover:bg-[var(--bg-surface-3)]"
                            >
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} /> Duplicate
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => {
                                const path = getActivePath(messagesByChat[chat.id] ?? {}, chat.rootMessageId);
                                downloadChatMarkdown(chat, path, { includeReasoning: includeReasoningInExport });
                              }}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs outline-none hover:bg-[var(--bg-surface-3)]"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.75} /> Export .md
                            </DropdownMenu.Item>
                            <DropdownMenu.Separator className="my-1 h-px bg-[var(--border-subtle)]" />
                            <DropdownMenu.Item
                              onSelect={() => void deleteChat(chat.id)}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--status-crimson)] outline-none hover:bg-[var(--status-crimson-soft)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} /> Delete
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      {/* Vault Shortcuts & Settings Footer */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-2">
        <div className="grid grid-cols-4 gap-1 pb-2">
          <button
            type="button"
            onClick={() => openModal("persona-builder")}
            title="Custom Gems / Personas"
            className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            Gems
          </button>
          <button
            type="button"
            onClick={() => openModal("memory-vault")}
            title="Persistent Memory Vault"
            className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Brain className="h-3.5 w-3.5" strokeWidth={1.75} />
            Memory
          </button>
          <button
            type="button"
            onClick={() => openModal("prompt-library")}
            title="Prompt Library"
            className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            Prompts
          </button>
          <button
            type="button"
            onClick={() => openModal("import-export")}
            title="Import / Export Backup"
            className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            Backup
          </button>
        </div>

        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={() => openModal("settings", "general")}
            className="flex flex-1 items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
              Settings & Vault
            </span>
            {!hasApiKey && (
              <span className="rounded-full bg-[var(--status-amber-soft)] px-1.5 py-0.5 text-[10px] text-[var(--status-amber)]">
                Add Key
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => openModal("plans")}
            className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/70 px-2 py-2 text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-base)]"
            title="Free Forever & Direct Provider Upgrades"
          >
            Free/Pro
          </button>
        </div>

        <div className="pt-1.5 text-center text-[10px] text-[var(--text-muted)]">
          Engineered by {APP_CREATOR}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible + resizable sidebar */}
      {sidebarOpen && (
        <aside
          aria-label="Workspace sidebar"
          className="no-print relative hidden h-full shrink-0 border-r border-[var(--border-subtle)] lg:block"
          style={{ width: sidebarWidth }}
        >
          {sidebarBody}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            onMouseDown={handleResizeStart}
            className="absolute right-0 top-0 bottom-0 z-10 w-1 cursor-col-resize bg-transparent transition hover:bg-[var(--accent-base)]/50"
          />
        </aside>
      )}

      {/* Mobile slide-over drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-[var(--z-modal)] flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-[var(--bg-scrim)] backdrop-blur-sm"
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[85vw] border-r border-[var(--border-strong)] shadow-[var(--shadow-popover)]">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
