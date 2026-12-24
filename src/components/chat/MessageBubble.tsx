"use client";

import { memo, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCode2,
  FileText,
  Layers,
  Pencil,
  Play,
  RefreshCw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { DeepThinkAccordion } from "@/components/reasoning/DeepThinkAccordion";
import { GroundingSourcesBar } from "@/components/grounding/GroundingUI";
import { NexusLogo } from "@/components/layout/NexusLogo";
import { MarkdownRenderer } from "@/components/markdown/MarkdownRenderer";
import { getSiblingInfo } from "@/lib/db/dag";
import { buildArtifactFilename, inferArtifactKind } from "@/lib/utils/artifacts";
import {
  cn,
  copyToClipboard,
  createId,
  estimateReadingTime,
  formatDurationMs,
  formatExactTime,
  formatFileSize,
  formatRelativeTime,
} from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { ArtifactRecord, MessageNode } from "@/types";

interface MessageBubbleProps {
  message: MessageNode;
  chatId: string;
  isStreaming: boolean;
  isThinkingActive: boolean;
  isHighlighted: boolean;
  isSpeaking: boolean;
  onSpeak: () => void;
  onEditFork: (messageId: string, newText: string) => void;
  onRegenerate: (messageId: string) => void;
  onContinue: (messageId: string) => void;
  onSendFollowUp: (prompt: string) => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  chatId,
  isStreaming,
  isThinkingActive,
  isHighlighted,
  isSpeaking,
  onSpeak,
  onEditFork,
  onRegenerate,
  onContinue,
  onSendFollowUp,
}: MessageBubbleProps) {
  const settings = useSettingsStore((s) => s.settings);
  const messagesById = useChatStore((s) => s.messagesByChat[chatId]);
  const chatArtifacts = useChatStore((s) => s.artifactsByChat[chatId]);
  const switchBranch = useChatStore((s) => s.switchBranch);
  const toggleBookmark = useChatStore((s) => s.toggleBookmark);
  const setFeedback = useChatStore((s) => s.setFeedback);
  const deleteSubtree = useChatStore((s) => s.deleteSubtree);
  const undoDeleteSubtree = useChatStore((s) => s.undoDeleteSubtree);
  const saveArtifact = useChatStore((s) => s.saveArtifact);
  const openArtifact = useUiStore((s) => s.openArtifact);
  const openLightbox = useUiStore((s) => s.openLightbox);

  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);
  const [copied, setCopied] = useState(false);
  const [highlightedSourceId, setHighlightedSourceId] = useState<number | null>(null);

  const siblingInfo = getSiblingInfo(
    messagesById ?? {},
    message.id,
    messagesById ? Object.values(messagesById) : undefined,
  );

  const linkedArtifacts = (message.artifactIds ?? [])
    .map((id) => (chatArtifacts ?? []).find((a) => a.id === id))
    .filter((a): a is ArtifactRecord => Boolean(a));

  const handleOpenInlineCodeInCanvas = async (language: string, code: string) => {
    const kind = inferArtifactKind(language, code);
    const title = `${language.toUpperCase() || "Canvas"} Preview`;
    const artId = createId();
    const record: ArtifactRecord = {
      id: artId,
      chatId,
      messageId: message.id,
      kind,
      title,
      language,
      filename: buildArtifactFilename(title, language, kind),
      versions: [{ version: 1, code, title, language, createdAt: Date.now(), source: "ai" }],
      activeVersion: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveArtifact(record);
    openArtifact(artId, "preview");
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(message.content);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDelete = async () => {
    await deleteSubtree(chatId, message.id);
    toast("Branch removed", {
      action: { label: "Undo", onClick: () => void undoDeleteSubtree() },
    });
  };

  if (message.role === "user") {
    return (
      <article
        id={`msg-${message.id}`}
        className={cn(
          "group flex flex-col items-end gap-1.5 py-2 transition-colors",
          isHighlighted && "rounded-xl bg-[var(--accent-soft)]/50 p-2",
        )}
      >
        {/* Attachment thumbnail strip */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
            {message.attachments.map((att) =>
              att.kind === "image" && att.thumbnailDataUrl ? (
                <button
                  key={att.id}
                  type="button"
                  onClick={() =>
                    openLightbox({
                      src: att.thumbnailDataUrl!,
                      alt: att.name,
                      subtitle: formatFileSize(att.sizeBytes),
                    })
                  }
                  className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] transition hover:border-[var(--accent-border)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={att.thumbnailDataUrl}
                    alt={att.name}
                    className="h-24 w-24 object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              ) : (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  {att.kind === "code" ? (
                    <FileCode2 className="h-3.5 w-3.5 text-[var(--accent-base)]" strokeWidth={1.75} />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-[var(--status-sky)]" strokeWidth={1.75} />
                  )}
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{formatFileSize(att.sizeBytes)}</span>
                </span>
              ),
            )}
          </div>
        )}

        {isEditing ? (
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface-2)] p-3">
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              rows={3}
              aria-label="Edit message and fork branch"
              className="w-full resize-y bg-transparent text-sm text-[var(--text-primary)] outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditDraft(message.content);
                  setIsEditing(false);
                }}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  onEditFork(message.id, editDraft);
                }}
                className="rounded-lg bg-[var(--accent-base)] px-3 py-1 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                Fork & send
              </button>
            </div>
          </div>
        ) : (
          <div
            dir="auto"
            className="max-w-[85%] rounded-2xl rounded-br-md border border-[var(--border-subtle)] bg-[var(--bg-user-bubble)] px-4 py-2.5 text-[var(--chat-font-size)] leading-relaxed whitespace-pre-wrap text-[var(--text-primary)] sm:max-w-[75%]"
          >
            {message.content}
          </div>
        )}

        {/* User action row + branch switcher */}
        <div className="flex items-center gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
          {siblingInfo.total > 1 && (
            <BranchSwitcher
              current={siblingInfo.currentIndex}
              total={siblingInfo.total}
              onPrev={() =>
                void switchBranch(chatId, siblingInfo.parentId, siblingInfo.currentIndex - 1)
              }
              onNext={() =>
                void switchBranch(chatId, siblingInfo.parentId, siblingInfo.currentIndex + 1)
              }
            />
          )}
          <span
            title={formatExactTime(message.createdAt)}
            className="px-1 text-[10px] text-[var(--text-muted)]"
          >
            {formatRelativeTime(message.createdAt)}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy message"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--status-emerald)]" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditDraft(message.content);
              setIsEditing(true);
            }}
            aria-label="Edit and fork message"
            title="Edit & fork branch"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            aria-label="Delete message branch"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--status-crimson-soft)] hover:text-[var(--status-crimson)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </article>
    );
  }

  /* ────────────────── ASSISTANT EDITORIAL STREAM ────────────────── */
  const showReadingFooter = !isStreaming && message.content.length > 1800;

  return (
    <article
      id={`msg-${message.id}`}
      aria-busy={isStreaming}
      className={cn(
        "group flex gap-3 py-3 transition-colors md:gap-4",
        isHighlighted && "rounded-xl bg-[var(--accent-soft)]/40 px-2",
      )}
    >
      <div className="mt-0.5 shrink-0">
        <NexusLogo size={26} animate={isStreaming} />
      </div>

      <div className="min-w-0 flex-1">
        {/* Header badges: model + failover indicator */}
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <span className="font-semibold text-[var(--text-secondary)]">Nexus AI</span>
          {message.model && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2 py-0.5 font-mono text-[10px]">
              {message.model}
            </span>
          )}
          {message.failoverHistory && message.failoverHistory.length > 0 && (
            <span
              title={`Failover attempts: ${message.failoverHistory.map((f) => `${f.model} (${f.reason})`).join(" → ")}`}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--status-amber-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--status-amber)]"
            >
              <Zap className="h-2.5 w-2.5" strokeWidth={1.75} />
              Failover ({message.failoverHistory.length})
            </span>
          )}
          {message.status === "aborted" && (
            <span className="rounded-full bg-[var(--bg-surface-3)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
              Stopped
            </span>
          )}
        </div>

        {/* DeepSeek-style collapsible DeepThink trace */}
        {(message.reasoningContent || isThinkingActive) && (
          <DeepThinkAccordion
            reasoning={message.reasoningContent ?? ""}
            isStreaming={isStreaming}
            isThinkingActive={isThinkingActive}
            durationMs={message.reasoningDurationMs}
            thoughtTokens={message.usage?.thoughtTokens}
            thinkingEffort={message.thinkingEffort}
            autoExpand={settings.autoExpandThinking}
            keepAllExpanded={settings.keepAllThinkingExpanded}
          />
        )}

        {/* Error state */}
        {message.status === "error" && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--status-crimson)]/30 bg-[var(--status-crimson-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
          >
            <span>{message.errorMessage ?? "Failed to generate response."}</span>
            <button
              type="button"
              onClick={() => onRegenerate(message.id)}
              className="shrink-0 rounded-lg border border-[var(--status-crimson)]/40 px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--status-crimson)]/20"
            >
              Retry
            </button>
          </div>
        )}

        {/* Main Markdown answer */}
        {message.content ? (
          <MarkdownRenderer
            content={message.content}
            isStreaming={isStreaming}
            onOpenInCanvas={(lang, code) => void handleOpenInlineCodeInCanvas(lang, code)}
          />
        ) : isStreaming ? (
          <div className="text-shimmer py-1 text-sm font-medium">
            {isThinkingActive ? "Reasoning through steps..." : "Generating response..."}
          </div>
        ) : null}

        {/* Inline Live Artifact Cards */}
        {linkedArtifacts.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {linkedArtifacts.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => openArtifact(art.id, "preview")}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 px-3 py-2 text-left transition hover:bg-[var(--accent-soft)]"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-base)] text-[var(--accent-fg)]">
                  <Layers className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{art.title}</div>
                  <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                    {art.kind} • v{art.activeVersion} • Open in Canvas
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Perplexity-style Google Search Grounding Sources */}
        {message.grounding && (
          <GroundingSourcesBar
            grounding={message.grounding}
            highlightedSourceId={highlightedSourceId}
            onHoverSource={setHighlightedSourceId}
          />
        )}

        {/* Usage / TTFT / TPS metadata & reading time */}
        {!isStreaming && (message.usage || showReadingFooter) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
            {message.usage?.ttftMs !== undefined && (
              <span>TTFT {formatDurationMs(message.usage.ttftMs)}</span>
            )}
            {message.usage?.tokensPerSecond !== undefined && (
              <span>{message.usage.tokensPerSecond} tok/s</span>
            )}
            {message.usage?.totalTokens ? (
              <span>{message.usage.totalTokens.toLocaleString()} tok</span>
            ) : null}
            {showReadingFooter && <span>{estimateReadingTime(message.content)}</span>}
          </div>
        )}

        {/* Action Toolbar */}
        {!isStreaming && (
          <div className="mt-2 flex flex-wrap items-center gap-0.5 text-[var(--text-muted)]">
            {siblingInfo.total > 1 && (
              <BranchSwitcher
                current={siblingInfo.currentIndex}
                total={siblingInfo.total}
                onPrev={() =>
                  void switchBranch(chatId, siblingInfo.parentId, siblingInfo.currentIndex - 1)
                }
                onNext={() =>
                  void switchBranch(chatId, siblingInfo.parentId, siblingInfo.currentIndex + 1)
                }
              />
            )}

            <ActionBtn label="Copy response" onClick={() => void handleCopy()}>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--status-emerald)]" strokeWidth={1.75} />
              ) : (
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </ActionBtn>
            <ActionBtn label={isSpeaking ? "Stop reading" : "Read aloud"} onClick={onSpeak}>
              {isSpeaking ? (
                <Square className="h-3 w-3 text-[var(--accent-base)]" strokeWidth={2} />
              ) : (
                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </ActionBtn>
            <ActionBtn label="Regenerate response" onClick={() => onRegenerate(message.id)}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            </ActionBtn>
            {message.status === "aborted" && (
              <button
                type="button"
                onClick={() => onContinue(message.id)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)]"
              >
                <Play className="h-3 w-3" strokeWidth={1.75} /> Continue
              </button>
            )}
            <ActionBtn
              label={message.isBookmarked ? "Remove bookmark" : "Bookmark message"}
              onClick={() => void toggleBookmark(chatId, message.id)}
              active={Boolean(message.isBookmarked)}
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} />
            </ActionBtn>
            <ActionBtn
              label="Helpful"
              onClick={() => {
                void setFeedback(chatId, message.id, { rating: "up", updatedAt: Date.now() });
                toast.success("Feedback saved locally.");
              }}
              active={message.feedback?.rating === "up"}
            >
              <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            </ActionBtn>
            <ActionBtn
              label="Needs improvement"
              onClick={() => {
                void setFeedback(chatId, message.id, { rating: "down", updatedAt: Date.now() });
                toast.info("Feedback saved locally.");
              }}
              active={message.feedback?.rating === "down"}
            >
              <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            </ActionBtn>
            <ActionBtn label="Delete response" onClick={() => void handleDelete()}>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </ActionBtn>
          </div>
        )}

        {/* Contextual Follow-up Chips */}
        {!isStreaming && message.followUps && message.followUps.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {message.followUps.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => onSendFollowUp(chip)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 py-1 text-xs text-[var(--text-secondary)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
              >
                {chip}
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
});

function ActionBtn({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "touch-target inline-flex h-7 w-7 items-center justify-center rounded-md transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
        active && "bg-[var(--accent-soft)] text-[var(--accent-base)]",
      )}
    >
      {children}
    </button>
  );
}

function BranchSwitcher({
  current,
  total,
  onPrev,
  onNext,
}: {
  current: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="mr-1 inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-1 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
      <button
        type="button"
        disabled={current === 0}
        onClick={onPrev}
        aria-label="Previous branch"
        className="disabled:opacity-30"
      >
        <ChevronLeft className="h-3 w-3" strokeWidth={2} />
      </button>
      <span>
        {current + 1}/{total}
      </span>
      <button
        type="button"
        disabled={current >= total - 1}
        onClick={onNext}
        aria-label="Next branch"
        className="disabled:opacity-30"
      >
        <ChevronRight className="h-3 w-3" strokeWidth={2} />
      </button>
    </div>
  );
}
