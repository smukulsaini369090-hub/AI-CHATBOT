"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, Check, ChevronRight, Copy } from "lucide-react";
import { cn, copyToClipboard, estimateTokens, formatDurationMs } from "@/lib/utils/tokens";
import type { ThinkingEffort } from "@/types";

interface DeepThinkAccordionProps {
  reasoning: string;
  isStreaming: boolean;
  isThinkingActive: boolean;
  durationMs?: number;
  thoughtTokens?: number;
  thinkingEffort?: ThinkingEffort;
  autoExpand: boolean;
  keepAllExpanded: boolean;
}

export function DeepThinkAccordion({
  reasoning,
  isStreaming,
  isThinkingActive,
  durationMs,
  thoughtTokens,
  thinkingEffort,
  autoExpand,
  keepAllExpanded,
}: DeepThinkAccordionProps) {
  const panelId = useId();
  const [expanded, setExpanded] = useState(() => keepAllExpanded || (isThinkingActive && autoExpand));
  const [elapsedMs, setElapsedMs] = useState(durationMs ?? 0);
  const [copied, setCopied] = useState(false);

  // Live 0.1s elapsed timer while actively thinking
  useEffect(() => {
    if (!isThinkingActive) {
      if (durationMs !== undefined) setElapsedMs(durationMs);
      return;
    }
    const start = Date.now() - (durationMs ?? 0);
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => clearInterval(timer);
  }, [isThinkingActive, durationMs]);

  // Smooth auto-expand during thinking and auto-collapse once final answer starts
  useEffect(() => {
    if (keepAllExpanded) {
      setExpanded(true);
      return;
    }
    if (isThinkingActive && autoExpand) {
      setExpanded(true);
    } else if (!isThinkingActive && isStreaming && autoExpand) {
      setExpanded(false);
    }
  }, [isThinkingActive, isStreaming, autoExpand, keepAllExpanded]);

  if (!reasoning.trim() && !isThinkingActive) return null;

  const displayTokens = thoughtTokens && thoughtTokens > 0 ? thoughtTokens : estimateTokens(reasoning);

  const handleCopy = async (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const ok = await copyToClipboard(reasoning);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-[var(--status-violet)]/25 bg-[var(--status-violet-soft)]/50">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-[var(--status-violet)] transition-transform duration-200",
              expanded && "rotate-90",
            )}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Brain
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-[var(--status-violet)]",
              isThinkingActive && "pulse-dot",
            )}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className={cn("truncate tabular-nums", isThinkingActive && "text-shimmer font-semibold")}>
            {isThinkingActive
              ? `Thinking... ${formatDurationMs(elapsedMs)}`
              : (durationMs ?? elapsedMs) >= 100
                ? `Thought for ${formatDurationMs(durationMs ?? elapsedMs)} • ${displayTokens} tokens`
                : `Thought • ${displayTokens} tokens`}
          </span>
          {thinkingEffort && thinkingEffort !== "off" && (
            <span className="hidden rounded-full border border-[var(--status-violet)]/30 bg-[var(--status-violet-soft)] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--status-violet)] sm:inline-block">
              {thinkingEffort}
            </span>
          )}
        </button>

        {reasoning.trim() && (
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy thought process"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--status-emerald)]" strokeWidth={1.75} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="max-h-72 overflow-y-auto border-t border-[var(--status-violet)]/15 px-3.5 py-2.5">
              <div className="border-l-2 border-[var(--status-violet)]/40 pl-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--text-muted)]">
                {reasoning || "Evaluating premises and edge cases..."}
                {isThinkingActive && <span className="streaming-caret" />}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
