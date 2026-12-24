"use client";

import { useEffect, useId, useState } from "react";
import { Check, Code2, Copy, GitFork } from "lucide-react";
import { sanitizeSvgBasic } from "@/lib/utils/security";
import { cn, copyToClipboard } from "@/lib/utils/tokens";
import { resolveEffectiveTheme, useSettingsStore } from "@/stores/settings-store";

interface MermaidBlockProps {
  chart: string;
  isStreaming?: boolean;
  onOpenInCanvas?: (language: string, code: string) => void;
}

export function MermaidBlock({ chart, isStreaming = false, onOpenInCanvas }: MermaidBlockProps) {
  const rawId = useId().replace(/:/g, "");
  const themeSetting = useSettingsStore((s) => s.settings.theme);
  const resolved = resolveEffectiveTheme(themeSetting);

  const [tab, setTab] = useState<"diagram" | "code">("diagram");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isStreaming || !chart.trim()) return;
    let cancelled = false;

    void (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: resolved === "light" ? "default" : "dark",
          securityLevel: "strict",
          fontFamily: "Inter, system-ui, sans-serif",
        });
        const renderId = `nx-mmd-${rawId}-${Math.random().toString(36).slice(2, 7)}`;
        const { svg: rendered } = await mermaid.render(renderId, chart.trim());
        if (!cancelled) {
          setSvg(sanitizeSvgBasic(rendered));
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Diagram syntax incomplete.");
          setSvg(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chart, isStreaming, rawId, resolved]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(chart);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className="my-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)]"
      role="region"
      aria-label="Mermaid diagram"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface-2)] p-0.5">
          <button
            type="button"
            onClick={() => setTab("diagram")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition",
              tab === "diagram"
                ? "bg-[var(--bg-surface-4)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <GitFork className="h-3 w-3" strokeWidth={1.75} />
            Diagram
          </button>
          <button
            type="button"
            onClick={() => setTab("code")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition",
              tab === "code"
                ? "bg-[var(--bg-surface-4)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <Code2 className="h-3 w-3" strokeWidth={1.75} />
            Code
          </button>
        </div>

        <div className="flex items-center gap-1">
          {onOpenInCanvas && (
            <button
              type="button"
              onClick={() => onOpenInCanvas("mermaid", chart)}
              className="rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-base)] transition hover:bg-[var(--accent-base)] hover:text-[var(--accent-fg)]"
            >
              Canvas
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy Mermaid source"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[var(--status-emerald)]" strokeWidth={1.75} />
            ) : (
              <Copy className="h-3 w-3" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {tab === "diagram" && svg && !error ? (
        <div
          className="flex justify-center overflow-x-auto p-4 [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-3.5">
          {tab === "diagram" && isStreaming && (
            <p className="mb-2 text-xs text-[var(--text-muted)]">Rendering diagram once stream completes...</p>
          )}
          {tab === "diagram" && error && !isStreaming && (
            <p className="mb-2 text-xs text-[var(--status-amber)]">Showing source: {error}</p>
          )}
          <pre className="overflow-x-auto font-mono text-[12px] text-[var(--text-secondary)]">
            <code>{chart}</code>
          </pre>
        </div>
      )}
    </div>
  );
}
