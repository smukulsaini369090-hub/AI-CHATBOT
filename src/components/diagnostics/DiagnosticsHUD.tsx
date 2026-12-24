"use client";

import { useEffect, useState } from "react";
import { Activity, Check, Copy, HardDrive, Radio, X } from "lucide-react";
import { toast } from "sonner";
import { APP_VERSION } from "@/config/constants";
import { getStorageUsageEstimate, type StorageEstimateInfo } from "@/lib/db/schema";
import { copyToClipboard, formatDurationMs, formatFileSize } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { buildApiAuthHeaders, useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

export function DiagnosticsHUD() {
  const closeModal = useUiStore((s) => s.closeModal);
  const chats = useChatStore((s) => s.chats);
  const messagesByChat = useChatStore((s) => s.messagesByChat);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeStreams = useChatStore((s) => s.activeStreams);
  const settings = useSettingsStore((s) => s.settings);
  const byokKeysMeta = useSettingsStore((s) => s.byokKeysMeta);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const serverKeyCount = useSettingsStore((s) => s.serverKeyCount);
  const testAllApiKeys = useSettingsStore((s) => s.testAllApiKeys);

  const [storage, setStorage] = useState<StorageEstimateInfo | null>(null);
  const [pingResult, setPingResult] = useState<{ ok: boolean; latencyMs?: number; detail: string } | null>(null);
  const [pinging, setPinging] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void getStorageUsageEstimate().then(setStorage);
  }, []);

  const allLoadedMessages = Object.values(messagesByChat).flatMap((d) => Object.values(d));
  const aiTurns = allLoadedMessages.filter((m) => m.role === "assistant" && m.usage);
  const avgTtft =
    aiTurns.length > 0
      ? Math.round(aiTurns.reduce((s, m) => s + (m.usage?.ttftMs ?? 0), 0) / aiTurns.length)
      : 0;
  const avgTps =
    aiTurns.length > 0
      ? Math.round(
          (aiTurns.reduce((s, m) => s + (m.usage?.tokensPerSecond ?? 0), 0) / aiTurns.length) * 10,
        ) / 10
      : 0;
  const totalPromptTokens = aiTurns.reduce((s, m) => s + (m.usage?.promptTokens ?? 0), 0);
  const totalThoughtTokens = aiTurns.reduce((s, m) => s + (m.usage?.thoughtTokens ?? 0), 0);
  const totalOutputTokens = aiTurns.reduce((s, m) => s + (m.usage?.outputTokens ?? 0), 0);
  const failovers = allLoadedMessages.flatMap((m) => m.failoverHistory ?? []);

  const handlePing = async () => {
    setPinging(true);
    try {
      const headers = buildApiAuthHeaders();
      if (Object.keys(headers).length === 0 && !serverKeyConfigured) {
        setPingResult({ ok: false, detail: "No API keys configured." });
        return;
      }
      const res = await testAllApiKeys();
      if (res.error) {
        setPingResult({ ok: false, detail: res.error });
      } else {
        setPingResult({
          ok: res.healthyCount > 0,
          latencyMs: res.latencyMs,
          detail: `${res.healthyCount}/${res.totalCount} keys healthy • Best: ${settings.recommendedDefaultModelId}`,
        });
      }
    } catch {
      setPingResult({ ok: false, detail: "Network unreachable." });
    } finally {
      setPinging(false);
    }
  };

  const handleCopyReport = async () => {
    const report = JSON.stringify(
      {
        app: "nexus-ai-3d",
        version: APP_VERSION,
        chats: chats.length,
        loadedMessages: allLoadedMessages.length,
        avgTtftMs: avgTtft,
        avgTokensPerSecond: avgTps,
        tokens: { prompt: totalPromptTokens, thought: totalThoughtTokens, output: totalOutputTokens },
        failoverEvents: failovers.length,
        storageBytes: storage?.usageBytes ?? 0,
        serverKeyConfigured,
        serverKeyCount,
        byokKeyCount: byokKeysMeta.length,
        syncedModelCount: settings.syncedModels.length,
        recommendedDefaultModel: settings.recommendedDefaultModelId,
      },
      null,
      2,
    );
    const ok = await copyToClipboard(report);
    if (ok) {
      setCopied(true);
      toast.success("Anonymized debug report copied (zero keys/prompts).");
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nexus Diagnostics HUD"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Nexus Diagnostics HUD</h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close diagnostics"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
          {/* Metric cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard label="Avg TTFT" value={avgTtft ? formatDurationMs(avgTtft) : "—"} />
            <MetricCard label="Avg Speed" value={avgTps ? `${avgTps} tok/s` : "—"} />
            <MetricCard label="Active Streams" value={String(Object.keys(activeStreams).length)} />
            <MetricCard label="Failovers" value={String(failovers.length)} />
          </div>

          {/* Token Ledger */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Session Token Ledger
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">Prompt</div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {totalPromptTokens.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--status-violet)]">Thought</div>
                <div className="text-sm font-semibold text-[var(--status-violet)]">
                  {totalThoughtTokens.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--status-emerald)]">Output</div>
                <div className="text-sm font-semibold text-[var(--status-emerald)]">
                  {totalOutputTokens.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Storage footprint */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <HardDrive className="h-3.5 w-3.5" strokeWidth={1.75} />
                IndexedDB Local Storage
              </span>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {chats.length} chats • {allLoadedMessages.length} loaded msgs
              </span>
            </div>
            {storage?.supported ? (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-3)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-base)]"
                    style={{ width: `${Math.min(100, Math.max(1, storage.percentUsed))}%` }}
                  />
                </div>
                <div className="flex justify-between font-mono text-[10px] text-[var(--text-muted)]">
                  <span>{formatFileSize(storage.usageBytes)} used</span>
                  <span>{formatFileSize(storage.quotaBytes)} quota ({storage.percentUsed}%)</span>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)]">Storage estimate unavailable in this browser.</p>
            )}
          </div>

          {/* Live API Ping Tester */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Radio className="h-3.5 w-3.5 text-[var(--status-cyan)]" strokeWidth={1.75} />
                Gemini API Connectivity
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {pingResult
                  ? `${pingResult.ok ? "Connected" : "Failed"}${pingResult.latencyMs ? ` in ${pingResult.latencyMs}ms` : ""} — ${pingResult.detail}`
                  : activeChatId
                    ? "Auto-discovers and verifies the best live Gemini model for your active key pool."
                    : "Verify your active server or BYOK Gemini key pool."}
              </p>
            </div>
            <button
              type="button"
              disabled={pinging}
              onClick={() => void handlePing()}
              className="rounded-lg bg-[var(--accent-base)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {pinging ? "Pinging..." : "Ping Gemini API"}
            </button>
          </div>

          {/* Failover attempt log */}
          {failovers.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--status-amber)]">
                Recent Failover Events
              </div>
              <div className="max-h-28 space-y-1 overflow-y-auto font-mono text-[11px]">
                {failovers.map((f, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                    <span className="truncate">
                      {f.keyLabel ? `${f.keyLabel} · ` : ""}{f.model} → {f.reason}
                    </span>
                    <span className="shrink-0">{f.hadPartialReset ? "Buffer reset" : "Clean retry"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-1)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-3)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--status-emerald)]" /> : <Copy className="h-3.5 w-3.5" />}
              Copy anonymized report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3">
      <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">{value}</div>
    </div>
  );
}
