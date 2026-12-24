"use client";

import { useState } from "react";
import { Download, FileJson, Lock, Printer, Sparkles, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { getActivePath } from "@/lib/db/dag";
import {
  downloadChatHtml,
  downloadChatJson,
  downloadChatMarkdown,
  downloadTokenAuditCsv,
  downloadWhiteLabelHtml,
  downloadWorkspaceBackup,
  importChatGptConversations,
  importMarkdownTranscript,
  importNexusBackup,
  previewImportFile,
  type ImportPreviewSummary,
} from "@/lib/db/import-export";
import { getRepository } from "@/lib/db/repository";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

export function ImportExportModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const chats = useChatStore((s) => s.chats);
  const temporaryChat = useChatStore((s) => s.temporaryChat);
  const messagesByChat = useChatStore((s) => s.messagesByChat);
  const artifactsByChat = useChatStore((s) => s.artifactsByChat);
  const hydrateChats = useChatStore((s) => s.hydrate);
  const includeReasoning = useSettingsStore((s) => s.settings.includeReasoningInExport);
  const studioLicense = useSettingsStore((s) => s.studioLicense);

  const [pendingRaw, setPendingRaw] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState("");
  const [preview, setPreview] = useState<ImportPreviewSummary | null>(null);
  const [mergeMode, setMergeMode] = useState<"merge" | "overwrite">("merge");
  const [importing, setImporting] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [footerNote, setFooterNote] = useState("");

  const activeChat = activeChatId
    ? temporaryChat?.id === activeChatId
      ? temporaryChat
      : chats.find((c) => c.id === activeChatId)
    : null;

  const activeMessages = activeChat
    ? getActivePath(messagesByChat[activeChat.id] ?? {}, activeChat.rootMessageId)
    : [];
  const allMessages = activeChat ? Object.values(messagesByChat[activeChat.id] ?? {}) : [];
  const artifacts = activeChat ? artifactsByChat[activeChat.id] ?? [] : [];

  const handleFilePick = async (file: File) => {
    const text = await file.text();
    setPendingRaw(text);
    setPendingName(file.name);
    setPreview(previewImportFile(text, file.name));
  };

  const handleRunImport = async () => {
    if (!pendingRaw || !preview || preview.error) return;
    setImporting(true);
    try {
      const repo = getRepository();
      if (preview.format === "nexus-backup") {
        const res = await importNexusBackup(pendingRaw, repo, mergeMode);
        toast.success(`Imported ${res.chatsImported} chats (${res.messagesImported} messages).`);
      } else if (preview.format === "chatgpt") {
        const res = await importChatGptConversations(pendingRaw, repo);
        toast.success(`Migrated ${res.chatsImported} ChatGPT conversations (${res.messagesImported} messages).`);
      } else if (preview.format === "markdown") {
        const res = await importMarkdownTranscript(pendingRaw, pendingName, repo);
        toast.success(`Imported Markdown chat (${res.messagesImported} turns).`);
      }
      await hydrateChats();
      setPendingRaw(null);
      setPreview(null);
      closeModal();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import and Export Workspace"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Import & Export</h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close import export dialog"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Active chat exports */}
          <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4">
            <div className="font-semibold text-[var(--text-primary)]">Export Current Conversation</div>
            {!activeChat ? (
              <p className="text-[var(--text-muted)]">Select or start a conversation to export it directly.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadChatMarkdown(activeChat, activeMessages, { includeReasoning })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)]"
                >
                  <Download className="h-3.5 w-3.5" /> Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={() => downloadChatHtml(activeChat, activeMessages)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)]"
                >
                  <Download className="h-3.5 w-3.5" /> Standalone HTML
                </button>
                <button
                  type="button"
                  onClick={() => downloadChatJson(activeChat, allMessages, artifacts)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)]"
                >
                  <Download className="h-3.5 w-3.5" /> DAG JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    setTimeout(() => window.print(), 150);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)]"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / PDF
                </button>
              </div>
            )}
          </div>

          {/* Studio Pro Add-On Exports */}
          <div className="space-y-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-base)]" strokeWidth={1.75} />
                Studio Pro Exports (White-Label &amp; Audit CSV)
              </div>
              {studioLicense ? (
                <span className="rounded-full bg-[var(--status-emerald-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--status-emerald)]">
                  Unlocked · {studioLicense.tier.toUpperCase()}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openModal("plans")}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-base)] hover:bg-[var(--accent-soft)]"
                >
                  <Lock className="h-2.5 w-2.5" /> Unlock ₹99 One-Time
                </button>
              )}
            </div>
            {studioLicense ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="Brand / Company name (no watermark)"
                    className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2.5 outline-none"
                  />
                  <input
                    value={footerNote}
                    onChange={(e) => setFooterNote(e.target.value)}
                    placeholder="Optional footer / disclaimer"
                    className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2.5 outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!activeChat}
                    onClick={() => {
                      if (!activeChat) return;
                      downloadWhiteLabelHtml(activeChat, activeMessages, { brandName, footerNote });
                      toast.success("White-label report exported.");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-1.5 font-semibold text-[var(--accent-fg)] disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" /> White-Label HTML Report
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTokenAuditCsv(chats, messagesByChat);
                      toast.success("Token audit CSV exported.");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-1.5 font-medium hover:bg-[var(--bg-surface-3)]"
                  >
                    <Download className="h-3.5 w-3.5" /> Token-Spend Audit CSV
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Export watermark-free branded client reports and formula-safe token/TTFT/failover CSV ledgers with a one-time ₹99 Studio key (supports the developer directly).
              </p>
            )}
          </div>

          {/* Full Workspace Backup */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4">
            <div>
              <div className="font-semibold text-[var(--text-primary)]">Full Workspace Backup (.nexus.json)</div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Includes all chats, DAG branches, artifacts, Gems, memories & prompts. API keys are never exported.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadWorkspaceBackup(getRepository()).then(() =>
                  toast.success("Workspace backup downloaded."),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-1.5 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-3.5 w-3.5" /> Backup All
            </button>
          </div>

          {/* Importer */}
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4">
            <div className="font-semibold text-[var(--text-primary)]">
              Import (.nexus.json, ChatGPT conversations.json, or .md)
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-5 text-[var(--text-secondary)] transition hover:border-[var(--accent-border)]">
              <Upload className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
              <span>Choose backup or ChatGPT export file</span>
              <input
                type="file"
                accept=".json,.md"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFilePick(file);
                }}
              />
            </label>

            {preview && (
              <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3">
                {preview.error ? (
                  <p className="text-[var(--status-crimson)]">{preview.error}</p>
                ) : (
                  <>
                    <div className="font-medium text-[var(--text-primary)]">
                      Detected: <span className="font-mono uppercase text-[var(--accent-base)]">{preview.format}</span>
                      {" • "}
                      {preview.chatCount} chats, {preview.messageCount} messages
                    </div>
                    {preview.format === "nexus-backup" && (
                      <div className="flex gap-3 text-[11px]">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="radio"
                            checked={mergeMode === "merge"}
                            onChange={() => setMergeMode("merge")}
                          />
                          Merge (safe remap IDs)
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-[var(--status-amber)]">
                          <input
                            type="radio"
                            checked={mergeMode === "overwrite"}
                            onChange={() => setMergeMode("overwrite")}
                          />
                          Overwrite local DB
                        </label>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => void handleRunImport()}
                      className="rounded-lg bg-[var(--accent-base)] px-3 py-1.5 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {importing ? "Importing..." : "Confirm Import"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
