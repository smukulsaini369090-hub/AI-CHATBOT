"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  History,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MermaidBlock } from "@/components/markdown/MermaidBlock";
import { downloadArtifactsZip } from "@/lib/db/import-export";
import { buildSandboxSrcDoc, isPreviewableKind } from "@/lib/utils/artifacts";
import { cn, copyToClipboard, triggerFileDownload } from "@/lib/utils/tokens";
import { sanitizeFilename } from "@/lib/utils/validators";
import { useChatStore } from "@/stores/chat-store";
import { resolveEffectiveTheme, useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { ArtifactPreviewViewport, ArtifactRecord } from "@/types";

const EMPTY_ARTIFACTS: ArtifactRecord[] = [];

interface ArtifactSplitPaneProps {
  onFixErrorWithAi: (artifact: ArtifactRecord, errorMessage: string) => void;
}

export function ArtifactSplitPane({ onFixErrorWithAi }: ArtifactSplitPaneProps) {
  const activeChatId = useChatStore((s) => s.activeChatId);
  const chats = useChatStore((s) => s.chats);
  const chatArtifacts = useChatStore((s) =>
    activeChatId ? (s.artifactsByChat[activeChatId] ?? EMPTY_ARTIFACTS) : EMPTY_ARTIFACTS,
  );
  const updateArtifactVersion = useChatStore((s) => s.updateArtifactVersion);
  const setArtifactActiveVersion = useChatStore((s) => s.setArtifactActiveVersion);

  const activeArtifactId = useUiStore((s) => s.activeArtifactId);
  const artifactPaneOpen = useUiStore((s) => s.artifactPaneOpen);
  const artifactPaneWidthPct = useUiStore((s) => s.artifactPaneWidthPct);
  const artifactPaneMode = useUiStore((s) => s.artifactPaneMode);
  const artifactViewport = useUiStore((s) => s.artifactViewport);
  const artifactFullscreen = useUiStore((s) => s.artifactFullscreen);
  const sandboxAllowCdn = useUiStore((s) => s.sandboxAllowCdn);

  const openArtifact = useUiStore((s) => s.openArtifact);
  const closeArtifactPane = useUiStore((s) => s.closeArtifactPane);
  const setArtifactPaneWidthPct = useUiStore((s) => s.setArtifactPaneWidthPct);
  const setArtifactPaneMode = useUiStore((s) => s.setArtifactPaneMode);
  const setArtifactViewport = useUiStore((s) => s.setArtifactViewport);
  const setArtifactFullscreen = useUiStore((s) => s.setArtifactFullscreen);
  const setSandboxAllowCdn = useUiStore((s) => s.setSandboxAllowCdn);

  const themeSetting = useSettingsStore((s) => s.settings.theme);
  const resolvedTheme = resolveEffectiveTheme(themeSetting);

  const activeArtifact =
    chatArtifacts.find((a) => a.id === activeArtifactId) ??
    chatArtifacts[chatArtifacts.length - 1] ??
    null;

  const activeVersionObj = activeArtifact
    ? activeArtifact.versions.find((v) => v.version === activeArtifact.activeVersion) ??
      activeArtifact.versions[activeArtifact.versions.length - 1] ??
      null
    : null;

  const prevVersionObj =
    activeArtifact && activeVersionObj && activeArtifact.versions.length > 1
      ? activeArtifact.versions.find((v) => v.version === activeVersionObj.version - 1) ?? null
      : null;

  const [editorCode, setEditorCode] = useState(activeVersionObj?.code ?? "");
  const [reloadKey, setReloadKey] = useState(0);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [csvFilter, setCsvFilter] = useState("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setEditorCode(activeVersionObj?.code ?? "");
    setRuntimeError(null);
  }, [activeArtifact?.id, activeVersionObj?.version, activeVersionObj?.code]);

  // Listen to isolated sandbox iframe error reports
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        source?: string;
        type?: string;
        payload?: { message?: string };
      } | null;
      if (data?.source === "nexus-artifact-sandbox" && data.type === "error" && data.payload?.message) {
        setRuntimeError(data.payload.message);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const srcDoc = useMemo(() => {
    if (!activeArtifact || !isPreviewableKind(activeArtifact.kind)) return "";
    if (activeArtifact.kind === "mermaid" || activeArtifact.kind === "csv" || activeArtifact.kind === "json" || activeArtifact.kind === "markdown") {
      return "";
    }
    return buildSandboxSrcDoc({
      kind: activeArtifact.kind,
      code: editorCode,
      theme: resolvedTheme,
      allowExternalCdn: sandboxAllowCdn,
    });
  }, [activeArtifact, editorCode, resolvedTheme, sandboxAllowCdn]);

  if (!artifactPaneOpen) return null;

  const handleResizeStart = (ev: React.MouseEvent) => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startPct = artifactPaneWidthPct;
    const totalW = window.innerWidth;
    const onMove = (m: MouseEvent) => {
      const deltaPct = ((startX - m.clientX) / totalW) * 100;
      setArtifactPaneWidthPct(startPct + deltaPct);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleCodeEdit = (nextCode: string) => {
    setEditorCode(nextCode);
    setRuntimeError(null);
    if (!activeArtifact || !activeChatId) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void updateArtifactVersion(activeChatId, activeArtifact.id, nextCode, "user-edit");
    }, 900);
  };

  const handleCopy = async () => {
    if (!editorCode) return;
    const ok = await copyToClipboard(editorCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    if (!activeArtifact) return;
    triggerFileDownload(
      new Blob([editorCode], { type: "text/plain;charset=utf-8" }),
      sanitizeFilename(activeArtifact.filename, "artifact.txt"),
    );
    toast.success(`Downloaded ${activeArtifact.filename}`);
  };

  const handleOpenBlobTab = () => {
    if (!srcDoc) return;
    const blob = new Blob([srcDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const viewportWidthClass: Record<ArtifactPreviewViewport, string> = {
    desktop: "w-full",
    tablet: "w-[768px] max-w-full mx-auto shadow-xl border border-[var(--border-strong)] rounded-lg",
    mobile: "w-[390px] max-w-full mx-auto shadow-xl border border-[var(--border-strong)] rounded-lg",
  };

  const activeChatTitle = chats.find((c) => c.id === activeChatId)?.title ?? "nexus-artifacts";

  return (
    <aside
      aria-label="Live Interactive Artifacts Canvas"
      className={cn(
        "no-print flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface-1)]",
        artifactFullscreen
          ? "fixed inset-0 z-[var(--z-modal)] w-full"
          : "fixed inset-0 z-[var(--z-modal)] w-full lg:relative lg:z-auto lg:h-full lg:w-[var(--pane-w)] lg:shrink-0",
      )}
      style={
        artifactFullscreen
          ? undefined
          : ({ "--pane-w": `${artifactPaneWidthPct}%` } as React.CSSProperties)
      }
    >
      {/* Left drag resize handle (desktop) */}
      {!artifactFullscreen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize artifact canvas"
          onMouseDown={handleResizeStart}
          className="absolute top-0 bottom-0 left-0 z-10 hidden w-1.5 cursor-col-resize bg-transparent transition hover:bg-[var(--accent-base)]/50 lg:block"
        />
      )}

      {/* Top Toolbar */}
      <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent-base)]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          {chatArtifacts.length > 1 ? (
            <select
              value={activeArtifact?.id ?? ""}
              onChange={(e) => openArtifact(e.target.value)}
              aria-label="Select artifact"
              className="max-w-[180px] truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] outline-none"
            >
              {chatArtifacts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.kind})
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {activeArtifact?.title ?? "Live Canvas"}
            </span>
          )}
        </div>

        {/* Mode Switcher: Preview | Code | Split */}
        <div className="flex items-center gap-1">
          {activeArtifact && (
            <div className="flex items-center rounded-lg bg-[var(--bg-surface-2)] p-0.5">
              {(
                [
                  { id: "preview", icon: Eye, label: "Preview" },
                  { id: "code", icon: Code2, label: "Code" },
                  { id: "split", icon: Columns2, label: "Split" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setShowDiff(false);
                    setArtifactPaneMode(m.id);
                  }}
                  aria-label={m.label}
                  aria-pressed={!showDiff && artifactPaneMode === m.id}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition",
                    !showDiff && artifactPaneMode === m.id
                      ? "bg-[var(--bg-surface-4)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <m.icon className="h-3 w-3" strokeWidth={1.75} />
                  <span className="hidden xl:inline">{m.label}</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setArtifactFullscreen(!artifactFullscreen)}
            aria-label={artifactFullscreen ? "Exit fullscreen" : "Fullscreen canvas"}
            className="hidden h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] lg:inline-flex"
          >
            {artifactFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={closeArtifactPane}
            aria-label="Close canvas"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Empty state if toggled open before any artifacts exist */}
      {!activeArtifact ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <Code2 className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.5} />
          <p className="text-sm font-medium text-[var(--text-primary)]">No artifacts in this chat yet</p>
          <p className="max-w-xs text-xs text-[var(--text-muted)]">
            Ask Nexus AI to build an HTML widget, React component, SVG graphic, Mermaid diagram, or CSV table — or click &ldquo;Canvas&rdquo; on any code block.
          </p>
        </div>
      ) : (
        <>
          {/* Secondary Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/50 px-3 py-1.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              {/* Version History */}
              {activeArtifact.versions.length > 0 && activeChatId && (
                <div className="inline-flex items-center gap-1">
                  <History className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.75} />
                  <select
                    value={activeArtifact.activeVersion}
                    onChange={(e) =>
                      void setArtifactActiveVersion(
                        activeChatId,
                        activeArtifact.id,
                        Number.parseInt(e.target.value, 10),
                      )
                    }
                    aria-label="Artifact version history"
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-1.5 py-0.5 font-mono text-[10px] outline-none"
                  >
                    {activeArtifact.versions.map((v) => (
                      <option key={v.version} value={v.version}>
                        v{v.version} ({v.source})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {prevVersionObj && (
                <button
                  type="button"
                  onClick={() => setShowDiff((p) => !p)}
                  className={cn(
                    "rounded px-1.5 py-0.5 font-medium transition",
                    showDiff
                      ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]",
                  )}
                >
                  Diff
                </button>
              )}

              {/* Responsive viewport icons */}
              {artifactPaneMode !== "code" && !showDiff && (
                <div className="hidden items-center gap-0.5 border-l border-[var(--border-subtle)] pl-1.5 sm:flex">
                  {(
                    [
                      { id: "desktop", icon: Monitor },
                      { id: "tablet", icon: Tablet },
                      { id: "mobile", icon: Smartphone },
                    ] as const
                  ).map((vp) => (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => setArtifactViewport(vp.id)}
                      aria-label={`${vp.id} preview width`}
                      className={cn(
                        "rounded p-1 transition",
                        artifactViewport === vp.id
                          ? "bg-[var(--bg-surface-3)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      <vp.icon className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right utilities */}
            <div className="flex items-center gap-1">
              {activeArtifact.kind === "react" && (
                <button
                  type="button"
                  onClick={() => setSandboxAllowCdn(!sandboxAllowCdn)}
                  className={cn(
                    "rounded border px-1.5 py-0.5 font-mono text-[10px] transition",
                    sandboxAllowCdn
                      ? "border-[var(--status-emerald)]/40 text-[var(--status-emerald)]"
                      : "border-[var(--border-subtle)] text-[var(--text-muted)]",
                  )}
                >
                  CDN {sandboxAllowCdn ? "ON" : "OFF"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRuntimeError(null);
                  setReloadKey((k) => k + 1);
                }}
                aria-label="Reload preview"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copy artifact source"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
              >
                {copied ? <Check className="h-3 w-3 text-[var(--status-emerald)]" /> : <Copy className="h-3 w-3" />}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download artifact"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-3 w-3" strokeWidth={1.75} />
              </button>
              {srcDoc && (
                <button
                  type="button"
                  onClick={handleOpenBlobTab}
                  aria-label="Open preview in new tab"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
                >
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
              {chatArtifacts.length > 1 && (
                <button
                  type="button"
                  onClick={() => void downloadArtifactsZip(activeChatTitle, chatArtifacts)}
                  aria-label="Download all artifacts as ZIP"
                  title="Download all artifacts (.zip)"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
                >
                  <Archive className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          {/* Runtime Error Banner with "Fix Error with AI" */}
          {runtimeError && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--status-crimson)]/30 bg-[var(--status-crimson-soft)] px-3 py-2 text-xs text-[var(--text-primary)]">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-crimson)]" />
                <span className="truncate font-mono text-[11px]">{runtimeError}</span>
              </div>
              <button
                type="button"
                onClick={() => onFixErrorWithAi(activeArtifact, runtimeError)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--status-crimson)] px-2 py-1 text-[11px] font-medium text-white hover:opacity-90"
              >
                <Wrench className="h-3 w-3" strokeWidth={1.75} />
                Fix with AI
              </button>
            </div>
          )}

          {/* Body: Diff | Preview | Code | Split */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {showDiff && prevVersionObj ? (
              <DiffViewer oldText={prevVersionObj.code} newText={editorCode} />
            ) : (
              <div
                className={cn(
                  "flex min-h-0 flex-1",
                  artifactPaneMode === "split" ? "flex-col" : "flex-row",
                )}
              >
                {artifactPaneMode !== "code" && (
                  <div
                    className={cn(
                      "min-h-0 flex-1 overflow-auto p-3",
                      activeArtifact.kind === "svg" && "checkerboard",
                    )}
                  >
                    {activeArtifact.kind === "mermaid" ? (
                      <MermaidBlock chart={editorCode} />
                    ) : activeArtifact.kind === "csv" ? (
                      <CsvTablePreview raw={editorCode} filter={csvFilter} onFilter={setCsvFilter} />
                    ) : activeArtifact.kind === "json" ? (
                      <pre className="overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs text-[var(--text-primary)]">
                        {formatPrettyJson(editorCode)}
                      </pre>
                    ) : activeArtifact.kind === "markdown" ? (
                      <div className="nexus-prose max-w-none whitespace-pre-wrap p-2 text-sm">
                        {editorCode}
                      </div>
                    ) : srcDoc ? (
                      <iframe
                        key={`${activeArtifact.id}-${reloadKey}-${sandboxAllowCdn}-${resolvedTheme}`}
                        title={activeArtifact.title}
                        srcDoc={srcDoc}
                        sandbox="allow-scripts allow-forms allow-modals"
                        className={cn("h-full min-h-[320px] border-0 bg-transparent", viewportWidthClass[artifactViewport])}
                      />
                    ) : (
                      <pre className="overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs text-[var(--text-primary)]">
                        {editorCode}
                      </pre>
                    )}
                  </div>
                )}

                {artifactPaneMode !== "preview" && (
                  <div
                    className={cn(
                      "flex min-h-0 flex-1 flex-col bg-[var(--bg-code)]",
                      artifactPaneMode === "split" && "border-t border-[var(--border-subtle)]",
                    )}
                  >
                    <textarea
                      value={editorCode}
                      onChange={(e) => handleCodeEdit(e.target.value)}
                      spellCheck={false}
                      aria-label="Editable artifact code canvas"
                      className="h-full w-full flex-1 resize-none bg-transparent p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sandbox security & line/word count footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-3 py-1 font-mono text-[10px] text-[var(--text-muted)]">
            <span>Isolated sandbox (no cookie/storage access)</span>
            <span>
              {editorCode.split("\n").length} lines • {editorCode.length.toLocaleString()} chars
            </span>
          </div>
        </>
      )}
    </aside>
  );
}

function formatPrettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function CsvTablePreview({
  raw,
  filter,
  onFilter,
}: {
  raw: string;
  filter: string;
  onFilter: (v: string) => void;
}) {
  const rows = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
  const [header = [], ...body] = rows;
  const filtered = filter.trim()
    ? body.filter((r) => r.some((c) => c.toLowerCase().includes(filter.trim().toLowerCase())))
    : body;

  return (
    <div className="space-y-2">
      <input
        type="search"
        value={filter}
        onChange={(e) => onFilter(e.target.value)}
        placeholder="Filter rows..."
        className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 text-xs outline-none focus:border-[var(--accent-border)]"
      />
      <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
            <tr>
              {header.map((col, i) => (
                <th key={i} scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2 font-semibold">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((row, ri) => (
              <tr key={ri} className="hover:bg-[var(--bg-surface-2)]/60">
                {row.map((cell, ci) => (
                  <td key={ci} className="border-b border-[var(--border-subtle)]/50 px-3 py-1.5">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DiffViewer({ oldText, newText }: { oldText: string; newText: string }) {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const max = Math.max(oldLines.length, newLines.length);

  return (
    <div className="flex-1 overflow-auto bg-[var(--bg-code)] p-3 font-mono text-xs leading-relaxed">
      {Array.from({ length: max }, (_, idx) => {
        const a = oldLines[idx];
        const b = newLines[idx];
        if (a === b) {
          return (
            <div key={idx} className="whitespace-pre text-[var(--text-muted)]">
              {"  "}
              {b ?? ""}
            </div>
          );
        }
        return (
          <div key={idx}>
            {a !== undefined && (
              <div className="bg-[var(--status-crimson-soft)] whitespace-pre text-[var(--status-crimson)]">
                {"- "}
                {a}
              </div>
            )}
            {b !== undefined && (
              <div className="bg-[var(--status-emerald-soft)] whitespace-pre text-[var(--status-emerald)]">
                {"+ "}
                {b}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
