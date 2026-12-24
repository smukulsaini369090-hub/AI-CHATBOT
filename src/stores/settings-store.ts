"use client";

import { create } from "zustand";
import { STORAGE_KEYS } from "@/config/constants";
import {
  DEFAULT_FAST_MODEL_ID,
  DEFAULT_MODEL_ID,
  DEFAULT_REASONING_MODEL_ID,
} from "@/config/models";
import { isModelDeprecated } from "@/lib/ai/model-capabilities";
import {
  addByokKeysToVault,
  clearByokVault,
  getByokMetaSync,
  loadByokVault,
  saveVaultEntries,
  type VaultKeySecret,
} from "@/lib/crypto/byok-vault";
import { getRepository } from "@/lib/db/repository";
import { publishSyncEvent } from "@/lib/db/sync";
import type {
  AccentHue,
  AppSettings,
  ByokKeyMeta,
  DensityMode,
  FontPreset,
  KeyHealthStatus,
  LanguageMode,
  ModelDefinition,
  ModelSyncResult,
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
  keyRotationEnabled: true,
  autoSyncBestModel: true,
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
  syncedModels: [],
  lastModelSyncAt: 0,
  recommendedDefaultModelId: DEFAULT_MODEL_ID,
  recommendedReasoningModelId: DEFAULT_REASONING_MODEL_ID,
  recommendedFastModelId: DEFAULT_FAST_MODEL_ID,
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

function toMetaList(pool: VaultKeySecret[]): ByokKeyMeta[] {
  return pool.map(({ key: _secret, ...rest }) => rest);
}

/** Build auth headers including the ordered enabled BYOK multi-key pool. */
export function buildApiAuthHeaders(singleOverrideKey?: string): Record<string, string> {
  const state = useSettingsStore.getState();
  const headers: Record<string, string> = {};

  if (singleOverrideKey?.trim()) {
    headers["x-gemini-api-key"] = singleOverrideKey.trim();
  } else {
    const enabledKeys = state.byokEntries.filter((e) => e.enabled).map((e) => e.key);
    if (enabledKeys.length > 0) {
      headers["x-gemini-api-keys"] = JSON.stringify(enabledKeys);
      headers["x-gemini-api-key"] = enabledKeys[0]!;
    }
  }

  if (state.accessCode) {
    headers["x-nexus-access-code"] = state.accessCode;
  }
  return headers;
}

export interface StudioLicenseState {
  tier: "power" | "commercial";
  email: string;
  licenseId: string;
  issuedAt: string;
  licenseKey: string;
}

const STUDIO_LICENSE_STORAGE_KEY = "nexus.studio.license.v1";

function loadStoredStudioLicense(): StudioLicenseState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STUDIO_LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudioLicenseState>;
    if (
      (parsed.tier === "power" || parsed.tier === "commercial") &&
      typeof parsed.email === "string" &&
      typeof parsed.licenseId === "string" &&
      typeof parsed.issuedAt === "string" &&
      typeof parsed.licenseKey === "string"
    ) {
      return parsed as StudioLicenseState;
    }
    return null;
  } catch {
    return null;
  }
}

interface SettingsState {
  settings: AppSettings;
  hydrated: boolean;
  serverKeyConfigured: boolean;
  serverKeyCount: number;
  accessCodeRequired: boolean;
  accessCode: string;
  rateLimitBackend: "redis" | "memory";
  cloudSyncEnabled: boolean;
  billingMode: "direct-provider" | "hosted-plans";
  billingNote: string;
  licenseVerifierReady: boolean;
  powerCheckoutUrl: string | null;
  commercialCheckoutUrl: string | null;
  supportEmail: string | null;
  studioLicense: StudioLicenseState | null;
  verifyingLicense: boolean;

  /** Full decrypted pool kept strictly in RAM; never exposed in exports/logs. */
  byokEntries: VaultKeySecret[];
  byokKeysMeta: ByokKeyMeta[];
  byokMasked: string;
  byokActiveKey: string | null;

  syncingModels: boolean;
  testingKeys: boolean;
  lastSyncSource: "live" | "cache" | "builtin" | null;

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

  addPersonalApiKeys: (rawInput: string) => Promise<{ added: number; duplicates: number; rejected: number; encrypted: boolean }>;
  removePersonalApiKey: (id: string) => Promise<void>;
  togglePersonalApiKey: (id: string) => Promise<void>;
  movePersonalApiKey: (id: string, direction: "up" | "down") => Promise<void>;
  updateKeyHealthByMasked: (
    masked: string,
    patch: { status: KeyHealthStatus; latencyMs?: number; model?: string; error?: string },
  ) => void;
  testAllApiKeys: (singleKeyOverride?: string) => Promise<{
    healthyCount: number;
    totalCount: number;
    latencyMs?: number;
    verifiedModel?: string;
    totalModelsFound?: number;
    error?: string;
  }>;
  savePersonalApiKey: (key: string) => Promise<{ masked: string; encrypted: boolean }>;
  forgetPersonalApiKey: () => Promise<void>;
  setAccessCode: (code: string) => void;
  refreshHealthStatus: () => Promise<void>;
  syncModelsFromApi: (force?: boolean) => Promise<ModelSyncResult | null>;
  activateStudioLicense: (licenseKey: string) => Promise<{ ok: boolean; tier?: "power" | "commercial"; error?: string }>;
  clearStudioLicense: () => void;
}

function syncDerivedKeyState(entries: VaultKeySecret[]) {
  const firstEnabled = entries.find((e) => e.enabled) ?? entries[0];
  return {
    byokEntries: entries,
    byokKeysMeta: toMetaList(entries),
    byokMasked: firstEnabled?.masked ?? "",
    byokActiveKey: firstEnabled?.key ?? null,
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  serverKeyConfigured: false,
  serverKeyCount: 0,
  accessCodeRequired: false,
  accessCode: "",
  rateLimitBackend: "memory",
  cloudSyncEnabled: false,
  billingMode: "direct-provider",
  billingNote: "",
  licenseVerifierReady: false,
  powerCheckoutUrl: null,
  commercialCheckoutUrl: null,
  supportEmail: null,
  studioLicense: null,
  verifyingLicense: false,

  byokEntries: [],
  byokKeysMeta: [],
  byokMasked: "",
  byokActiveKey: null,

  syncingModels: false,
  testingKeys: false,
  lastSyncSource: null,

  hydrate: async () => {
    const repo = getRepository();
    const [stored, pool] = await Promise.all([repo.getSettings(), loadByokVault()]);
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      id: "singleton",
      customInstructions: {
        ...DEFAULT_SETTINGS.customInstructions,
        ...(stored?.customInstructions ?? {}),
      },
    };
    // Purge any retired/deprecated model IDs cached from earlier sessions
    const cleanedSynced = (merged.syncedModels ?? []).filter((m) => !isModelDeprecated(m.id));
    if (cleanedSynced.length !== (merged.syncedModels ?? []).length) {
      merged.syncedModels = cleanedSynced;
      merged.lastModelSyncAt = 0;
    }
    if (isModelDeprecated(merged.recommendedDefaultModelId)) {
      merged.recommendedDefaultModelId = cleanedSynced[0]?.id ?? DEFAULT_MODEL_ID;
      merged.lastModelSyncAt = 0;
    }
    if (isModelDeprecated(merged.recommendedReasoningModelId)) {
      merged.recommendedReasoningModelId = DEFAULT_REASONING_MODEL_ID;
    }
    if (isModelDeprecated(merged.recommendedFastModelId)) {
      merged.recommendedFastModelId = DEFAULT_FAST_MODEL_ID;
    }
    if (isModelDeprecated(merged.defaultModelId)) {
      merged.defaultModelId = merged.recommendedDefaultModelId;
      merged.lastModelSyncAt = 0;
    }
    applyThemeAttributes(merged);

    const derived =
      pool.length > 0
        ? syncDerivedKeyState(pool)
        : {
            byokEntries: [],
            byokKeysMeta: getByokMetaSync(),
            byokMasked: getByokMetaSync()[0]?.masked ?? "",
            byokActiveKey: null,
          };

    set({
      settings: merged,
      hydrated: true,
      studioLicense: loadStoredStudioLicense(),
      ...derived,
    });

    await get().refreshHealthStatus();

    // Auto-sync live Gemini models quietly if stale (>15m) and a key is available
    const stale = Date.now() - merged.lastModelSyncAt > 15 * 60_000;
    const hasKey = pool.some((k) => k.enabled) || get().serverKeyConfigured;
    if (merged.autoSyncBestModel && stale && hasKey) {
      void get().syncModelsFromApi(false);
    }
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
      patch.defaultModelId = get().settings.recommendedDefaultModelId || DEFAULT_MODEL_ID;
    }
    await get().updateSettings(patch);
  },

  addPersonalApiKeys: async (rawInput) => {
    const res = await addByokKeysToVault(rawInput);
    set(syncDerivedKeyState(res.entries));
    return {
      added: res.added,
      duplicates: res.duplicates,
      rejected: res.rejected,
      encrypted: res.encrypted,
    };
  },

  removePersonalApiKey: async (id) => {
    const next = get().byokEntries
      .filter((e) => e.id !== id)
      .map((e, i) => ({ ...e, label: `Key ${i + 1}` }));
    await saveVaultEntries(next);
    set(syncDerivedKeyState(next));
  },

  togglePersonalApiKey: async (id) => {
    const next = get().byokEntries.map((e) =>
      e.id === id ? { ...e, enabled: !e.enabled } : e,
    );
    await saveVaultEntries(next);
    set(syncDerivedKeyState(next));
  },

  movePersonalApiKey: async (id, direction) => {
    const list = [...get().byokEntries];
    const idx = list.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const target = direction === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= list.length) return;
    const temp = list[idx]!;
    list[idx] = list[target]!;
    list[target] = temp;
    const relabeled = list.map((e, i) => ({ ...e, label: `Key ${i + 1}` }));
    await saveVaultEntries(relabeled);
    set(syncDerivedKeyState(relabeled));
  },

  updateKeyHealthByMasked: (masked, patch) => {
    const current = get().byokEntries;
    if (!current.some((e) => e.masked === masked)) return;
    const next = current.map((e) =>
      e.masked === masked
        ? {
            ...e,
            lastStatus: patch.status,
            ...(patch.latencyMs !== undefined ? { lastLatencyMs: patch.latencyMs } : {}),
            ...(patch.model ? { lastModel: patch.model } : {}),
            ...(patch.error !== undefined ? { lastError: patch.error } : {}),
            lastTestedAt: Date.now(),
          }
        : e,
    );
    void saveVaultEntries(next);
    set(syncDerivedKeyState(next));
  },

  testAllApiKeys: async (singleKeyOverride) => {
    set({ testingKeys: true });
    try {
      const headers = buildApiAuthHeaders(singleKeyOverride);
      const res = await fetch("/api/health", { method: "POST", headers });
      const data = (await res.json()) as {
        healthyCount?: number;
        totalCount?: number;
        latencyMs?: number;
        model?: string;
        syncedModels?: ModelDefinition[];
        recommendedDefault?: string;
        recommendedReasoning?: string;
        recommendedFast?: string;
        syncedAt?: number;
        totalModelsFound?: number;
        results?: {
          masked: string;
          status: KeyHealthStatus;
          latencyMs?: number;
          model?: string;
          error?: string;
        }[];
        error?: { message?: string };
      };

      // Immediately persist auto-discovered live models and promote the verified working best model!
      if (Array.isArray(data.syncedModels) && data.syncedModels.length > 0) {
        const verifiedDefault =
          data.recommendedDefault ?? data.model ?? data.syncedModels[0]!.id;
        await get().updateSettings({
          syncedModels: data.syncedModels,
          lastModelSyncAt: data.syncedAt ?? Date.now(),
          recommendedDefaultModelId: verifiedDefault,
          ...(data.recommendedReasoning
            ? { recommendedReasoningModelId: data.recommendedReasoning }
            : {}),
          ...(data.recommendedFast
            ? { recommendedFastModelId: data.recommendedFast }
            : {}),
          ...(get().settings.autoSyncBestModel ? { defaultModelId: verifiedDefault } : {}),
        });
        set({ lastSyncSource: "live" });
      }

      if (Array.isArray(data.results) && !singleKeyOverride) {
        const resultByMasked = new Map(data.results.map((r) => [r.masked, r]));
        const next = get().byokEntries.map((entry) => {
          const hit = resultByMasked.get(entry.masked);
          if (!hit) return entry;
          return {
            ...entry,
            lastStatus: hit.status,
            ...(hit.latencyMs !== undefined ? { lastLatencyMs: hit.latencyMs } : {}),
            ...(hit.model ? { lastModel: hit.model } : {}),
            lastError: hit.error,
            lastTestedAt: Date.now(),
          };
        });
        await saveVaultEntries(next);
        set(syncDerivedKeyState(next));
      }

      if (!res.ok && !data.healthyCount) {
        const detailedError =
          data.error?.message ||
          data.results?.find((r) => r.error)?.error ||
          `Request failed (HTTP ${res.status}).`;
        return {
          healthyCount: 0,
          totalCount: data.totalCount ?? 1,
          error: detailedError,
        };
      }
      return {
        healthyCount: data.healthyCount ?? 1,
        totalCount: data.totalCount ?? 1,
        latencyMs: data.latencyMs,
        verifiedModel: data.model ?? data.recommendedDefault,
        totalModelsFound: data.totalModelsFound ?? data.syncedModels?.length,
      };
    } catch {
      return { healthyCount: 0, totalCount: 1, error: "Network unreachable." };
    } finally {
      set({ testingKeys: false });
    }
  },

  savePersonalApiKey: async (key) => {
    const res = await addByokKeysToVault(key);
    set(syncDerivedKeyState(res.entries));
    if (res.added > 0 && get().settings.autoSyncBestModel) {
      void get().syncModelsFromApi(true);
    }
    return {
      masked: res.entries[res.entries.length - 1]?.masked ?? "",
      encrypted: res.encrypted,
    };
  },

  forgetPersonalApiKey: async () => {
    await clearByokVault();
    set({ byokEntries: [], byokKeysMeta: [], byokMasked: "", byokActiveKey: null });
  },

  setAccessCode: (accessCode) => set({ accessCode }),

  refreshHealthStatus: async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        serverKeyConfigured?: boolean;
        serverKeyCount?: number;
        accessCodeRequired?: boolean;
        rateLimitBackend?: "redis" | "memory";
        cloudSyncEnabled?: boolean;
        billingMode?: "direct-provider" | "hosted-plans";
        billingNote?: string;
        licenseVerifierReady?: boolean;
        powerCheckoutUrl?: string | null;
        commercialCheckoutUrl?: string | null;
        supportEmail?: string | null;
      };
      set({
        serverKeyConfigured: Boolean(data.serverKeyConfigured),
        serverKeyCount: data.serverKeyCount ?? (data.serverKeyConfigured ? 1 : 0),
        accessCodeRequired: Boolean(data.accessCodeRequired),
        rateLimitBackend: data.rateLimitBackend ?? "memory",
        cloudSyncEnabled: Boolean(data.cloudSyncEnabled),
        billingMode: data.billingMode ?? "direct-provider",
        billingNote: data.billingNote ?? "",
        licenseVerifierReady: Boolean(data.licenseVerifierReady),
        powerCheckoutUrl: data.powerCheckoutUrl ?? null,
        commercialCheckoutUrl: data.commercialCheckoutUrl ?? null,
        supportEmail: data.supportEmail ?? null,
      });
    } catch {
      // Offline or unreachable
    }
  },

  syncModelsFromApi: async (force = false) => {
    if (get().syncingModels) return null;
    set({ syncingModels: true });
    try {
      const headers = {
        "Content-Type": "application/json",
        ...buildApiAuthHeaders(),
      };
      const res = await fetch("/api/models", {
        method: "POST",
        headers,
        body: JSON.stringify({ force }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as ModelSyncResult;
      if (!Array.isArray(data.models) || data.models.length === 0) return null;

      const settings = get().settings;
      const shouldPromoteDefault =
        settings.autoSyncBestModel &&
        data.source !== "builtin" &&
        data.recommendedDefault;

      await get().updateSettings({
        syncedModels: data.models,
        lastModelSyncAt: data.syncedAt,
        recommendedDefaultModelId: data.recommendedDefault,
        recommendedReasoningModelId: data.recommendedReasoning,
        recommendedFastModelId: data.recommendedFast,
        ...(shouldPromoteDefault ? { defaultModelId: data.recommendedDefault } : {}),
      });
      set({ lastSyncSource: data.source });
      return data;
    } catch {
      return null;
    } finally {
      set({ syncingModels: false });
    }
  },

  activateStudioLicense: async (licenseKey) => {
    const trimmed = licenseKey.trim();
    if (!trimmed) {
      return { ok: false, error: "Paste your NXPRO license key first." };
    }
    set({ verifyingLicense: true });
    try {
      const res = await fetch("/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: trimmed }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        tier?: "power" | "commercial";
        email?: string;
        licenseId?: string;
        issuedAt?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.valid || !data.tier || !data.email || !data.licenseId || !data.issuedAt) {
        return { ok: false, error: data.error?.message ?? "License key could not be verified." };
      }
      const next: StudioLicenseState = {
        tier: data.tier,
        email: data.email,
        licenseId: data.licenseId,
        issuedAt: data.issuedAt,
        licenseKey: trimmed,
      };
      try {
        localStorage.setItem(STUDIO_LICENSE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Session-only fallback
      }
      set({ studioLicense: next });
      return { ok: true, tier: data.tier };
    } catch {
      return { ok: false, error: "Network unreachable while verifying license." };
    } finally {
      set({ verifyingLicense: false });
    }
  },

  clearStudioLicense: () => {
    try {
      localStorage.removeItem(STUDIO_LICENSE_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    set({ studioLicense: null });
  },
}));
