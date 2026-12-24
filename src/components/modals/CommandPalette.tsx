"use client";

import { Command } from "cmdk";
import {
  Activity,
  BookOpen,
  Brain,
  EyeOff,
  Globe,
  Keyboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { getAllModels } from "@/config/models";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { ThemeMode } from "@/types";

export function CommandPalette() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const toggleZenMode = useUiStore((s) => s.toggleZenMode);

  const chats = useChatStore((s) => s.chats);
  const selectChat = useChatStore((s) => s.selectChat);
  const startNewChat = useChatStore((s) => s.startNewChat);
  const setComposerModel = useChatStore((s) => s.setComposerModel);
  const setComposerPersona = useChatStore((s) => s.setComposerPersona);
  const composerThinkingEffort = useChatStore((s) => s.composerThinkingEffort);
  const setComposerThinkingEffort = useChatStore((s) => s.setComposerThinkingEffort);
  const composerSearchEnabled = useChatStore((s) => s.composerSearchEnabled);
  const setComposerSearchEnabled = useChatStore((s) => s.setComposerSearchEnabled);
  const getAllPersonas = useChatStore((s) => s.getAllPersonas);

  const settings = useSettingsStore((s) => s.settings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const syncModelsFromApi = useSettingsStore((s) => s.syncModelsFromApi);

  const allModels = getAllModels(settings.customModels, settings.syncedModels);
  const allPersonas = getAllPersonas();

  const run = (fn: () => void) => {
    closeModal();
    fn();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="fixed inset-0 z-[var(--z-command)] flex items-start justify-center bg-[var(--bg-scrim)] px-4 pt-[12vh] backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <Command label="Command Palette" className="w-full">
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5">
            <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
            <Command.Input
              autoFocus
              placeholder="Jump to chats, models, personas, themes, or actions..."
              className="h-12 w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>

          <Command.List className="max-h-[56vh] overflow-y-auto p-2 text-xs">
            <Command.Empty className="py-8 text-center text-[var(--text-muted)]">
              No matching commands or chats.
            </Command.Empty>

            <Command.Group heading="Quick Actions" className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <PaletteItem onSelect={() => run(() => startNewChat({ temporary: false }))}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} /> New chat
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => startNewChat({ temporary: true }))}>
                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} /> New temporary (incognito) chat
              </PaletteItem>
              <PaletteItem
                onSelect={() =>
                  run(() => setComposerThinkingEffort(composerThinkingEffort === "off" ? "medium" : "off"))
                }
              >
                <Brain className="h-3.5 w-3.5 text-[var(--status-violet)]" strokeWidth={1.75} /> Toggle DeepThink
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => setComposerSearchEnabled(!composerSearchEnabled))}>
                <Globe className="h-3.5 w-3.5 text-[var(--status-cyan)]" strokeWidth={1.75} /> Toggle Live Google Search
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => toggleZenMode())}>
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} /> Toggle Zen / Focus mode
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("persona-builder"))}>
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} /> Open Custom Gems Builder
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("memory-vault"))}>
                <Brain className="h-3.5 w-3.5" strokeWidth={1.75} /> Open Memory Vault
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("prompt-library"))}>
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} /> Open Prompt Library
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("import-export"))}>
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} /> Import / Export Backup
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("diagnostics"))}>
                <Activity className="h-3.5 w-3.5" strokeWidth={1.75} /> Open Diagnostics HUD
              </PaletteItem>
              <PaletteItem
                onSelect={() =>
                  run(() => {
                    const st = useSettingsStore.getState();
                    if (!st.serverKeyConfigured && !st.byokMasked) {
                      openModal("settings", "api-key");
                      return;
                    }
                    void syncModelsFromApi(true);
                  })
                }
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--status-cyan)]" strokeWidth={1.75} /> Re-check live Gemini models
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("shortcuts"))}>
                <Keyboard className="h-3.5 w-3.5" strokeWidth={1.75} /> Keyboard Shortcuts Guide
              </PaletteItem>
              <PaletteItem onSelect={() => run(() => openModal("settings", "general"))}>
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} /> Open Settings & API Key Vault
              </PaletteItem>
            </Command.Group>

            <Command.Group heading="Themes" className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {(["obsidian", "oled", "light", "high-contrast", "system"] as ThemeMode[]).map((t) => (
                <PaletteItem key={t} onSelect={() => run(() => void setTheme(t))}>
                  {t === "light" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  Theme: {t}
                </PaletteItem>
              ))}
            </Command.Group>

            <Command.Group heading="Switch AI Engine" className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {allModels.map((m) => (
                <PaletteItem key={m.id} onSelect={() => run(() => setComposerModel(m.id))}>
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-base)]" strokeWidth={1.75} />
                  <span>{m.label}</span>
                  <span className="ml-auto font-mono text-[10px] text-[var(--text-muted)]">{m.id}</span>
                </PaletteItem>
              ))}
            </Command.Group>

            <Command.Group heading="Personas / Gems" className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {allPersonas.map((p) => (
                <PaletteItem key={p.id} onSelect={() => run(() => setComposerPersona(p.id))}>
                  <span className="text-sm">{p.emoji}</span>
                  <span>{p.name}</span>
                </PaletteItem>
              ))}
            </Command.Group>

            {chats.length > 0 && (
              <Command.Group heading="Recent Chats" className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {chats.slice(0, 20).map((c) => (
                  <PaletteItem key={c.id} onSelect={() => run(() => void selectChat(c.id))}>
                    <MessageSquare className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                    <span className="truncate">{c.title}</span>
                  </PaletteItem>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}

function PaletteItem({
  onSelect,
  children,
}: {
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium normal-case tracking-normal text-[var(--text-primary)] outline-none transition aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent-base)]"
    >
      {children}
    </Command.Item>
  );
}
