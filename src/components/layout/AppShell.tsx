"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect } from "react";
import { UploadCloud, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { ChatStream } from "@/components/chat/ChatStream";
import { FloatingComposer } from "@/components/composer/FloatingComposer";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { OverlayHost } from "@/components/layout/OverlayHost";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/sidebar/Sidebar";
import type { BentoStarter } from "@/config/starters";
import { useAttachments } from "@/hooks/useAttachments";
import { useChatStream } from "@/hooks/useChatStream";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { subscribeSyncEvents } from "@/lib/db/sync";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { ArtifactRecord, AttachmentMeta } from "@/types";

const ArtifactSplitPane = dynamic(
  () => import("@/components/artifacts/ArtifactSplitPane").then((m) => m.ArtifactSplitPane),
  { ssr: false },
);

interface AppShellProps {
  initialChatId?: string;
}

export function AppShell({ initialChatId }: AppShellProps) {
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const syncedModels = useSettingsStore((s) => s.settings.syncedModels);
  const autoSyncBestModel = useSettingsStore((s) => s.settings.autoSyncBestModel);
  const defaultModelId = useSettingsStore((s) => s.settings.defaultModelId);
  const hydrateChats = useChatStore((s) => s.hydrate);
  const refreshSidebar = useChatStore((s) => s.refreshSidebar);
  const refreshVault = useChatStore((s) => s.refreshVault);
  const selectChat = useChatStore((s) => s.selectChat);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeStreams = useChatStore((s) => s.activeStreams);
  const chats = useChatStore((s) => s.chats);
  const composerModelId = useChatStore((s) => s.composerModelId);
  const setComposerModel = useChatStore((s) => s.setComposerModel);
  const setComposerPersona = useChatStore((s) => s.setComposerPersona);
  const setComposerThinkingEffort = useChatStore((s) => s.setComposerThinkingEffort);
  const setComposerSearchEnabled = useChatStore((s) => s.setComposerSearchEnabled);

  const zenMode = useUiStore((s) => s.zenMode);
  const artifactPaneOpen = useUiStore((s) => s.artifactPaneOpen);
  const isOnline = useUiStore((s) => s.isOnline);
  const setIsOnline = useUiStore((s) => s.setIsOnline);
  const isDragOverWindow = useUiStore((s) => s.isDragOverWindow);
  const setDragOverWindow = useUiStore((s) => s.setDragOverWindow);

  const { sendMessage, editAndFork, regenerateMessage, continueMessage, stopStream } = useChatStream();
  const {
    attachments,
    isProcessing,
    totalEstimatedTokens,
    addFiles,
    addPastedTextAsFile,
    removeAttachment,
    clearAttachments,
  } = useAttachments();

  useKeyboardShortcuts({ onStopStream: stopStream });

  // Hydrate settings + IndexedDB chats on mount
  useEffect(() => {
    void hydrateSettings();
    void hydrateChats().then(() => {
      if (initialChatId) {
        void selectChat(initialChatId);
      }
    });
  }, [hydrateChats, hydrateSettings, initialChatId, selectChat]);

  // Automatically keep the active composer model pointed at a LIVE discovered model
  useEffect(() => {
    if (syncedModels.length === 0) return;
    const isCurrentAlive = syncedModels.some((m) => m.id === composerModelId);
    if (!isCurrentAlive || (autoSyncBestModel && !activeChatId && composerModelId !== defaultModelId)) {
      setComposerModel(defaultModelId);
    }
  }, [activeChatId, autoSyncBestModel, composerModelId, defaultModelId, setComposerModel, syncedModels]);

  // Multi-tab real-time sync listener
  useEffect(() => {
    return subscribeSyncEvents((msg) => {
      if (msg.type === "chats-changed") void refreshSidebar();
      else if (msg.type === "settings-changed") void hydrateSettings();
      else if (msg.type === "vault-changed") void refreshVault(msg.kind);
      else if (msg.type === "data-wiped") void hydrateChats();
    });
  }, [hydrateChats, hydrateSettings, refreshSidebar, refreshVault]);

  // Online / offline detector + production-only Service Worker registration
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [setIsOnline]);

  // Warn before closing tab during active streaming
  const hasAnyActiveStream = Object.keys(activeStreams).length > 0;
  useEffect(() => {
    if (!hasAnyActiveStream) return;
    const beforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [hasAnyActiveStream]);

  // Sync browser tab title with active conversation
  useEffect(() => {
    const active = chats.find((c) => c.id === activeChatId);
    document.title = active
      ? `${active.title} — Nexus AI 3D`
      : "Nexus AI 3D — Engineered by Mukul Saini";
  }, [activeChatId, chats]);

  // Window-wide drag & drop overlay
  const handleDragEnter = useCallback(
    (ev: React.DragEvent) => {
      if (ev.dataTransfer.types.includes("Files")) {
        ev.preventDefault();
        setDragOverWindow(true);
      }
    },
    [setDragOverWindow],
  );

  const handleDrop = useCallback(
    (ev: React.DragEvent) => {
      ev.preventDefault();
      setDragOverWindow(false);
      if (ev.dataTransfer.files.length > 0) {
        void addFiles(ev.dataTransfer.files);
      }
    },
    [addFiles, setDragOverWindow],
  );

  const handlePickStarter = useCallback(
    (starter: BentoStarter) => {
      if (starter.personaId) setComposerPersona(starter.personaId);
      if (starter.thinkingEffort) setComposerThinkingEffort(starter.thinkingEffort);
      if (starter.searchEnabled !== undefined) setComposerSearchEnabled(starter.searchEnabled);
      void sendMessage({
        prompt: starter.prompt,
        overridePersonaId: starter.personaId,
        overrideThinkingEffort: starter.thinkingEffort,
        overrideSearchEnabled: starter.searchEnabled,
      });
    },
    [sendMessage, setComposerPersona, setComposerSearchEnabled, setComposerThinkingEffort],
  );

  const handleSend = useCallback(
    async (prompt: string, files: AttachmentMeta[]) => {
      await sendMessage({ prompt, attachments: files });
    },
    [sendMessage],
  );

  return (
    <ErrorBoundary scope="Nexus AI 3D">
      <div
        onDragEnter={handleDragEnter}
        onDragOver={(ev) => {
          if (ev.dataTransfer.types.includes("Files")) ev.preventDefault();
        }}
        onDrop={handleDrop}
        className="relative flex h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      >
        {/* Left Navigation Sidebar */}
        {!zenMode && <Sidebar />}

        {/* Main Chat Workspace Column */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {!zenMode && <TopBar />}

          {!isOnline && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 border-b border-[var(--status-amber)]/30 bg-[var(--status-amber-soft)] px-3 py-1.5 text-xs font-medium text-[var(--status-amber)]"
            >
              <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
              Offline mode — local chat history remains searchable. Reconnect to send new prompts.
            </div>
          )}

          <ErrorBoundary scope="Conversation stream">
            <ChatStream
              onPickStarter={handlePickStarter}
              onEditFork={(id, text) => activeChatId && void editAndFork(activeChatId, id, text)}
              onRegenerate={(id) => activeChatId && void regenerateMessage(activeChatId, id)}
              onContinue={(id) => activeChatId && void continueMessage(activeChatId, id)}
              onSendFollowUp={(prompt) => void sendMessage({ prompt })}
            />
          </ErrorBoundary>

          <FloatingComposer
            attachments={attachments}
            isProcessingFiles={isProcessing}
            totalAttachmentTokens={totalEstimatedTokens}
            onAddFiles={addFiles}
            onAddPastedText={addPastedTextAsFile}
            onRemoveAttachment={removeAttachment}
            onClearAttachments={clearAttachments}
            onSend={handleSend}
            onStop={() => stopStream(activeChatId)}
            onEditLastUserMessage={() => toast.info("Hover any user message and click Edit to fork a new branch.")}
          />
        </div>

        {/* Live Interactive Artifacts Split-Pane Canvas (mounted only when open) */}
        {artifactPaneOpen && (
          <ErrorBoundary scope="Artifact Canvas">
            <ArtifactSplitPane
              onFixErrorWithAi={(artifact: ArtifactRecord, errorMessage: string) => {
                const latest =
                  artifact.versions.find((v) => v.version === artifact.activeVersion) ??
                  artifact.versions[artifact.versions.length - 1];
                void sendMessage({
                  prompt: `Fix this runtime error in the "${artifact.title}" (${artifact.language}) artifact and return the full corrected code block:\n\nError: ${errorMessage}\n\n\`\`\`${artifact.language}\n${latest?.code ?? ""}\n\`\`\``,
                });
              }}
            />
          </ErrorBoundary>
        )}

        {/* Lazy-loaded Modals, Command Palette, Diagnostics HUD & Lightbox */}
        <OverlayHost />

        {/* Full-Window Drag-and-Drop Overlay Curtain */}
        {isDragOverWindow && (
          <div
            onDragLeave={() => setDragOverWindow(false)}
            onDrop={handleDrop}
            className="fixed inset-0 z-[var(--z-dropzone)] flex flex-col items-center justify-center gap-3 border-2 border-dashed border-[var(--accent-base)] bg-[var(--bg-canvas)]/90 backdrop-blur-md"
          >
            <UploadCloud className="h-12 w-12 text-[var(--accent-base)]" strokeWidth={1.75} />
            <p className="text-lg font-semibold text-[var(--text-primary)]">
              Drop images, PDFs, or code files
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Up to 10 attachments • 10 MB max per file • Per-turn lifecycle
            </p>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
