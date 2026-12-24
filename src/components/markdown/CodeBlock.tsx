"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Hash,
  Play,
  WrapText,
} from "lucide-react";
import { LIMITS } from "@/config/constants";
import { buildArtifactFilename, inferArtifactKind, isPreviewableKind } from "@/lib/utils/artifacts";
import { cn, copyToClipboard, triggerFileDownload } from "@/lib/utils/tokens";
import { useSettingsStore, resolveEffectiveTheme } from "@/stores/settings-store";

interface CodeBlockProps {
  language: string;
  code: string;
  isStreaming?: boolean;
  onOpenInCanvas?: (language: string, code: string) => void;
}

export function CodeBlock({
  language,
  code,
  isStreaming = false,
  onOpenInCanvas,
}: CodeBlockProps) {
  const themeSetting = useSettingsStore((s) => s.settings.theme);
  const resolvedTheme = resolveEffectiveTheme(themeSetting);
  const isLight = resolvedTheme === "light";

  const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showLines, setShowLines] = useState(false);
  const [wrapText, setWrapText] = useState(false);

  const lines = useMemo(() => code.split("\n"), [code]);
  const isLong = lines.length > LIMITS.LONG_CODE_COLLAPSE_LINES;
  const [collapsed, setCollapsed] = useState(false);

  const lang = (language || "text").toLowerCase().trim();
  const artifactKind = useMemo(() => inferArtifactKind(lang, code), [lang, code]);
  const canPreview = isPreviewableKind(artifactKind) && code.length > 30;

  useEffect(() => {
    if (isStreaming || lang === "text" || lang === "plaintext" || code.length > 60_000) {
      setHighlightedHtml(null);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const shiki = await import("shiki");
        const html = await shiki.codeToHtml(code, {
          lang: normalizeShikiLang(lang),
          theme: isLight ? "github-light" : "github-dark-dimmed",
        });
        if (!cancelled) setHighlightedHtml(html);
      } catch {
        if (!cancelled) setHighlightedHtml(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, isLight, isStreaming, lang]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const filename = buildArtifactFilename(`snippet-${lang}`, lang, artifactKind);
    triggerFileDownload(new Blob([code], { type: "text/plain;charset=utf-8" }), filename);
  };

  return (
    <div
      className="my-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)]"
      role="region"
      aria-label={`${lang} code snippet`}
    >
      {/* Terminal Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-1)]/80 px-3 py-1.5">
        <div className="flex items-center gap-2">
          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((p) => !p)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand code block" : "Collapse code block"}
              className="text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>
          )}
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
            {lang}
          </span>
          <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
            {lines.length}L
          </span>
        </div>

        <div className="flex items-center gap-1">
          {canPreview && onOpenInCanvas && (
            <button
              type="button"
              onClick={() => onOpenInCanvas(lang, code)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-base)] transition hover:bg-[var(--accent-base)] hover:text-[var(--accent-fg)]"
            >
              <Play className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              Canvas
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLines((p) => !p)}
            aria-label="Toggle line numbers"
            aria-pressed={showLines}
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-md transition",
              showLines
                ? "bg-[var(--bg-surface-3)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
            )}
          >
            <Hash className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setWrapText((p) => !p)}
            aria-label="Toggle word wrap"
            aria-pressed={wrapText}
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-md transition",
              wrapText
                ? "bg-[var(--bg-surface-3)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
            )}
          >
            <WrapText className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download code file"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--status-emerald)]" strokeWidth={1.75} />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.75} />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code Body */}
      {!collapsed && (
        <div
          tabIndex={0}
          className={cn(
            "overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed focus-visible:outline-none",
            wrapText ? "whitespace-pre-wrap break-words" : "whitespace-pre",
          )}
        >
          {showLines ? (
            <div className="table w-full border-collapse">
              {lines.map((line, i) => (
                <div key={i} className="table-row">
                  <span className="table-cell select-none pr-4 text-right text-[11px] text-[var(--text-muted)]/60 tabular-nums">
                    {i + 1}
                  </span>
                  <span className="table-cell text-[var(--text-primary)]">{line || " "}</span>
                </div>
              ))}
            </div>
          ) : highlightedHtml ? (
            <div
              className="[&_pre]:!m-0 [&_pre]:!bg-transparent [&_pre]:!p-0"
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          ) : (
            <code className="text-[var(--text-primary)]">{code}</code>
          )}
        </div>
      )}
    </div>
  );
}

function normalizeShikiLang(lang: string): string {
  const aliases: Record<string, string> = {
    js: "javascript",
    ts: "typescript",
    py: "python",
    sh: "bash",
    zsh: "bash",
    ps1: "powershell",
    yml: "yaml",
    md: "markdown",
    htm: "html",
    mmd: "mermaid",
    cs: "csharp",
    kt: "kotlin",
  };
  return aliases[lang] ?? lang;
}
