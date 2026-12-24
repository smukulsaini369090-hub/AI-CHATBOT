"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Globe, Search } from "lucide-react";
import { cn } from "@/lib/utils/tokens";
import { sanitizeUrl } from "@/lib/utils/validators";
import type { GroundingMetadata, GroundingSource } from "@/types";

interface GroundingSourcesBarProps {
  grounding: GroundingMetadata;
  highlightedSourceId?: number | null;
  onHoverSource?: (sourceId: number | null) => void;
}

export function GroundingSourcesBar({
  grounding,
  highlightedSourceId,
  onHoverSource,
}: GroundingSourcesBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (grounding.answeredFromMemory && grounding.sources.length === 0) {
    return (
      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]">
        <Globe className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        Answered from model knowledge (no web query needed)
      </div>
    );
  }

  if (grounding.sources.length === 0 && grounding.queries.length === 0) return null;

  return (
    <div className="mt-3 space-y-2">
      {/* Executed search query pills */}
      {grounding.queries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-cyan)]">
            <Search className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
            Searched:
          </span>
          {grounding.queries.map((q) => (
            <span
              key={q}
              className="rounded-full border border-[var(--status-cyan)]/25 bg-[var(--status-cyan-soft)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
            >
              {q}
            </span>
          ))}
        </div>
      )}

      {/* Horizontal scrollable Perplexity-style Sources Bar */}
      {grounding.sources.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen((p) => !p)}
              aria-expanded={drawerOpen}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--status-cyan)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{grounding.sources.length} sources</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-150",
                  drawerOpen && "rotate-180",
                )}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          </div>

          <div
            className={cn(
              drawerOpen
                ? "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
                : "flex gap-2 overflow-x-auto pb-1",
            )}
          >
            {grounding.sources.map((src) => (
              <SourceCard
                key={src.id}
                source={src}
                compact={!drawerOpen}
                highlighted={highlightedSourceId === src.id}
                onHover={onHoverSource}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SourceCard({
  source,
  compact,
  highlighted,
  onHover,
}: {
  source: GroundingSource;
  compact: boolean;
  highlighted: boolean;
  onHover?: (id: number | null) => void;
}) {
  const safeHref = sanitizeUrl(source.uri);
  if (!safeHref) return null;

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={() => onHover?.(source.id)}
      onMouseLeave={() => onHover?.(null)}
      className={cn(
        "group flex flex-col justify-between gap-1 rounded-xl border bg-[var(--bg-surface-2)] p-2.5 text-left transition duration-150 hover:border-[var(--status-cyan)]/50 hover:bg-[var(--bg-surface-3)]",
        compact ? "min-w-[180px] max-w-[220px] shrink-0" : "w-full",
        highlighted
          ? "border-[var(--status-cyan)] ring-1 ring-[var(--status-cyan)]/40"
          : "border-[var(--border-subtle)]",
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--status-cyan-soft)] font-mono text-[10px] font-semibold text-[var(--status-cyan)]">
            {source.id}
          </span>
          <span className="truncate text-[11px] font-medium text-[var(--text-muted)]">
            {source.domain}
          </span>
        </span>
        <ExternalLink
          className="h-3 w-3 shrink-0 text-[var(--text-muted)] opacity-0 transition group-hover:opacity-100"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </div>
      <div className="line-clamp-2 text-xs font-medium text-[var(--text-primary)]">
        {source.title}
      </div>
      {!compact && source.snippet && (
        <p className="line-clamp-2 text-[11px] text-[var(--text-muted)]">{source.snippet}</p>
      )}
    </a>
  );
}

interface CitationBadgeProps {
  source: GroundingSource;
  onHover?: (id: number | null) => void;
}

export function CitationBadge({ source, onHover }: CitationBadgeProps) {
  const safeHref = sanitizeUrl(source.uri);
  if (!safeHref) return null;

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      title={`${source.domain} — ${source.title}`}
      aria-label={`Source ${source.id}: ${source.title}`}
      onMouseEnter={() => onHover?.(source.id)}
      onMouseLeave={() => onHover?.(null)}
      className="mx-0.5 inline-flex h-[17px] min-w-[17px] -translate-y-0.5 items-center justify-center rounded bg-[var(--status-cyan-soft)] px-1 font-mono text-[10px] font-semibold text-[var(--status-cyan)] no-underline transition hover:bg-[var(--status-cyan)] hover:text-[#05070b]"
    >
      {source.id}
    </a>
  );
}
