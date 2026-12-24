"use client";

import { useState } from "react";
import {
  Cpu,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Palette,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getAllModels } from "@/config/models";
import { cn } from "@/lib/utils/tokens";
import { isPlausibleGeminiApiKey } from "@/lib/utils/validators";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { AccentHue, DensityMode, FontPreset, ThemeMode } from "@/types";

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
  const accessCodeRequired = useSettingsStore((s) => s.accessCodeRequired);
  const accessCode = useSettingsStore((s) => s.accessCode);
  const setAccessCode = useSettingsStore((s) => s.setAccessCode);
  const byokMasked = useSettingsStore((s) => s.byokMasked);
  const savePersonalApiKey = useSettingsStore((s) => s.savePersonalApiKey);
  const forgetPersonalApiKey = useSettingsStore((s) => s.forgetPersonalApiKey);
  const addCustomModel = useSettingsStore((s) => s.addCustomModel);
  const removeCustomModel = useSettingsStore((s) => s.removeCustomModel);
  const wipeAllLocalState = useChatStore((s) => s.wipeAllLocalState);

  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [customModelId, setCustomModelId] = useState("");
  const [customModelLabel, setCustomModelLabel] = useState("");
  const [confirmWipe, setConfirmWipe] = useState(false);

  const handleSaveKey = async () => {
    const trimmed = keyInput.trim();
    if (!isPlausibleGeminiApiKey(trimmed)) {
      toast.error("Key must be 10–512 characters with no spaces or line breaks.");
      return;
    }
    const res = await savePersonalApiKey(trimmed);
    setKeyInput("");
    toast.success(
      res.encrypted
        ? `Personal key encrypted with AES-GCM (${res.masked}).`
        : `Personal key saved for this session (${res.masked}).`,
    );
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    try {
      const headers: Record<string, string> = {};
      const candidate = keyInput.trim() || useSettingsStore.getState().byokActiveKey;
      if (candidate) headers["x-gemini-api-key"] = candidate;
      if (accessCode) headers["x-nexus-access-code"] = accessCode;
      const res = await fetch("/api/health", { method: "POST", headers });
      const data = (await res.json()) as { latencyMs?: number; error?: { message?: string } };
      if (!res.ok) throw new Error(data.error?.message ?? `HTTP ${res.status}`);
      toast.success(`API Key valid! Latency: ${data.latencyMs}ms`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Key test failed.");
    } finally {
      setTestingKey(false);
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
                <ToggleRow
                  label="Automatic Model Failover"
                  description="Transactional retry across backup Gemini models on 429/503/500 errors."
                  checked={settings.autoFailover}
                  onChange={(v) => void updateSettings({ autoFailover: v })}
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

                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="font-semibold text-[var(--text-primary)]">Add Custom Gemini Model ID</div>
                  <div className="flex gap-2">
                    <input
                      value={customModelId}
                      onChange={(e) => setCustomModelId(e.target.value)}
                      placeholder="gemini-3-flash-preview"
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

                  <div className="space-y-1 pt-2">
                    {getAllModels(settings.customModels).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-lg bg-[var(--bg-surface-1)] px-3 py-2"
                      >
                        <div>
                          <span className="font-medium text-[var(--text-primary)]">{m.label}</span>{" "}
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">{m.id}</span>
                        </div>
                        {m.isCustom && (
                          <button
                            type="button"
                            onClick={() => void removeCustomModel(m.id)}
                            className="text-[var(--status-crimson)] hover:underline"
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
                  <div className="font-semibold text-[var(--text-primary)]">Active Key Status</div>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {byokMasked
                      ? `Using personal BYOK key (${byokMasked}), encrypted locally with Web Crypto AES-GCM.`
                      : serverKeyConfigured
                        ? "Using server-configured GEMINI_API_KEY."
                        : "No API key configured yet. Paste your Google AI Studio key below."}
                  </p>
                </div>

                <div className="space-y-2">
                  <label htmlFor="byok-key-input" className="font-medium text-[var(--text-primary)]">
                    Personal Gemini API Key (BYOK)
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        id="byok-key-input"
                        type={showKey ? "text" : "password"}
                        value={keyInput}
                        onChange={(e) => setKeyInput(e.target.value)}
                        placeholder="Paste your Gemini API key (AIza... / AQ....)"
                        className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] pr-9 pl-3 font-mono outline-none focus:border-[var(--accent-border)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        aria-label={showKey ? "Hide API key" : "Show API key"}
                        className="absolute top-1.5 right-2 rounded p-1 text-[var(--text-muted)]"
                      >
                        {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSaveKey()}
                      className="rounded-lg bg-[var(--accent-base)] px-3.5 font-semibold text-[var(--accent-fg)]"
                    >
                      Save Key
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={testingKey}
                      onClick={() => void handleTestKey()}
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-1)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)] disabled:opacity-50"
                    >
                      {testingKey ? "Testing..." : "Test API Key"}
                    </button>
                    {byokMasked && (
                      <button
                        type="button"
                        onClick={() =>
                          void forgetPersonalApiKey().then(() => toast.info("Personal API key wiped."))
                        }
                        className="rounded-lg border border-[var(--status-crimson)]/40 bg-[var(--status-crimson-soft)] px-3 py-1.5 font-medium text-[var(--status-crimson)]"
                      >
                        Forget Key
                      </button>
                    )}
                  </div>
                </div>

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
