"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Activity,
  ChevronDown,
  Command,
  EyeOff,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { LANGUAGE_RULES } from "@/config/constants";
import { getAllModels, resolveModel } from "@/config/models";
import { cn } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { LanguageMode, ThemeMode } from "@/types";

export function TopBar() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const setMobileDrawerOpen = useUiStore((s) => s.setMobileDrawerOpen);
  const zenMode = useUiStore((s) => s.zenMode);
  const toggleZenMode = useUiStore((s) => s.toggleZenMode);
  const artifactPaneOpen = useUiStore((s) => s.artifactPaneOpen);
  const toggleArtifactPane = useUiStore((s) => s.toggleArtifactPane);
  const openModal = useUiStore((s) => s.openModal);

  const settings = useSettingsStore((s) => s.settings);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const byokMasked = useSettingsStore((s) => s.byokMasked);
  const syncingModels = useSettingsStore((s) => s.syncingModels);
  const syncModelsFromApi = useSettingsStore((s) => s.syncModelsFromApi);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const hasAnyKey = serverKeyConfigured || Boolean(byokMasked);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const activeChatId = useChatStore((s) => s.activeChatId);
  const chats = useChatStore((s) => s.chats);
  const temporaryChat = useChatStore((s) => s.temporaryChat);
  const isTemporaryDraft = useChatStore((s) => s.isTemporaryDraft);
  const composerModelId = useChatStore((s) => s.composerModelId);
  const setComposerModel = useChatStore((s) => s.setComposerModel);
  const updateChatMeta = useChatStore((s) => s.updateChatMeta);
  const updateChatOverrides = useChatStore((s) => s.updateChatOverrides);

  const activeChat = activeChatId
    ? temporaryChat?.id === activeChatId
      ? temporaryChat
      : chats.find((c) => c.id === activeChatId)
    : null;
  const isTemp = Boolean(activeChat?.isTemporary || (!activeChat && isTemporaryDraft));

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const allModels = getAllModels(settings.customModels, settings.syncedModels);
  const activeModel = resolveModel(
    activeChat?.overrides?.modelId ?? composerModelId,
    settings.customModels,
    settings.syncedModels,
  );
  const activeLang: LanguageMode = activeChat?.overrides?.languageMode ?? settings.defaultLanguage;

  const cycleTheme = () => {
    const order: ThemeMode[] = ["obsidian", "oled", "light", "high-contrast"];
    const idx = order.indexOf(settings.theme === "system" ? "obsidian" : settings.theme);
    const next = order[(idx + 1) % order.length]!;
    void setTheme(next);
  };

  const commitTitle = () => {
    setEditingTitle(false);
    const clean = titleDraft.trim();
    if (activeChat && clean && clean !== activeChat.title) {
      void updateChatMeta(activeChat.id, { title: clean });
    }
  };

  return (
    <header className="glass-surface no-print sticky top-0 z-[var(--z-sticky)] flex h-[52px] shrink-0 items-center justify-between gap-2 border-x-0 border-t-0 px-3">
      {/* Left: Sidebar toggle + Active title / Model Picker */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.innerWidth < 1024) {
              setMobileDrawerOpen(true);
            } else {
              toggleSidebar();
            }
          }}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          className="touch-target inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
        >
          <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
        </button>

        {/* Model Switcher Dropdown */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="inline-flex h-8 min-w-0 max-w-[200px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/70 px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-3)]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-base)]" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{settings.autoRouterEnabled ? "Auto" : activeModel.label}</span>
              <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              className="z-[var(--z-dropdown)] w-80 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1.5 shadow-[var(--shadow-popover)]"
            >
              <DropdownMenu.Item
                onSelect={() => void updateSettings({ autoRouterEnabled: !settings.autoRouterEnabled })}
                className={cn(
                  "mb-1 flex cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left outline-none transition hover:bg-[var(--bg-surface-3)]",
                  settings.autoRouterEnabled && "bg-[var(--accent-soft)]",
                )}
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Auto-Router
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Routes quick pings to Flash-Lite and hard coding to Carbon/Neon.
                  </div>
                </div>
                <span
                  className={cn(
                    "mt-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                    settings.autoRouterEnabled
                      ? "bg-[var(--accent-base)] text-[var(--accent-fg)]"
                      : "bg-[var(--bg-surface-3)] text-[var(--text-muted)]",
                  )}
                >
                  {settings.autoRouterEnabled ? "ON" : "OFF"}
                </span>
              </DropdownMenu.Item>

              <DropdownMenu.Separator className="my-1 h-px bg-[var(--border-subtle)]" />

              {hasAnyKey ? (
                <DropdownMenu.Item
                  onSelect={(ev) => {
                    ev.preventDefault();
                    void syncModelsFromApi(true).then((res) => {
                      if (res) {
                        setComposerModel(res.recommendedDefault);
                        toast.success(`Live synced ${res.totalFound} models • Active: ${res.recommendedDefault}`);
                      } else {
                        toast.error("Live sync failed. Check your active key in API Key Vault.");
                      }
                    });
                  }}
                  className="mb-1 flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[var(--status-emerald)] outline-none transition hover:bg-[var(--status-emerald-soft)]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <RefreshCw className={cn("h-3 w-3", syncingModels && "animate-spin")} strokeWidth={1.75} />
                    {syncingModels
                      ? "Checking live models..."
                      : settings.syncedModels.length > 0
                        ? `Auto-synced (${settings.syncedModels.length} live)`
                        : "Detect live models"}
                  </span>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item
                  onSelect={() => openModal("settings", "api-key")}
                  className="mb-1 flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[var(--status-amber)] outline-none transition hover:bg-[var(--status-amber-soft)]"
                >
                  <span>Add API key to auto-detect live models</span>
                </DropdownMenu.Item>
              )}

              <div className="max-h-72 overflow-y-auto">
              {allModels.map((m) => {
                const selected = !settings.autoRouterEnabled && m.id === activeModel.id;
                return (
                  <DropdownMenu.Item
                    key={m.id}
                    onSelect={() => {
                      void updateSettings({ autoRouterEnabled: false });
                      setComposerModel(m.id);
                      if (activeChat) void updateChatOverrides(activeChat.id, { modelId: m.id });
                    }}
                    className={cn(
                      "flex cursor-pointer flex-col gap-0.5 rounded-lg px-2.5 py-2 outline-none transition hover:bg-[var(--bg-surface-3)]",
                      selected && "bg-[var(--accent-soft)]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">{m.label}</span>
                      <div className="flex items-center gap-1">
                        {m.costTier === "premium" && (
                          <span className="rounded bg-[var(--status-amber-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--status-amber)]">
                            PAID
                          </span>
                        )}
                        {m.costTier === "free-friendly" && (
                          <span className="rounded bg-[var(--status-emerald-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--status-emerald)]">
                            FREE
                          </span>
                        )}
                        {m.supportsThinking && (
                          <span className="rounded bg-[var(--status-violet-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--status-violet)]">
                            THINK
                          </span>
                        )}
                        {m.supportsSearchGrounding && (
                          <span className="rounded bg-[var(--status-cyan-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--status-cyan)]">
                            WEB
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="line-clamp-1 text-[11px] text-[var(--text-muted)]">
                      {m.description}
                    </span>
                  </DropdownMenu.Item>
                );
              })}
              </div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Active Chat Title (Inline Editable) */}
        {activeChat && (
          <div className="hidden min-w-0 items-center gap-1.5 md:flex">
            {editingTitle ? (
              <input
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitTitle();
                  if (e.key === "Escape") setEditingTitle(false);
                }}
                aria-label="Rename conversation"
                className="h-7 rounded-md border border-[var(--accent-border)] bg-[var(--bg-surface-1)] px-2 text-xs text-[var(--text-primary)] outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(activeChat.title);
                  setEditingTitle(true);
                }}
                className="truncate text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                title="Click to rename conversation"
              >
                {activeChat.title}
              </button>
            )}
          </div>
        )}

        {isTemp && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-[var(--status-amber)]/60 bg-[var(--status-amber-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-amber)]">
            <EyeOff className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
            Temporary
          </span>
        )}
      </div>

      {/* Right: Language, Cmd+K, Diagnostics, Theme, Zen, Canvas */}
      <div className="flex shrink-0 items-center gap-1">
        {/* Language selector */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={`${LANGUAGE_RULES[activeLang].shortLabel} — Output language`}
              className="hidden h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              <span>{LANGUAGE_RULES[activeLang].shortLabel}</span>
              <ChevronDown className="h-3 w-3 opacity-60" strokeWidth={1.75} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={6}
              className="z-[var(--z-dropdown)] w-48 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--shadow-popover)]"
            >
              {(Object.keys(LANGUAGE_RULES) as LanguageMode[]).map((mode) => (
                <DropdownMenu.Item
                  key={mode}
                  onSelect={() => {
                    if (activeChat) void updateChatOverrides(activeChat.id, { languageMode: mode });
                    void setLanguage(mode);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs outline-none transition hover:bg-[var(--bg-surface-3)]",
                    activeLang === mode && "bg-[var(--accent-soft)] text-[var(--accent-ink)]",
                  )}
                >
                  <span>{LANGUAGE_RULES[mode].label}</span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={() => openModal("command-palette")}
          aria-label="Open command palette (K)"
          className="hidden h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 px-2 text-[11px] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
          <kbd className="inline-flex items-center gap-0.5 font-mono text-[10px]">
            <Command className="h-2.5 w-2.5" strokeWidth={1.75} />K
          </kbd>
        </button>

        {/* Diagnostics HUD */}
        <button
          type="button"
          onClick={() => openModal("diagnostics")}
          aria-label="Open diagnostics HUD"
          className="hidden h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)] sm:inline-flex"
        >
          <Activity className="h-4 w-4" strokeWidth={1.75} />
        </button>

        {/* Theme Quick-Cycle */}
        <button
          type="button"
          onClick={cycleTheme}
          aria-label={`Switch theme (current: ${settings.theme})`}
          title={`Theme: ${settings.theme} (click to cycle)`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
        >
          {settings.theme === "light" ? (
            <Sun className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>

        {/* Zen / Focus Mode */}
        <button
          type="button"
          onClick={toggleZenMode}
          aria-label={zenMode ? "Exit focus mode" : "Enter focus mode"}
          className="hidden h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)] lg:inline-flex"
        >
          {zenMode ? (
            <Minimize2 className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Maximize2 className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>

        {/* Live Artifacts Canvas Toggle */}
        <button
          type="button"
          onClick={toggleArtifactPane}
          aria-label="Toggle live artifacts canvas"
          aria-pressed={artifactPaneOpen}
          className={cn(
            "touch-target inline-flex h-8 w-8 items-center justify-center rounded-lg transition",
            artifactPaneOpen
              ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]",
          )}
        >
          <PanelRight className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
