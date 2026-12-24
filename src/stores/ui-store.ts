"use client";

import { create } from "zustand";
import type { ArtifactPaneMode, ArtifactPreviewViewport } from "@/types";

export type ModalId =
  | "command-palette"
  | "settings"
  | "persona-builder"
  | "memory-vault"
  | "prompt-library"
  | "shortcuts"
  | "import-export"
  | "system-inspector"
  | "diagnostics"
  | "live-voice"
  | "privacy"
  | "plans"
  | "lightbox"
  | null;

export interface LightboxPayload {
  src: string;
  alt: string;
  subtitle?: string;
}

interface UiState {
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  mobileDrawerOpen: boolean;
  zenMode: boolean;

  artifactPaneOpen: boolean;
  artifactPaneWidthPct: number;
  artifactPaneMode: ArtifactPaneMode;
  artifactViewport: ArtifactPreviewViewport;
  activeArtifactId: string | null;
  artifactFullscreen: boolean;
  sandboxAllowCdn: boolean;

  activeModal: ModalId;
  settingsTab: "general" | "appearance" | "models" | "api-key" | "instructions" | "privacy" | "data";
  editingPersonaId: string | null;
  lightbox: LightboxPayload | null;

  isDragOverWindow: boolean;
  isOnline: boolean;
  quotedContext: string | null;
  compareSiblingMessageIds: [string, string] | null;
  highlightedMessageId: string | null;

  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setSidebarWidth: (width: number) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  toggleZenMode: () => void;

  openArtifact: (artifactId: string, mode?: ArtifactPaneMode) => void;
  closeArtifactPane: () => void;
  toggleArtifactPane: () => void;
  setArtifactPaneWidthPct: (pct: number) => void;
  setArtifactPaneMode: (mode: ArtifactPaneMode) => void;
  setArtifactViewport: (vp: ArtifactPreviewViewport) => void;
  setArtifactFullscreen: (full: boolean) => void;
  setSandboxAllowCdn: (allow: boolean) => void;

  openModal: (modal: ModalId, tab?: UiState["settingsTab"]) => void;
  closeModal: () => void;
  setSettingsTab: (tab: UiState["settingsTab"]) => void;
  setEditingPersonaId: (id: string | null) => void;
  openLightbox: (payload: LightboxPayload) => void;

  setDragOverWindow: (drag: boolean) => void;
  setIsOnline: (online: boolean) => void;
  setQuotedContext: (quote: string | null) => void;
  setCompareSiblings: (pair: [string, string] | null) => void;
  flashMessageHighlight: (messageId: string) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebarOpen: true,
  sidebarCollapsed: false,
  sidebarWidth: 272,
  mobileDrawerOpen: false,
  zenMode: false,

  artifactPaneOpen: false,
  artifactPaneWidthPct: 48,
  artifactPaneMode: "preview",
  artifactViewport: "desktop",
  activeArtifactId: null,
  artifactFullscreen: false,
  sandboxAllowCdn: true,

  activeModal: null,
  settingsTab: "general",
  editingPersonaId: null,
  lightbox: null,

  isDragOverWindow: false,
  isOnline: true,
  quotedContext: null,
  compareSiblingMessageIds: null,
  highlightedMessageId: null,

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setSidebarWidth: (width) => set({ sidebarWidth: Math.min(400, Math.max(220, width)) }),
  setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),
  toggleZenMode: () => set((s) => ({ zenMode: !s.zenMode })),

  openArtifact: (artifactId, mode) =>
    set((s) => ({
      activeArtifactId: artifactId,
      artifactPaneOpen: true,
      artifactPaneMode: mode ?? s.artifactPaneMode,
    })),
  closeArtifactPane: () => set({ artifactPaneOpen: false, artifactFullscreen: false }),
  toggleArtifactPane: () =>
    set((s) => ({
      artifactPaneOpen: !s.artifactPaneOpen,
      artifactFullscreen: s.artifactPaneOpen ? false : s.artifactFullscreen,
    })),
  setArtifactPaneWidthPct: (pct) => set({ artifactPaneWidthPct: Math.min(70, Math.max(30, pct)) }),
  setArtifactPaneMode: (artifactPaneMode) => set({ artifactPaneMode }),
  setArtifactViewport: (artifactViewport) => set({ artifactViewport }),
  setArtifactFullscreen: (artifactFullscreen) => set({ artifactFullscreen }),
  setSandboxAllowCdn: (sandboxAllowCdn) => set({ sandboxAllowCdn }),

  openModal: (modal, tab) =>
    set((s) => ({
      activeModal: modal,
      settingsTab: tab ?? s.settingsTab,
    })),
  closeModal: () => set({ activeModal: null, lightbox: null, editingPersonaId: null }),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  setEditingPersonaId: (editingPersonaId) => set({ editingPersonaId }),
  openLightbox: (lightbox) => set({ lightbox, activeModal: "lightbox" }),

  setDragOverWindow: (isDragOverWindow) => set({ isDragOverWindow }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setQuotedContext: (quotedContext) => set({ quotedContext }),
  setCompareSiblings: (compareSiblingMessageIds) => set({ compareSiblingMessageIds }),

  flashMessageHighlight: (messageId) => {
    set({ highlightedMessageId: messageId });
    setTimeout(() => {
      if (get().highlightedMessageId === messageId) {
        set({ highlightedMessageId: null });
      }
    }, 2200);
  },
}));
