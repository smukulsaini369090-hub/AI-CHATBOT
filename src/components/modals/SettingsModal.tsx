"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Palette,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getAllModels } from "@/config/models";
import { cn, formatRelativeTime } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { AccentHue, DensityMode, FontPreset, KeyHealthStatus, ThemeMode } from "@/types";

const TABS = [
  { id: "general", label: "General", icon: Settings },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "models", label: "Models", icon: Cpu },
  { id: "api-key", label: "API Key Vault", icon: KeyRound },
  { id: "instructions", label: "Instructions", icon: SlidersHorizontal },
  { id: "privacy", label: "Privacy", icon: Shield },
  { id: "data", label: "Data", icon: Database },
] as const;

export function SettingsModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const settingsTab = useUiStore((s) => s.settingsTab);
  const setSettingsTab = useUiStore((s) => s.setSettingsTab);

  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const resetDefaults = useSettingsStore((s) => s.resetDefaults);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const serverKeyCount = useSettingsStore((s) => s.serverKeyCount);
  const accessCodeRequired = useSettingsStore((s) => s.accessCodeRequired);
  const accessCode = useSettingsStore((s) => s.accessCode);
  const setAccessCode = useSettingsStore((s) => s.setAccessCode);
  const byokKeysMeta = useSettingsStore((s) => s.byokKeysMeta);
  const byokMasked = useSettingsStore((s) => s.byokMasked);
  const testingKeys = useSettingsStore((s) => s.testingKeys);
  const syncingModels = useSettingsStore((s) => s.syncingModels);
  const addPersonalApiKeys = useSettingsStore((s) => s.addPersonalApiKeys);
  const removePersonalApiKey = useSettingsStore((s) => s.removePersonalApiKey);
  const togglePersonalApiKey = useSettingsStore((s) => s.togglePersonalApiKey);
  const movePersonalApiKey = useSettingsStore((s) => s.movePersonalApiKey);
  const testAllApiKeys = useSettingsStore((s) => s.testAllApiKeys);
  const forgetPersonalApiKey = useSettingsStore((s) => s.forgetPersonalApiKey);
  const syncModelsFromApi = useSettingsStore((s) => s.syncModelsFromApi);
  const addCustomModel = useSettingsStore((s) => s.addCustomModel);
  const removeCustomModel = useSettingsStore((s) => s.removeCustomModel);
  const wipeAllLocalState = useChatStore((s) => s.wipeAllLocalState);

  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<{
    ok: boolean;
    title: string;
    detail: string;
  } | null>(null);
  const [customModelId, setCustomModelId] = useState("");
  const [customModelLabel, setCustomModelLabel] = useState("");
  const [confirmWipe, setConfirmWipe] = useState(false);

  const handleSaveAndVerifyKeys = async () => {
    const raw = keyInput.trim();
    if (!raw) return;
    setVerifyBanner(null);
    const res = await addPersonalApiKeys(raw);
    if (res.added === 0 && res.duplicates === 0) {
      const msg = "No valid Gemini API key detected. Paste a complete key (no spaces inside each key).";
      setVerifyBanner({ ok: false, title: "Invalid key format", detail: msg });
      toast.error(msg);
      return;
    }

    setKeyInput("");
    const testRes = await testAllApiKeys();
    if (testRes.error || testRes.healthyCount === 0) {
      const errDetail = testRes.error ?? "Google rejected the pasted key(s).";
      setVerifyBanner({
        ok: false,
        title: `Saved (${res.added} added), but verification failed`,
        detail: errDetail,
      });
      toast.error(errDetail);
      return;
    }

    const bestModel =
      testRes.verifiedModel ?? useSettingsStore.getState().settings.defaultModelId;
    useChatStore.getState().setComposerModel(bestModel);

    const title = `Verified ${testRes.healthyCount}/${testRes.totalCount} key${testRes.totalCount > 1 ? "s" : ""} • Auto-selected ${bestModel}`;
    const detail = [
      testRes.latencyMs !== undefined ? `${testRes.latencyMs}ms latency` : null,
      res.encrypted ? "AES-GCM encrypted" : "session-only",
      testRes.totalModelsFound ? `${testRes.totalModelsFound} live models detected` : null,
    ]
      .filter(Boolean)
      .join(" • ");
    setVerifyBanner({ ok: true, title, detail });
    toast.success(`Ready! Active best model: ${bestModel}`);
  };

  const handleTestPool = async () => {
    setVerifyBanner(null);
    const singleCandidate =
      keyInput.trim() && !/[\r\n,;\s]/.test(keyInput.trim())
        ? keyInput.trim()
        : undefined;
    const res = await testAllApiKeys(singleCandidate);
    if (res.error) {
      setVerifyBanner({
        ok: false,
        title: "Key verification failed",
        detail: res.error,
      });
      toast.error(res.error);
    } else if (singleCandidate) {
      const modelNote = res.verifiedModel ? ` • Best model: ${res.verifiedModel}` : "";
      const detail = `Valid key (${res.latencyMs ?? 0}ms)${modelNote}. Click "Save & Verify Key(s)" to store encrypted and start chatting.`;
      setVerifyBanner({ ok: true, title: "Key is valid!", detail });
      toast.success(`Key valid!${modelNote}`);
    } else {
      if (res.verifiedModel) {
        useChatStore.getState().setComposerModel(res.verifiedModel);
      }
      const title = `${res.healthyCount}/${res.totalCount} keys healthy`;
      const detail = [
        res.latencyMs ? `Fastest ${res.latencyMs}ms` : null,
        res.verifiedModel ? `Active model: ${res.verifiedModel}` : null,
        res.totalModelsFound ? `${res.totalModelsFound} live models` : null,
      ]
        .filter(Boolean)
        .join(" • ");
      setVerifyBanner({ ok: res.healthyCount > 0, title, detail });
      toast.success(title);
    }
  };

  const hasAnyKey = serverKeyConfigured || byokKeysMeta.some((k) => k.enabled);

  const handleSyncModels = async () => {
    const res = await syncModelsFromApi(true);
    if (res) {
      useChatStore.getState().setComposerModel(res.recommendedDefault);
      toast.success(`Live synced ${res.totalFound} models • Active: ${res.recommendedDefault}`);
    } else {
      toast.error("Could not sync live models. Verify your Gemini API key first.");
    }
  };

  const keyStatusStyle = (status: KeyHealthStatus) => {
    switch (status) {
      case "ok":
        return { label: "Active", cls: "bg-[var(--status-emerald-soft)] text-[var(--status-emerald)]" };
      case "rate_limited":
        return { label: "429 Cooldown", cls: "bg-[var(--status-amber-soft)] text-[var(--status-amber)]" };
      case "invalid":
        return { label: "Invalid", cls: "bg-[var(--status-crimson-soft)] text-[var(--status-crimson)]" };
      case "error":
        return { label: "Error", cls: "bg-[var(--status-crimson-soft)] text-[var(--status-crimson)]" };
      default:
        return { label: "Untested", cls: "bg-[var(--bg-surface-3)] text-[var(--text-muted)]" };
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings and Vault"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[82vh] max-h-[680px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)] md:flex-row"
      >
        {/* Left Nav */}
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-2 md:w-48 md:flex-col md:border-r md:border-b-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSettingsTab(t.id)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition",
                settingsTab === t.id
                  ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
              )}
            >
              <t.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t.label}
            </button>
          ))}
        </nav>

        {/* Right Panel */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {TABS.find((t) => t.id === settingsTab)?.label}
            </h2>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close settings"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
            {settingsTab === "general" && (
              <>
                <ToggleRow
                  label="Enter to send"
                  description="Press Shift+Enter for a newline. Turn off to use Ctrl/Cmd+Enter."
                  checked={settings.enterToSend}
                  onChange={(v) => void updateSettings({ enterToSend: v })}
                />
                <ToggleRow
                  label="Auto-scroll during streaming"
                  description="Automatically pauses when you scroll up manually."
                  checked={settings.autoScroll}
                  onChange={(v) => void updateSettings({ autoScroll: v })}
                />
                <ToggleRow
                  label="Auto-expand DeepThink while reasoning"
                  description="Collapses smoothly once the final answer starts streaming."
                  checked={settings.autoExpandThinking}
                  onChange={(v) => void updateSettings({ autoExpandThinking: v })}
                />
                <ToggleRow
                  label="Keep all thinking traces expanded"
                  description="Useful when auditing chain-of-thought reasoning."
                  checked={settings.keepAllThinkingExpanded}
                  onChange={(v) => void updateSettings({ keepAllThinkingExpanded: v })}
                />
                <ToggleRow
                  label="Auto-open Live Artifacts Canvas"
                  description="Automatically slides open HTML/React/SVG/Mermaid previews on desktop."
                  checked={settings.autoOpenArtifacts}
                  onChange={(v) => void updateSettings({ autoOpenArtifacts: v })}
                />
                <ToggleRow
                  label="Include thought trace in Markdown export"
                  checked={settings.includeReasoningInExport}
                  onChange={(v) => void updateSettings({ includeReasoningInExport: v })}
                />
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                  <label htmlFor="voice-lang" className="font-medium text-[var(--text-primary)]">
                    Voice Dictation Language
                  </label>
                  <select
                    id="voice-lang"
                    value={settings.voiceLang}
                    onChange={(e) =>
                      void updateSettings({
                        voiceLang: e.target.value as "en-IN" | "hi-IN" | "en-US",
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 outline-none"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="hi-IN">Hindi (India)</option>
                    <option value="en-US">English (US)</option>
                  </select>
                </div>
              </>
            )}

            {settingsTab === "appearance" && (
              <>
                <div className="space-y-2">
                  <div className="font-medium text-[var(--text-primary)]">Theme</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {(["obsidian", "oled", "light", "high-contrast", "system"] as ThemeMode[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => void updateSettings({ theme: t })}
                        className={cn(
                          "rounded-lg border px-2 py-2 text-[11px] font-medium capitalize transition",
                          settings.theme === t
                            ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-base)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface-1)] text-[var(--text-secondary)]",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-medium text-[var(--text-primary)]">Accent Hue</div>
                  <div className="flex flex-wrap gap-2">
                    {(["indigo", "cyan", "emerald", "violet", "amber"] as AccentHue[]).map((hue) => (
                      <button
                        key={hue}
                        type="button"
                        onClick={() => void updateSettings({ accent: hue })}
                        className={cn(
                          "rounded-full border px-3 py-1 text-[11px] font-medium capitalize",
                          settings.accent === hue
                            ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-base)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface-1)] text-[var(--text-secondary)]",
                        )}
                      >
                        {hue}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-medium text-[var(--text-primary)]">Font Preset</span>
                    <select
                      value={settings.fontPreset}
                      onChange={(e) => void updateSettings({ fontPreset: e.target.value as FontPreset })}
                      className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2 outline-none"
                    >
                      <option value="sans">Sans (Inter)</option>
                      <option value="serif">Editorial Serif</option>
                      <option value="mono">Compact Mono</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[var(--text-primary)]">Density</span>
                    <select
                      value={settings.density}
                      onChange={(e) => void updateSettings({ density: e.target.value as DensityMode })}
                      className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2 outline-none"
                    >
                      <option value="comfortable">Comfortable</option>
                      <option value="compact">Compact</option>
                    </select>
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <label htmlFor="chat-font-size" className="font-medium text-[var(--text-primary)]">
                      Chat Font Size
                    </label>
                    <span className="font-mono text-[var(--text-muted)]">{settings.chatFontSize}px</span>
                  </div>
                  <input
                    id="chat-font-size"
                    type="range"
                    min={13}
                    max={20}
                    step={1}
                    value={settings.chatFontSize}
                    onChange={(e) => void updateSettings({ chatFontSize: Number(e.target.value) })}
                    className="w-full accent-[var(--accent-base)]"
                  />
                </div>

                <ToggleRow
                  label="Lite Visuals Mode"
                  description="Disables backdrop blur and noise overlays for older laptops/phones."
                  checked={settings.liteVisualsMode}
                  onChange={(v) => void updateSettings({ liteVisualsMode: v })}
                />
                <ToggleRow
                  label="Reduce Animations"
                  checked={settings.reducedMotion}
                  onChange={(v) => void updateSettings({ reducedMotion: v })}
                />
              </>
            )}

            {settingsTab === "models" && (
              <>
                <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">Automatic Live Model Detection</div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {!hasAnyKey
                          ? "Add a Gemini API key in API Key Vault — Nexus automatically detects and switches to the best live model."
                          : settings.lastModelSyncAt > 0 && settings.syncedModels.length > 0
                            ? `Auto-synced ${formatRelativeTime(settings.lastModelSyncAt)} • ${settings.syncedModels.length} live models enabled for your key`
                            : "Connected key ready — will auto-detect live models on verify or next message."}
                      </p>
                    </div>
                    {hasAnyKey && (
                      <button
                        type="button"
                        disabled={syncingModels}
                        onClick={() => void handleSyncModels()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-3)] disabled:opacity-50"
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", syncingModels && "animate-spin")} />
                        {syncingModels ? "Checking..." : "Re-check"}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2 font-mono text-[10px] sm:grid-cols-3">
                    <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                      <div className="text-[var(--text-muted)]">BEST DEFAULT</div>
                      <div className="truncate font-semibold text-[var(--accent-base)]">
                        {settings.recommendedDefaultModelId}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                      <div className="text-[var(--text-muted)]">BEST REASONING</div>
                      <div className="truncate font-semibold text-[var(--status-violet)]">
                        {settings.recommendedReasoningModelId}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                      <div className="text-[var(--text-muted)]">BEST FAST</div>
                      <div className="truncate font-semibold text-[var(--status-emerald)]">
                        {settings.recommendedFastModelId}
                      </div>
                    </div>
                  </div>
                </div>

                <ToggleRow
                  label="Auto-Sync Best Model"
                  description="Automatically updates your default engine to the newest recommended Gemini flagship when syncing."
                  checked={settings.autoSyncBestModel}
                  onChange={(v) => void updateSettings({ autoSyncBestModel: v })}
                />
                <ToggleRow
                  label="Automatic Model Failover"
                  description="Transactional retry across backup Gemini models on 429/503/500 errors."
                  checked={settings.autoFailover}
                  onChange={(v) => void updateSettings({ autoFailover: v })}
                />
                <ToggleRow
                  label="Automatic API Key Rotation"
                  description="Switches to your next healthy API key on 429 quota limits or 401 invalid keys before downgrading models."
                  checked={settings.keyRotationEnabled}
                  onChange={(v) => void updateSettings({ keyRotationEnabled: v })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-medium">Temperature ({settings.defaultTemperature})</span>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={settings.defaultTemperature}
                      onChange={(e) => void updateSettings({ defaultTemperature: Number(e.target.value) })}
                      className="w-full accent-[var(--accent-base)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium">Top-P ({settings.defaultTopP})</span>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={settings.defaultTopP}
                      onChange={(e) => void updateSettings({ defaultTopP: Number(e.target.value) })}
                      className="w-full accent-[var(--accent-base)]"
                    />
                  </label>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Gemini 4, 3.8 Flash, and 3.5 Flash-Lite auto-manage decoding. Nexus omits deprecated{" "}
                  <code>temperature</code> / <code>topP</code> / <code>topK</code> and uses{" "}
                  <code>thinkingLevel</code> on those models to prevent HTTP 400 errors.
                </p>

                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="font-semibold text-[var(--text-primary)]">Add Custom Gemini Model ID</div>
                  <div className="flex gap-2">
                    <input
                      value={customModelId}
                      onChange={(e) => setCustomModelId(e.target.value)}
                      placeholder="gemini-4-hydrogen"
                      className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 font-mono outline-none"
                    />
                    <input
                      value={customModelLabel}
                      onChange={(e) => setCustomModelLabel(e.target.value)}
                      placeholder="Display label"
                      className="h-9 w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const id = customModelId.trim();
                        if (!/^[a-zA-Z0-9._-]{3,}$/.test(id)) {
                          toast.error("Invalid model ID.");
                          return;
                        }
                        void addCustomModel({
                          id,
                          label: customModelLabel.trim() || id,
                          provider: "gemini",
                          category: "custom",
                          description: "User-added Gemini model",
                          contextWindow: 1_048_576,
                          maxOutputTokens: 65_536,
                          supportsVision: true,
                          supportsPdf: true,
                          supportsAudio: true,
                          supportsThinking: true,
                          supportsSearchGrounding: true,
                          speedTier: "balanced",
                          costTier: "standard",
                          isCustom: true,
                        });
                        setCustomModelId("");
                        setCustomModelLabel("");
                        toast.success(`Added ${id}.`);
                      }}
                      className="rounded-lg bg-[var(--accent-base)] px-3 font-semibold text-[var(--accent-fg)]"
                    >
                      Add
                    </button>
                  </div>

                  <div className="max-h-52 space-y-1 overflow-y-auto pt-2">
                    {getAllModels(settings.customModels, settings.syncedModels).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface-1)] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--text-primary)]">{m.label}</span>{" "}
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">{m.id}</span>
                          {m.isDefault && (
                            <span className="ml-1.5 rounded bg-[var(--accent-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--accent-base)]">
                              BEST
                            </span>
                          )}
                        </div>
                        {m.isCustom && (
                          <button
                            type="button"
                            onClick={() => void removeCustomModel(m.id)}
                            className="shrink-0 text-[var(--status-crimson)] hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {settingsTab === "api-key" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--text-primary)]">Multi-Key Rotation Pool</div>
                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--accent-base)]">
                      {byokKeysMeta.filter((k) => k.enabled).length} BYOK active
                      {serverKeyConfigured ? ` + ${serverKeyCount} server` : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    Add 1 or multiple Gemini API keys (AIza... / AQ....). Every key is encrypted locally with Web Crypto AES-GCM. When a key hits 429 quota limits or fails, Nexus automatically rotates to the next healthy key on the same flagship model.
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                    Free-tier keys work free forever. Want higher Carbon/Neon limits or zero data training? Enable paid billing directly on{" "}
                    <a
                      href="https://aistudio.google.com/app/billing"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[var(--accent-base)] underline"
                    >
                      Google AI Studio Billing
                    </a>{" "}
                    (₹0 goes to the developer).
                  </p>
                </div>

                <ToggleRow
                  label="Enable Automatic Key Rotation"
                  description="Tries Key #2, Key #3... on quota/429/401 errors before falling back to weaker models."
                  checked={settings.keyRotationEnabled}
                  onChange={(v) => void updateSettings({ keyRotationEnabled: v })}
                />

                {/* Single or bulk paste input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="byok-key-input" className="font-medium text-[var(--text-primary)]">
                      Add API Key(s) — Single or Bulk Paste (one per line or comma-separated)
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label={showKey ? "Hide pasted keys" : "Show pasted keys"}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
                    >
                      {showKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {showKey ? "Mask" : "Show"}
                    </button>
                  </div>
                  <textarea
                    id="byok-key-input"
                    rows={3}
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    placeholder="Paste one key or multiple keys separated by new lines / commas (AIza... / AQ....)"
                    className={cn(
                      "w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-2.5 font-mono text-[11px] outline-none focus:border-[var(--accent-border)]",
                      !showKey && "[-webkit-text-security:disc]",
                    )}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={testingKeys || !keyInput.trim()}
                      onClick={() => void handleSaveAndVerifyKeys()}
                      className="rounded-lg bg-[var(--accent-base)] px-3.5 py-1.5 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {testingKeys && keyInput.trim() ? "Verifying..." : "Save & Verify Key(s)"}
                    </button>
                    <button
                      type="button"
                      disabled={testingKeys || (!keyInput.trim() && byokKeysMeta.length === 0 && !serverKeyConfigured)}
                      onClick={() => void handleTestPool()}
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-1)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)] disabled:opacity-50"
                    >
                      {testingKeys ? "Testing..." : keyInput.trim() ? "Test Only" : "Test All Keys"}
                    </button>
                    {byokMasked && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyBanner(null);
                          void forgetPersonalApiKey().then(() => toast.info("All personal keys wiped."));
                        }}
                        className="rounded-lg border border-[var(--status-crimson)]/40 bg-[var(--status-crimson-soft)] px-3 py-1.5 font-medium text-[var(--status-crimson)]"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                {/* Persistent inline verification result banner */}
                {verifyBanner && (
                  <div
                    role={verifyBanner.ok ? "status" : "alert"}
                    className={cn(
                      "rounded-xl border px-3.5 py-2.5 text-xs",
                      verifyBanner.ok
                        ? "border-[var(--status-emerald)]/40 bg-[var(--status-emerald-soft)] text-[var(--text-primary)]"
                        : "border-[var(--status-crimson)]/40 bg-[var(--status-crimson-soft)] text-[var(--text-primary)]",
                    )}
                  >
                    <div className="font-semibold">{verifyBanner.title}</div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {verifyBanner.detail}
                    </p>
                  </div>
                )}

                {/* Concise onboarding guide when no keys are stored yet */}
                {byokKeysMeta.length === 0 && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)]/70 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <div className="mb-1 font-semibold text-[var(--text-primary)]">
                      How to get a working free Gemini API key (30s):
                    </div>
                    <ol className="list-decimal space-y-0.5 pl-4">
                      <li>
                        Open{" "}
                        <a
                          href="https://aistudio.google.com/app/api-keys"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--accent-base)] underline"
                        >
                          Google AI Studio → API Keys
                        </a>
                        .
                      </li>
                      <li>Click <strong>Create API key</strong> and select any project (for rotation, create keys in 2–3 separate projects).</li>
                      <li>Paste the key above (quotes or <code>GEMINI_API_KEY=</code> prefixes are cleaned automatically) and click <strong>Save &amp; Verify Key(s)</strong>.</li>
                    </ol>
                  </div>
                )}

                {/* Encrypted pool list */}
                {byokKeysMeta.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Priority Rotation Order ({byokKeysMeta.length})
                    </div>
                    {byokKeysMeta.map((k, idx) => {
                      const badge = keyStatusStyle(k.lastStatus);
                      return (
                        <div
                          key={k.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={k.enabled}
                              onChange={() => void togglePersonalApiKey(k.id)}
                              aria-label={`Enable ${k.label}`}
                              className="h-3.5 w-3.5 accent-[var(--accent-base)]"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={cn("font-semibold", !k.enabled && "text-[var(--text-muted)] line-through")}>
                                  {k.label}
                                </span>
                                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                  {k.masked}
                                </span>
                                <span className={cn("rounded-full px-1.5 py-0.5 font-mono text-[9px]", badge.cls)}>
                                  {badge.label}
                                </span>
                              </div>
                              {(k.lastLatencyMs !== undefined || k.lastModel) && (
                                <div className="font-mono text-[10px] text-[var(--text-muted)]">
                                  {k.lastLatencyMs !== undefined ? `${k.lastLatencyMs}ms` : ""}
                                  {k.lastModel ? ` • ${k.lastModel}` : ""}
                                </div>
                              )}
                              {k.lastError && k.lastStatus !== "ok" && (
                                <div className="mt-0.5 line-clamp-2 text-[10px] text-[var(--status-crimson)]">
                                  {k.lastError}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void movePersonalApiKey(k.id, "up")}
                              aria-label={`Move ${k.label} up`}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] disabled:opacity-30"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === byokKeysMeta.length - 1}
                              onClick={() => void movePersonalApiKey(k.id, "down")}
                              aria-label={`Move ${k.label} down`}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] disabled:opacity-30"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void removePersonalApiKey(k.id)}
                              aria-label={`Remove ${k.label}`}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-crimson-soft)] hover:text-[var(--status-crimson)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {accessCodeRequired && (
                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                    <label htmlFor="access-code-input" className="font-medium text-[var(--text-primary)]">
                      Workspace Access Code
                    </label>
                    <input
                      id="access-code-input"
                      type="password"
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Required by this private server..."
                      className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {settingsTab === "instructions" && (
              <div className="space-y-4">
                <ToggleRow
                  label="Enable Global Custom Instructions"
                  checked={settings.customInstructions.enabled}
                  onChange={(v) =>
                    void updateSettings({
                      customInstructions: { ...settings.customInstructions, enabled: v },
                    })
                  }
                />
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-primary)]">
                    What should Nexus AI know about you?
                  </span>
                  <textarea
                    rows={4}
                    value={settings.customInstructions.aboutUser}
                    onChange={(e) =>
                      void updateSettings({
                        customInstructions: { ...settings.customInstructions, aboutUser: e.target.value },
                      })
                    }
                    placeholder="Role, tech stack, goals, location..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-2.5 outline-none focus:border-[var(--accent-border)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-primary)]">
                    How should Nexus AI respond?
                  </span>
                  <textarea
                    rows={4}
                    value={settings.customInstructions.responseStyle}
                    onChange={(e) =>
                      void updateSettings({
                        customInstructions: { ...settings.customInstructions, responseStyle: e.target.value },
                      })
                    }
                    placeholder="Concise, code-first, avoid fluff..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-2.5 outline-none focus:border-[var(--accent-border)]"
                  />
                </label>
              </div>
            )}

            {settingsTab === "privacy" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="pii-mode" className="font-medium text-[var(--text-primary)]">
                    Pre-Flight PII & Secret Redaction Guard
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Scans outgoing prompts for API keys, PAN, Aadhaar, cards, phone numbers, and emails before sending to Gemini.
                  </p>
                  <select
                    id="pii-mode"
                    value={settings.piiRedactionMode}
                    onChange={(e) =>
                      void updateSettings({
                        piiRedactionMode: e.target.value as "off" | "warn" | "mask",
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 outline-none"
                  >
                    <option value="warn">Warn (show toast warning)</option>
                    <option value="mask">Auto-Mask before sending</option>
                    <option value="off">Off</option>
                  </select>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  <strong>Zero third-party trackers.</strong> All conversations, folders, artifacts, Gems, and memories stay locally inside your browser&apos;s IndexedDB. Prompts leave your browser solely when sent to your configured Google Gemini endpoint.
                </div>
              </div>
            )}

            {settingsTab === "data" && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => void resetDefaults().then(() => toast.success("Settings reset to defaults."))}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-1)] px-3 py-2 font-medium hover:bg-[var(--bg-surface-3)]"
                >
                  Reset preferences to defaults
                </button>

                <div className="space-y-2 rounded-xl border border-[var(--status-crimson)]/40 bg-[var(--status-crimson-soft)] p-4">
                  <div className="font-semibold text-[var(--status-crimson)]">Danger Zone</div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Permanently deletes all local chats, messages, artifacts, folders, Gems, memories, and saved prompts from IndexedDB.
                  </p>
                  {!confirmWipe ? (
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--status-crimson)] px-3 py-1.5 font-semibold text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Wipe All Local Data
                    </button>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void wipeAllLocalState().then(() => {
                            void forgetPersonalApiKey();
                            setConfirmWipe(false);
                            toast.success("All local data erased.");
                          });
                        }}
                        className="rounded-lg bg-[var(--status-crimson)] px-3 py-1.5 font-semibold text-white"
                      >
                        Confirm Permanent Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmWipe(false)}
                        className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span className="space-y-0.5">
        <span className="block font-medium text-[var(--text-primary)]">{label}</span>
        {description && <span className="block text-[11px] text-[var(--text-muted)]">{description}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-base)]"
      />
    </label>
  );
}
