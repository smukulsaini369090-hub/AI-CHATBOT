"use client";

import { create } from "zustand";
import { STORAGE_KEYS } from "@/config/constants";
import { DEFAULT_MODEL_ID } from "@/config/models";
import { clearByokKey, getByokMaskedSync, loadByokKey, saveByokKey } from "@/lib/crypto/byok-vault";
import { getRepository } from "@/lib/db/repository";
import { publishSyncEvent } from "@/lib/db/sync";
import type {
  AccentHue,
  AppSettings,
  DensityMode,
  FontPreset,
  LanguageMode,
  ModelDefinition,
  ResolvedTheme,
  ThemeMode,
  ThinkingEffort,
} from "@/types";

export const DEFAULT_SETTINGS: AppSettings = {
  id: "singleton",
  theme: "obsidian",
  accent: "indigo",
  fontPreset: "sans",
  chatFontSize: 15,
  density: "comfortable",
  reducedMotion: false,
  liteVisualsMode: false,
  dyslexiaFont: false,
  enterToSend: true,
  autoScroll: true,
  autoExpandThinking: true,
  keepAllThinkingExpanded: false,
  autoOpenArtifacts: true,
  autoFailover: true,
  includeReasoningInExport: false,
  piiRedactionMode: "warn",
  defaultModelId: DEFAULT_MODEL_ID,
  autoRouterEnabled: false,
  defaultLanguage: "auto",
  defaultThinkingEffort: "auto",
  defaultSearchEnabled: false,
  defaultTemperature: 0.7,
  defaultTopP: 0.95,
  defaultTopK: 40,
  defaultMaxOutputTokens: 8192,
  voiceLang: "en-IN",
  ttsRate: 1.05,
  ttsPitch: 1.0,
  customModels: [],
  customInstructions: {
    enabled: true,
    aboutUser: "",
    responseStyle: "",
  },
  updatedAt: 0,
};

export function resolveEffectiveTheme(theme: ThemeMode): ResolvedTheme {
  if (theme !== "system") return theme;
  if (typeof window === "undefined") return "obsidian";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "obsidian";
}

function applyThemeAttributes(settings: AppSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved = resolveEffectiveTheme(settings.theme);
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-accent", settings.accent);
  root.setAttribute("data-font-preset", settings.fontPreset);
  root.setAttribute("data-density", settings.density);
  root.setAttribute("data-lite-mode", String(settings.liteVisualsMode));
  root.setAttribute("data-reduced-motion", String(settings.reducedMotion));
  root.style.setProperty("--chat-font-size", `${settings.chatFontSize}px`);
  try {
    localStorage.setItem(
      STORAGE_KEYS.THEME_BOOT,
      JSON.stringify({
        theme: resolved,
        accent: settings.accent,
        fontPreset: settings.fontPreset,
        density: settings.density,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface SettingsState {
  settings: AppSettings;
  hydrated: boolean;
  serverKeyConfigured: boolean;
  accessCodeRequired: boolean;
  accessCode: string;
  byokMasked: string;
  byokActiveKey: string | null;

  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<Omit<AppSettings, "id">>) => Promise<void>;
  resetDefaults: () => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setAccent: (accent: AccentHue) => Promise<void>;
  setFontPreset: (preset: FontPreset) => Promise<void>;
  setDensity: (density: DensityMode) => Promise<void>;
  setLanguage: (lang: LanguageMode) => Promise<void>;
  setThinkingEffort: (effort: ThinkingEffort) => Promise<void>;
  addCustomModel: (model: ModelDefinition) => Promise<void>;
  removeCustomModel: (modelId: string) => Promise<void>;
  savePersonalApiKey: (key: string) => Promise<{ masked: string; encrypted: boolean }>;
  forgetPersonalApiKey: () => Promise<void>;
  setAccessCode: (code: string) => void;
  refreshHealthStatus: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  serverKeyConfigured: false,
  accessCodeRequired: false,
  accessCode: "",
  byokMasked: "",
  byokActiveKey: null,

  hydrate: async () => {
    const repo = getRepository();
    const [stored, byok] = await Promise.all([repo.getSettings(), loadByokKey()]);
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      id: "singleton",
      customInstructions: {
        ...DEFAULT_SETTINGS.customInstructions,
        ...(stored?.customInstructions ?? {}),
      },
    };
    applyThemeAttributes(merged);
    set({
      settings: merged,
      hydrated: true,
      byokMasked: byok?.masked ?? getByokMaskedSync(),
      byokActiveKey: byok?.key ?? null,
    });
    void get().refreshHealthStatus();
  },

  updateSettings: async (patch) => {
    const next: AppSettings = {
      ...get().settings,
      ...patch,
      id: "singleton",
      updatedAt: Date.now(),
    };
    applyThemeAttributes(next);
    set({ settings: next });
    await getRepository().saveSettings(next);
    publishSyncEvent({ type: "settings-changed" });
  },

  resetDefaults: async () => {
    const next: AppSettings = { ...DEFAULT_SETTINGS, updatedAt: Date.now() };
    applyThemeAttributes(next);
    set({ settings: next });
    await getRepository().saveSettings(next);
    publishSyncEvent({ type: "settings-changed" });
  },

  setTheme: (theme) => get().updateSettings({ theme }),
  setAccent: (accent) => get().updateSettings({ accent }),
  setFontPreset: (fontPreset) => get().updateSettings({ fontPreset }),
  setDensity: (density) => get().updateSettings({ density }),
  setLanguage: (defaultLanguage) => get().updateSettings({ defaultLanguage }),
  setThinkingEffort: (defaultThinkingEffort) => get().updateSettings({ defaultThinkingEffort }),

  addCustomModel: async (model) => {
    const current = get().settings.customModels;
    const filtered = current.filter((m) => m.id !== model.id);
    await get().updateSettings({ customModels: [...filtered, { ...model, isCustom: true }] });
  },

  removeCustomModel: async (modelId) => {
    const next = get().settings.customModels.filter((m) => m.id !== modelId);
    const patch: Partial<AppSettings> = { customModels: next };
    if (get().settings.defaultModelId === modelId) {
      patch.defaultModelId = DEFAULT_MODEL_ID;
    }
    await get().updateSettings(patch);
  },

  savePersonalApiKey: async (key) => {
    const result = await saveByokKey(key);
    set({
      byokMasked: result.masked,
      byokActiveKey: key.trim() || null,
    });
    return result;
  },

  forgetPersonalApiKey: async () => {
    await clearByokKey();
    set({ byokMasked: "", byokActiveKey: null });
  },

  setAccessCode: (accessCode) => set({ accessCode }),

  refreshHealthStatus: async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        serverKeyConfigured?: boolean;
        accessCodeRequired?: boolean;
      };
      set({
        serverKeyConfigured: Boolean(data.serverKeyConfigured),
        accessCodeRequired: Boolean(data.accessCodeRequired),
      });
    } catch {
      // Offline or unreachable — leave current state intact
    }
  },
}));
