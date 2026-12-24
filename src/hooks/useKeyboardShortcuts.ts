"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { getActivePath } from "@/lib/db/dag";
import { downloadChatMarkdown } from "@/lib/db/import-export";
import { copyToClipboard } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

interface UseKeyboardShortcutsOptions {
  onStopStream: (chatId?: string | null) => void;
}

/**
 * Global OS-aware hotkey bindings (Domain 13: P700–P710).
 */
export function useKeyboardShortcuts({ onStopStream }: UseKeyboardShortcutsOptions) {
  useEffect(() => {
    const handler = (ev: KeyboardEvent) => {
      const mod = ev.metaKey || ev.ctrlKey;
      const target = ev.target as HTMLElement | null;
      const isEditingField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable === true;

      // Cmd/Ctrl + K: Command Palette
      if (mod && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        const ui = useUiStore.getState();
        if (ui.activeModal === "command-palette") ui.closeModal();
        else ui.openModal("command-palette");
        return;
      }

      // Cmd/Ctrl + J: Quick-switch chats (opens palette)
      if (mod && ev.key.toLowerCase() === "j") {
        ev.preventDefault();
        useUiStore.getState().openModal("command-palette");
        return;
      }

      // Cmd/Ctrl + B: Toggle sidebar
      if (mod && ev.key.toLowerCase() === "b") {
        ev.preventDefault();
        useUiStore.getState().toggleSidebar();
        return;
      }

      // Cmd/Ctrl + .: Toggle Live Artifact Canvas
      if (mod && ev.key === ".") {
        ev.preventDefault();
        useUiStore.getState().toggleArtifactPane();
        return;
      }

      // Cmd/Ctrl + Shift + O: New chat
      if (mod && ev.shiftKey && ev.key.toLowerCase() === "o") {
        ev.preventDefault();
        useChatStore.getState().startNewChat({ temporary: false });
        return;
      }

      // Cmd/Ctrl + Shift + I: Temporary (Incognito) chat
      if (mod && ev.shiftKey && ev.key.toLowerCase() === "i") {
        ev.preventDefault();
        useChatStore.getState().startNewChat({ temporary: true });
        toast.info("Temporary chat started (zero local history saved).");
        return;
      }

      // Cmd/Ctrl + Shift + C: Copy last AI response
      if (mod && ev.shiftKey && ev.key.toLowerCase() === "c") {
        const chatState = useChatStore.getState();
        const activeId = chatState.activeChatId;
        if (!activeId) return;
        const chat =
          chatState.temporaryChat?.id === activeId
            ? chatState.temporaryChat
            : chatState.chats.find((c) => c.id === activeId);
        if (!chat) return;
        const path = getActivePath(chatState.messagesByChat[activeId] ?? {}, chat.rootMessageId);
        const lastAi = [...path].reverse().find((m) => m.role === "assistant");
        if (lastAi?.content) {
          ev.preventDefault();
          void copyToClipboard(lastAi.content).then((ok) => {
            if (ok) toast.success("Copied last AI response.");
          });
        }
        return;
      }

      // Cmd/Ctrl + Shift + E: Export current chat as Markdown
      if (mod && ev.shiftKey && ev.key.toLowerCase() === "e") {
        ev.preventDefault();
        const chatState = useChatStore.getState();
        const activeId = chatState.activeChatId;
        if (!activeId) return;
        const chat =
          chatState.temporaryChat?.id === activeId
            ? chatState.temporaryChat
            : chatState.chats.find((c) => c.id === activeId);
        if (!chat) return;
        const path = getActivePath(chatState.messagesByChat[activeId] ?? {}, chat.rootMessageId);
        downloadChatMarkdown(chat, path, {
          includeReasoning: useSettingsStore.getState().settings.includeReasoningInExport,
        });
        toast.success("Exported chat to Markdown.");
        return;
      }

      // Alt + T: Toggle DeepThink
      if (ev.altKey && ev.key.toLowerCase() === "t") {
        ev.preventDefault();
        const chatState = useChatStore.getState();
        const next = chatState.composerThinkingEffort === "off" ? "medium" : "off";
        chatState.setComposerThinkingEffort(next);
        toast.info(`DeepThink: ${next === "off" ? "Off" : "On (Medium)"}`);
        return;
      }

      // Alt + W: Toggle Live Web Search Grounding
      if (ev.altKey && ev.key.toLowerCase() === "w") {
        ev.preventDefault();
        const chatState = useChatStore.getState();
        const next = !chatState.composerSearchEnabled;
        chatState.setComposerSearchEnabled(next);
        toast.info(`Live Google Search: ${next ? "On" : "Off"}`);
        return;
      }

      // Escape: close top modal first, else stop active stream
      if (ev.key === "Escape") {
        const ui = useUiStore.getState();
        if (ui.activeModal) {
          ev.preventDefault();
          ui.closeModal();
          return;
        }
        const activeId = useChatStore.getState().activeChatId;
        if (activeId && useChatStore.getState().activeStreams[activeId]) {
          ev.preventDefault();
          onStopStream(activeId);
          toast.info("Generation stopped.");
        }
        return;
      }

      // ?: Keyboard shortcuts cheatsheet (when not typing in a field)
      if (!isEditingField && !mod && !ev.altKey && ev.key === "?") {
        ev.preventDefault();
        useUiStore.getState().openModal("shortcuts");
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onStopStream]);
}
