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
  const innerRef = useRef<HTMLDivElement | null>(null);
  const shouldStickRef = useRef(true);
  const touchStartYRef = useRef<number | null>(null);
  const draggingScrollbarRef = useRef(false);
  const rafScrollRef = useRef<number | null>(null);
  const prevMsgCountRef = useRef(0);
  const prevStreamMsgIdRef = useRef<string | undefined>(undefined);
  const [isPinnedBottom, setIsPinnedBottom] = useState(true);
  const [quoteSelection, setQuoteSelection] = useState<string | null>(null);

  const virtualizer = useVirtualizer({
    count: activePath.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 160,
    overscan: 6,
  });

  const pinScrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    if (smooth) {
      el.scrollTo({ top: maxTop, behavior: "smooth" });
    } else {
      el.scrollTop = maxTop;
    }
  }, []);

  const scheduleStickToBottom = useCallback(() => {
    if (!autoScroll || !shouldStickRef.current) return;
    if (rafScrollRef.current !== null) return;
    rafScrollRef.current = requestAnimationFrame(() => {
      rafScrollRef.current = null;
      if (autoScroll && shouldStickRef.current) {
        pinScrollToBottom(false);
      }
    });
  }, [autoScroll, pinScrollToBottom]);

  const unpinFromBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.scrollHeight - el.clientHeight <= 60) return;
    shouldStickRef.current = false;
    setIsPinnedBottom(false);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;

    // Only scrollbar drags can unpin during scroll events; content growth,
    // pb-36 bottom padding, and virtualizer height clamping NEVER unpin auto-scroll!
    if (draggingScrollbarRef.current && distance > 90) {
      shouldStickRef.current = false;
      setIsPinnedBottom(false);
      return;
    }

    if (distance <= 60) {
      shouldStickRef.current = true;
      setIsPinnedBottom(true);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    shouldStickRef.current = true;
    setIsPinnedBottom(true);
    pinScrollToBottom(!streamStatus);
  }, [pinScrollToBottom, streamStatus]);

  // Global pointerup clears scrollbar drag state cleanly + cancel pending RAF on unmount
  useEffect(() => {
    const onPointerUp = () => {
      draggingScrollbarRef.current = false;
    };
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      if (rafScrollRef.current !== null) {
        cancelAnimationFrame(rafScrollRef.current);
      }
    };
  }, []);

  // Re-pin cleanly when switching chats
  useEffect(() => {
    shouldStickRef.current = true;
    setIsPinnedBottom(true);
    scheduleStickToBottom();
  }, [activeChatId, scheduleStickToBottom]);

  // Re-pin immediately when a new user/assistant message starts streaming
  const lastMsg = activePath[activePath.length - 1];
  const lastContentLen = lastMsg?.content.length ?? 0;
  const lastReasoningLen = lastMsg?.reasoningContent?.length ?? 0;
  const lastStatus = lastMsg?.status;
  const totalVirtualSize = virtualizer.getTotalSize();

  useEffect(() => {
    const newMsgAdded = activePath.length > prevMsgCountRef.current;
    const newStreamStarted =
      Boolean(streamStatus?.messageId) && streamStatus?.messageId !== prevStreamMsgIdRef.current;
    prevMsgCountRef.current = activePath.length;
    prevStreamMsgIdRef.current = streamStatus?.messageId;

    if (newMsgAdded && lastMsg?.role === "user") {
      shouldStickRef.current = true;
      setIsPinnedBottom(true);
    } else if (newStreamStarted) {
      shouldStickRef.current = true;
      setIsPinnedBottom(true);
    }

    scheduleStickToBottom();
  }, [
    activePath.length,
    lastContentLen,
    lastMsg?.role,
    lastReasoningLen,
    lastStatus,
    scheduleStickToBottom,
    streamStatus?.messageId,
    totalVirtualSize,
  ]);

  // ResizeObserver deferred via setTimeout(0) avoids "ResizeObserver loop" warnings
  // while keeping scroll locked AFTER virtualizer/Shiki/Markdown/DeepThink expand.
  useEffect(() => {
    const innerEl = innerRef.current;
    if (!innerEl || typeof ResizeObserver === "undefined") return;
    let pendingTimer: number | null = null;
    const observer = new ResizeObserver(() => {
      if (!autoScroll || !shouldStickRef.current) return;
      if (pendingTimer !== null) return;
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        scheduleStickToBottom();
      }, 0);
    });
    observer.observe(innerEl);
    return () => {
      observer.disconnect();
      if (pendingTimer !== null) window.clearTimeout(pendingTimer);
    };
  }, [autoScroll, scheduleStickToBottom, activePath.length]);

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
      <main id="nexus-main-stream" className="relative flex-1 overflow-y-auto scroll-pb-44">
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
        onWheel={(ev) => {
          // Immediately yield to genuine upward mouse wheel/trackpad scroll
          if (ev.deltaY < -4) unpinFromBottom();
        }}
        onTouchStart={(ev) => {
          touchStartYRef.current = ev.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(ev) => {
          const startY = touchStartYRef.current;
          const currentY = ev.touches[0]?.clientY;
          if (startY !== null && currentY !== undefined && currentY - startY > 12) {
            unpinFromBottom();
          }
        }}
        onTouchEnd={() => {
          touchStartYRef.current = null;
        }}
        onPointerDown={(ev) => {
          const el = scrollRef.current;
          if (!el) return;
          if (ev.clientX >= el.getBoundingClientRect().right - 18) {
            draggingScrollbarRef.current = true;
          }
        }}
        onKeyDown={(ev) => {
          const tag = (ev.target as HTMLElement | null)?.tagName;
          if (tag === "TEXTAREA" || tag === "INPUT") return;
          if (
            ev.key === "ArrowUp" ||
            ev.key === "PageUp" ||
            ev.key === "Home" ||
            (ev.key === " " && ev.shiftKey)
          ) {
            unpinFromBottom();
          }
        }}
        tabIndex={0}
        role="log"
        aria-label="Conversation messages"
        className="flex-1 overflow-y-auto px-3 pt-3 pb-36 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent-border)] md:px-6"
      >
        <div
          ref={innerRef}
          className="relative mx-auto w-full max-w-3xl"
          style={{ height: `${totalVirtualSize}px` }}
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
          {streamStatus && (
            <span
              className="pulse-dot absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--status-emerald)] ring-2 ring-[var(--bg-surface-2)]"
              aria-hidden="true"
            />
          )}
        </button>
      )}
    </main>
  );
}
