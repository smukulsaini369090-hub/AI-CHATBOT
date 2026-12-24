"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, List, Quote } from "lucide-react";
import { BentoEmptyState } from "@/components/chat/BentoEmptyState";
import { MessageBubble } from "@/components/chat/MessageBubble";
import type { BentoStarter } from "@/config/starters";
import { useVoiceOutput } from "@/hooks/useVoiceOutput";
import { getActivePath, getThreadOutline } from "@/lib/db/dag";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

interface ChatStreamProps {
  onPickStarter: (starter: BentoStarter) => void;
  onEditFork: (messageId: string, newText: string) => void;
  onRegenerate: (messageId: string) => void;
  onContinue: (messageId: string) => void;
  onSendFollowUp: (prompt: string) => void;
}

export function ChatStream({
  onPickStarter,
  onEditFork,
  onRegenerate,
  onContinue,
  onSendFollowUp,
}: ChatStreamProps) {
  const activeChatId = useChatStore((s) => s.activeChatId);
  const chats = useChatStore((s) => s.chats);
  const temporaryChat = useChatStore((s) => s.temporaryChat);
  const messagesById = useChatStore((s) => (activeChatId ? s.messagesByChat[activeChatId] : undefined));
  const streamStatus = useChatStore((s) => (activeChatId ? s.activeStreams[activeChatId] : undefined));

  const autoScroll = useSettingsStore((s) => s.settings.autoScroll);
  const highlightedMessageId = useUiStore((s) => s.highlightedMessageId);
  const flashMessageHighlight = useUiStore((s) => s.flashMessageHighlight);
  const setQuotedContext = useUiStore((s) => s.setQuotedContext);

  const { speakingId, speak } = useVoiceOutput();

  const activeChat = activeChatId
    ? temporaryChat?.id === activeChatId
      ? temporaryChat
      : chats.find((c) => c.id === activeChatId)
    : null;

  const activePath = useMemo(
    () => (activeChat && messagesById ? getActivePath(messagesById, activeChat.rootMessageId) : []),
    [activeChat, messagesById],
  );

  const outline = useMemo(() => getThreadOutline(activePath), [activePath]);
  const [outlineOpen, setOutlineOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isPinnedBottom, setIsPinnedBottom] = useState(true);
  const [quoteSelection, setQuoteSelection] = useState<string | null>(null);

  const virtualizer = useVirtualizer({
    count: activePath.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 160,
    overscan: 6,
  });

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsPinnedBottom(distance < 110);
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setIsPinnedBottom(true);
  }, []);

  // Auto-follow while streaming only when user hasn't scrolled up manually
  const lastContentLen = activePath[activePath.length - 1]?.content.length ?? 0;
  useEffect(() => {
    if (!autoScroll || !isPinnedBottom || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [activePath.length, autoScroll, isPinnedBottom, lastContentLen]);

  // Capture text selection for "Quote follow-up"
  useEffect(() => {
    const onSelectionChange = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (text.length >= 12 && text.length <= 1200 && scrollRef.current?.contains(sel?.anchorNode ?? null)) {
        setQuoteSelection(text);
      } else {
        setQuoteSelection(null);
      }
    };
    document.addEventListener("mouseup", onSelectionChange);
    return () => document.removeEventListener("mouseup", onSelectionChange);
  }, []);

  // Accessible status announcement without token-by-token spam
  const srStatus = streamStatus
    ? `${streamStatus.label} (${streamStatus.activeModel})`
    : "";

  if (!activeChatId || activePath.length === 0) {
    return (
      <main id="nexus-main-stream" className="relative flex-1 overflow-y-auto">
        <BentoEmptyState onPickStarter={onPickStarter} />
      </main>
    );
  }

  return (
    <main
      id="nexus-main-stream"
      className="relative flex flex-1 flex-col overflow-hidden"
    >
      {/* Screen reader polite status announcer */}
      <div className="sr-only" role="status" aria-live="polite">
        {srStatus}
      </div>

      {/* Scrollable Virtualized Message Log */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        role="log"
        aria-label="Conversation messages"
        className="flex-1 overflow-y-auto px-3 pt-3 pb-36 md:px-6"
      >
        <div
          className="relative mx-auto w-full max-w-3xl"
          style={{ height: `${virtualizer.getTotalSize()}px` }}
        >
          {virtualizer.getVirtualItems().map((vRow) => {
            const msg = activePath[vRow.index];
            if (!msg) return null;
            const isThisStreaming =
              Boolean(streamStatus && streamStatus.messageId === msg.id);
            const isThinkingActive =
              isThisStreaming && streamStatus?.phase === "thinking";
            return (
              <div
                key={msg.id}
                data-index={vRow.index}
                ref={virtualizer.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{ transform: `translateY(${vRow.start}px)` }}
              >
                <MessageBubble
                  message={msg}
                  chatId={activeChatId}
                  isStreaming={isThisStreaming}
                  isThinkingActive={isThinkingActive}
                  isHighlighted={highlightedMessageId === msg.id}
                  isSpeaking={speakingId === msg.id}
                  onSpeak={() => speak(msg.id, msg.content)}
                  onEditFork={onEditFork}
                  onRegenerate={onRegenerate}
                  onContinue={onContinue}
                  onSendFollowUp={onSendFollowUp}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Failover / Grounding floating status pill */}
      {streamStatus && streamStatus.phase === "failover" && (
        <div className="pointer-events-none fixed bottom-28 left-1/2 z-[var(--z-sticky)] -translate-x-1/2 rounded-full border border-[var(--status-amber)]/40 bg-[var(--bg-surface-2)]/95 px-3 py-1 text-xs font-medium text-[var(--status-amber)] shadow-[var(--shadow-ambient)] backdrop-blur">
          {streamStatus.label}
        </div>
      )}

      {/* Quote-selection follow-up chip */}
      {quoteSelection && (
        <button
          type="button"
          onClick={() => {
            setQuotedContext(quoteSelection);
            setQuoteSelection(null);
            window.getSelection()?.removeAllRanges();
            document.getElementById("nexus-composer-input")?.focus();
          }}
          className="fixed bottom-32 left-1/2 z-[var(--z-sticky)] inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface-2)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-popover)] transition hover:bg-[var(--accent-soft)]"
        >
          <Quote className="h-3.5 w-3.5 text-[var(--accent-base)]" strokeWidth={1.75} />
          Ask follow-up on quote
        </button>
      )}

      {/* Thread Outline Minimap Button */}
      {outline.length >= 3 && (
        <div className="no-print absolute top-3 right-3 z-[var(--z-sticky)]">
          <button
            type="button"
            onClick={() => setOutlineOpen((p) => !p)}
            aria-label="Conversation outline"
            aria-expanded={outlineOpen}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/85 text-[var(--text-secondary)] backdrop-blur transition hover:text-[var(--text-primary)]"
          >
            <List className="h-4 w-4" strokeWidth={1.75} />
          </button>
          {outlineOpen && (
            <div className="mt-1.5 max-h-64 w-64 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1.5 shadow-[var(--shadow-popover)]">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Thread Outline ({outline.length})
              </div>
              {outline.map((item, idx) => (
                <button
                  key={item.messageId}
                  type="button"
                  onClick={() => {
                    const targetIndex = activePath.findIndex((m) => m.id === item.messageId);
                    if (targetIndex >= 0) {
                      virtualizer.scrollToIndex(targetIndex, { align: "start" });
                      flashMessageHighlight(item.messageId);
                    }
                    setOutlineOpen(false);
                  }}
                  className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
                >
                  <span className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {idx + 1}.
                  </span>
                  <span className="line-clamp-2">{item.preview}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Jump to bottom pill */}
      {!isPinnedBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Jump to latest message"
          className="no-print absolute right-5 bottom-28 z-[var(--z-sticky)] inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface-2)]/95 text-[var(--text-primary)] shadow-[var(--shadow-popover)] backdrop-blur transition hover:bg-[var(--bg-surface-3)]"
        >
          <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
        </button>
      )}
    </main>
  );
}
