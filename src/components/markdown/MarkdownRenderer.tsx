"use client";

import { memo, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { CodeBlock } from "@/components/markdown/CodeBlock";
import { MermaidBlock } from "@/components/markdown/MermaidBlock";
import { containsDevanagari, copyToClipboard, triggerFileDownload } from "@/lib/utils/tokens";
import { escapeCsvCell, sanitizeUrl } from "@/lib/utils/validators";

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
  onOpenInCanvas?: (language: string, code: string) => void;
}

/**
 * Normalize LaTeX delimiters (\(...\) -> $...$, \[...\] -> $$...$$) and heal
 * unclosed code fences during streaming so markdown renders without flicker.
 */
function preprocessMarkdown(raw: string, isStreaming: boolean): string {
  let text = raw
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, expr: string) => `\n$$\n${expr.trim()}\n$$\n`)
    .replace(/\\\(([^)]*?)\\\)/g, (_, expr: string) => `$${expr.trim()}$`);

  if (isStreaming) {
    const fences = text.match(/```/g);
    if (fences && fences.length % 2 === 1) {
      text += "\n```";
    }
  }
  return text;
}

function TableWrapper({ children }: { children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);

  const extractTableRows = (el: HTMLElement | null): string[][] => {
    if (!el) return [];
    const rows: string[][] = [];
    el.querySelectorAll("tr").forEach((tr) => {
      const cells: string[] = [];
      tr.querySelectorAll("th, td").forEach((cell) => {
        cells.push((cell.textContent ?? "").trim());
      });
      if (cells.length > 0) rows.push(cells);
    });
    return rows;
  };

  return (
    <div className="group/tbl relative my-4 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)]">
      <div className="flex items-center justify-end gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/70 px-2.5 py-1">
        <button
          type="button"
          onClick={(ev) => {
            const tbl = (ev.currentTarget.closest(".group\\/tbl")?.querySelector("table") ?? null) as HTMLElement | null;
            const rows = extractTableRows(tbl);
            const tsv = rows.map((r) => r.join("\t")).join("\n");
            void copyToClipboard(tsv).then((ok) => {
              if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }
            });
          }}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--status-emerald)]" strokeWidth={1.75} />
              Copied TSV
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" strokeWidth={1.75} />
              TSV
            </>
          )}
        </button>
        <button
          type="button"
          onClick={(ev) => {
            const tbl = (ev.currentTarget.closest(".group\\/tbl")?.querySelector("table") ?? null) as HTMLElement | null;
            const rows = extractTableRows(tbl);
            const csv = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n");
            triggerFileDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), "nexus-table.csv");
          }}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
        >
          <Download className="h-3 w-3" strokeWidth={1.75} />
          CSV
        </button>
      </div>
      <div tabIndex={0} className="overflow-x-auto focus-visible:outline-none">
        <table className="w-full border-collapse text-left text-[13px]">{children}</table>
      </div>
    </div>
  );
}

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  isStreaming = false,
  onOpenInCanvas,
}: MarkdownRendererProps) {
  const processed = useMemo(() => preprocessMarkdown(content, isStreaming), [content, isStreaming]);
  const isHindi = useMemo(() => containsDevanagari(content), [content]);

  return (
    <div
      dir="auto"
      lang={isHindi ? "hi" : undefined}
      className={`nexus-prose ${isStreaming ? "streaming-caret" : ""}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkBreaks]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children }) {
            const match = /language-([a-zA-Z0-9_-]+)/.exec(className ?? "");
            const raw = String(children ?? "").replace(/\n$/, "");
            const isBlock = Boolean(match) || raw.includes("\n");

            if (!isBlock) {
              return <code>{children}</code>;
            }

            const lang = match?.[1] ?? "text";
            if (lang.toLowerCase() === "mermaid") {
              return (
                <MermaidBlock
                  chart={raw}
                  isStreaming={isStreaming}
                  onOpenInCanvas={onOpenInCanvas}
                />
              );
            }

            return (
              <CodeBlock
                language={lang}
                code={raw}
                isStreaming={isStreaming}
                onOpenInCanvas={onOpenInCanvas}
              />
            );
          },
          a({ href, children }) {
            const safe = href ? sanitizeUrl(href) : null;
            if (!safe) return <span>{children}</span>;
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5"
              >
                {children}
                <ExternalLink className="inline h-3 w-3 shrink-0 opacity-70" strokeWidth={1.75} aria-hidden="true" />
              </a>
            );
          },
          table({ children }) {
            return <TableWrapper>{children}</TableWrapper>;
          },
          thead({ children }) {
            return (
              <thead className="sticky top-0 bg-[var(--bg-surface-2)] text-[12px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {children}
              </thead>
            );
          },
          th({ children }) {
            return (
              <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="border-b border-[var(--border-subtle)]/60 px-3 py-2 text-[var(--text-primary)]">
                {children}
              </td>
            );
          },
          tr({ children }) {
            return <tr className="transition hover:bg-[var(--bg-surface-2)]/60">{children}</tr>;
          },
          input({ type, checked }) {
            if (type === "checkbox") {
              return (
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  readOnly
                  className="mr-2 h-3.5 w-3.5 accent-[var(--accent-base)]"
                />
              );
            }
            return null;
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
});
