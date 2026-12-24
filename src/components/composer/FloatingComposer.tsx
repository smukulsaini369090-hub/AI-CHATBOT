"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ArrowUp,
  Brain,
  ChevronDown,
  FileCode2,
  FileText,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  Quote,
  Sparkles,
  Square,
  Telescope,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { LIMITS, THINKING_BUDGETS } from "@/config/constants";
import { SLASH_COMMANDS } from "@/config/shortcuts";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import { getActivePath } from "@/lib/db/dag";
import { downloadChatMarkdown } from "@/lib/db/import-export";
import { cn, createId, estimateTokens, formatFileSize, formatTokenCount } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { AttachmentMeta, ThinkingEffort } from "@/types";

interface FloatingComposerProps {
  attachments: AttachmentMeta[];
  isProcessingFiles: boolean;
  totalAttachmentTokens: number;
  onAddFiles: (files: FileList | File[]) => Promise<void>;
  onAddPastedText: (text: string) => Promise<void>;
  onRemoveAttachment: (id: string) => void;
  onClearAttachments: () => void;
  onSend: (prompt: string, attachments: AttachmentMeta[]) => Promise<void>;
  onStop: () => void;
  onEditLastUserMessage?: () => void;
}

export function FloatingComposer({
  attachments,
  isProcessingFiles,
  totalAttachmentTokens,
  onAddFiles,
  onAddPastedText,
  onRemoveAttachment,
  onClearAttachments,
  onSend,
  onStop,
  onEditLastUserMessage,
}: FloatingComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const settings = useSettingsStore((s) => s.settings);
  const byokActiveKey = useSettingsStore((s) => s.byokActiveKey);
  const accessCode = useSettingsStore((s) => s.accessCode);
  const isOnline = useUiStore((s) => s.isOnline);
  const quotedContext = useUiStore((s) => s.quotedContext);
  const setQuotedContext = useUiStore((s) => s.setQuotedContext);
  const openModal = useUiStore((s) => s.openModal);

  const activeChatId = useChatStore((s) => s.activeChatId);
  const chats = useChatStore((s) => s.chats);
  const temporaryChat = useChatStore((s) => s.temporaryChat);
  const messagesById = useChatStore((s) => (activeChatId ? s.messagesByChat[activeChatId] : undefined));
  const streamStatus = useChatStore((s) => (activeChatId ? s.activeStreams[activeChatId] : undefined));
  const isGenerating = Boolean(streamStatus);

  const composerDraft = useChatStore((s) => s.composerDraft);
  const setComposerDraft = useChatStore((s) => s.setComposerDraft);
  const composerPersonaId = useChatStore((s) => s.composerPersonaId);
  const setComposerPersona = useChatStore((s) => s.setComposerPersona);
  const composerThinkingEffort = useChatStore((s) => s.composerThinkingEffort);
  const setComposerThinkingEffort = useChatStore((s) => s.setComposerThinkingEffort);
  const composerSearchEnabled = useChatStore((s) => s.composerSearchEnabled);
  const setComposerSearchEnabled = useChatStore((s) => s.setComposerSearchEnabled);
  const composerDeepResearch = useChatStore((s) => s.composerDeepResearch);
  const setComposerDeepResearch = useChatStore((s) => s.setComposerDeepResearch);
  const getAllPersonas = useChatStore((s) => s.getAllPersonas);
  const saveMemory = useChatStore((s) => s.saveMemory);
  const startNewChat = useChatStore((s) => s.startNewChat);
  const setLanguage = useSettingsStore((s) => s.setLanguage);

  const [enhancing, setEnhancing] = useState(false);
  const [preEnhanceDraft, setPreEnhanceDraft] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);

  const allPersonas = getAllPersonas();
  const activePersona = allPersonas.find((p) => p.id === composerPersonaId) ?? allPersonas[0];

  const handleVoiceTranscript = useCallback(
    (text: string, isFinal: boolean) => {
      if (isFinal) {
        const prev = useChatStore.getState().composerDraft;
        setComposerDraft(prev ? `${prev} ${text}` : text);
      }
    },
    [setComposerDraft],
  );

  const voice = useVoiceInput(settings.voiceLang, handleVoiceTranscript);

  // Auto-resize textarea up to 10 rows (~220px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(220, Math.max(40, el.scrollHeight))}px`;
  }, [composerDraft]);

  const showSlashMenu = composerDraft.startsWith("/") && !composerDraft.includes(" ");
  const slashMatches = useMemo(() => {
    if (!showSlashMenu) return [];
    const q = composerDraft.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.command.startsWith(q) || c.label.toLowerCase().includes(q.slice(1)));
  }, [composerDraft, showSlashMenu]);

  const runSlashCommand = async (action: string) => {
    setComposerDraft("");
    switch (action) {
      case "think":
        setComposerThinkingEffort(composerThinkingEffort === "off" ? "medium" : "off");
        toast.info(`DeepThink: ${composerThinkingEffort === "off" ? "Medium" : "Off"}`);
        break;
      case "search":
        setComposerSearchEnabled(!composerSearchEnabled);
        toast.info(`Live Google Search: ${!composerSearchEnabled ? "On" : "Off"}`);
        break;
      case "canvas":
        setComposerDraft("Build an interactive HTML + CSS + JS artifact for: ");
        break;
      case "code":
        setComposerPersona("principal-architect");
        toast.info("Switched to Principal Code Architect.");
        break;
      case "hinglish":
        await setLanguage("hinglish");
        toast.info("Output language: Hinglish.");
        break;
      case "hindi":
        await setLanguage("hindi");
        toast.info("Output language: Hindi (Devanagari).");
        break;
      case "english":
        await setLanguage("english");
        toast.info("Output language: English.");
        break;
      case "remember":
        setComposerDraft("/remember ");
        break;
      case "summarize":
        await onSend("Summarize our conversation so far into clear, actionable bullets.", []);
        break;
      case "prompts":
        openModal("prompt-library");
        break;
      case "export": {
        const chat = activeChatId
          ? temporaryChat?.id === activeChatId
            ? temporaryChat
            : chats.find((c) => c.id === activeChatId)
          : null;
        if (chat) {
          const path = getActivePath(messagesById ?? {}, chat.rootMessageId);
          downloadChatMarkdown(chat, path, { includeReasoning: settings.includeReasoningInExport });
          toast.success("Exported chat to Markdown.");
        }
        break;
      }
      case "clear":
        startNewChat({ temporary: false });
        break;
    }
  };

  const handleSubmit = async () => {
    if (isGenerating) {
      onStop();
      return;
    }

    const trimmed = composerDraft.trim();

    // Handle explicit `/remember <fact>` command locally without calling API
    if (trimmed.startsWith("/remember ")) {
      const fact = trimmed.slice("/remember ".length).trim();
      if (fact) {
        await saveMemory({
          id: createId(),
          content: fact,
          category: "context",
          enabled: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        setComposerDraft("");
        toast.success("Saved to local Memory Vault.");
      }
      return;
    }

    if (!trimmed && attachments.length === 0) return;

    const fullPrompt = quotedContext
      ? `> ${quotedContext.replace(/\n/g, "\n> ")}\n\n${trimmed}`
      : trimmed;

    const outgoingFiles = [...attachments];
    // Per-turn attachment clearing fixes legacy sticky sidebar bug immediately!
    onClearAttachments();
    setPreEnhanceDraft(null);
    await onSend(fullPrompt, outgoingFiles);
  };

  const handleEnhancePrompt = async () => {
    const draft = composerDraft.trim();
    if (draft.length < 3 || enhancing) return;
    setEnhancing(true);
    setPreEnhanceDraft(draft);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (byokActiveKey) headers["x-gemini-api-key"] = byokActiveKey;
      if (accessCode) headers["x-nexus-access-code"] = accessCode;
      const res = await fetch("/api/enhance-prompt", {
        method: "POST",
        headers,
        body: JSON.stringify({ prompt: draft, languageMode: settings.defaultLanguage }),
      });
      const json = (await res.json()) as { enhanced?: string; error?: { message?: string } };
      if (!res.ok || !json.enhanced) {
        throw new Error(json.error?.message ?? "Enhancement failed.");
      }
      setComposerDraft(json.enhanced);
      toast.success("Prompt sharpened. Use Undo to revert.");
    } catch (err) {
      setPreEnhanceDraft(null);
      toast.error(err instanceof Error ? err.message : "Could not enhance prompt.");
    } finally {
      setEnhancing(false);
    }
  };

  const handlePaste = (ev: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = ev.clipboardData?.items;
    if (items) {
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item?.kind === "file") {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        ev.preventDefault();
        void onAddFiles(pastedFiles);
        return;
      }
    }

    const pastedText = ev.clipboardData?.getData("text/plain") ?? "";
    if (pastedText.length > LIMITS.AUTO_PASTE_TO_FILE_CHARS) {
      ev.preventDefault();
      void onAddPastedText(pastedText);
    }
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu && slashMatches.length > 0) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setSlashIndex((i) => (i + 1) % slashMatches.length);
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (ev.key === "Tab" || ev.key === "Enter") {
        ev.preventDefault();
        const pick = slashMatches[slashIndex];
        if (pick) void runSlashCommand(pick.action);
        return;
      }
    }

    if (ev.key === "ArrowUp" && !composerDraft && onEditLastUserMessage) {
      onEditLastUserMessage();
      return;
    }

    if (settings.enterToSend && ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) {
      ev.preventDefault();
      void handleSubmit();
    } else if (!settings.enterToSend && (ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
      ev.preventDefault();
      void handleSubmit();
    }
  };

  const totalTokens = estimateTokens(composerDraft) + totalAttachmentTokens;

  return (
    <div className="no-print pointer-events-none absolute right-0 bottom-0 left-0 z-[var(--z-composer)] bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/92 to-transparent px-3 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
      <div className="pointer-events-auto relative mx-auto w-full max-w-3xl">
        {/* Slash Command Popover */}
        {showSlashMenu && slashMatches.length > 0 && (
          <div
            role="listbox"
            aria-label="Slash commands"
            className="absolute right-0 bottom-full left-0 mb-2 max-h-60 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1.5 shadow-[var(--shadow-popover)]"
          >
            {slashMatches.map((cmd, idx) => (
              <button
                key={cmd.command}
                type="button"
                role="option"
                aria-selected={idx === slashIndex}
                onClick={() => void runSlashCommand(cmd.action)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition",
                  idx === slashIndex
                    ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)]",
                )}
              >
                <span className="font-mono font-semibold text-[var(--accent-base)]">{cmd.command}</span>
                <span className="flex-1 truncate text-[var(--text-muted)]">{cmd.description}</span>
              </button>
            ))}
          </div>
        )}

        <div
          className={cn(
            "composer-dock rounded-2xl p-2 transition",
            isGenerating && "generating-border",
          )}
        >
          {/* Quoted follow-up strip */}
          {quotedContext && (
            <div className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 px-3 py-1.5 text-xs text-[var(--text-secondary)]">
              <div className="flex min-w-0 items-start gap-2">
                <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-base)]" strokeWidth={1.75} />
                <span className="line-clamp-2 italic">{quotedContext}</span>
              </div>
              <button
                type="button"
                onClick={() => setQuotedContext(null)}
                aria-label="Remove quote"
                className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Per-turn Attachment Preview Tray */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2 px-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="group relative inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-1.5 pr-7 text-xs"
                >
                  {att.kind === "image" && att.thumbnailDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={att.thumbnailDataUrl}
                      alt={att.name}
                      className="h-9 w-9 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-surface-2)] text-[var(--accent-base)]">
                      {att.kind === "code" ? (
                        <FileCode2 className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <FileText className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </span>
                  )}
                  <div className="min-w-0 leading-tight">
                    <div className="max-w-[140px] truncate font-medium text-[var(--text-primary)]">
                      {att.name}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      {formatFileSize(att.sizeBytes)} • ~{formatTokenCount(att.estimatedTokens)} tok
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-surface-3)] text-[var(--text-secondary)] hover:bg-[var(--status-crimson)] hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Live Voice Waveform */}
          {voice.isListening && (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--accent-soft)]/50 px-3 py-1.5 text-xs text-[var(--accent-base)]">
              <span className="font-medium">Listening ({settings.voiceLang})...</span>
              <div className="flex h-4 flex-1 items-center gap-1" aria-hidden="true">
                {voice.levels.map((lvl, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-[var(--accent-base)] transition-all duration-75"
                    style={{ height: `${Math.round(lvl * 16)}px` }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={voice.stopListening}
                className="rounded-md bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                Done
              </button>
            </div>
          )}

          {/* Textarea */}
          <textarea
            id="nexus-composer-input"
            ref={textareaRef}
            rows={1}
            value={composerDraft}
            onChange={(e) => setComposerDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={
              !isOnline
                ? "Offline — browse local history freely"
                : "Message Nexus AI 3D..."
            }
            aria-label="Message Nexus AI 3D"
            className="max-h-[220px] min-h-[40px] w-full resize-none bg-transparent px-2.5 py-2 text-[var(--chat-font-size)] leading-relaxed text-[var(--text-primary)] placeholder:truncate placeholder:text-[var(--text-muted)] focus:outline-none"
          />

          {/* Bottom Control Dock */}
          <div className="flex items-center justify-between gap-1.5 px-1 pt-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {/* Attach file button */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void onAddFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingFiles}
                aria-label="Attach images, PDFs, or code files"
                title="Attach files (or drag & drop / Ctrl+V image)"
                className="touch-target inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
              >
                <Paperclip className="h-4 w-4" strokeWidth={1.75} />
              </button>

              {/* DeepThink effort picker */}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="DeepThink reasoning effort"
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition",
                      composerThinkingEffort !== "off"
                        ? "border-[var(--status-violet)]/40 bg-[var(--status-violet-soft)] text-[var(--status-violet)]"
                        : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)]",
                    )}
                  >
                    <Brain className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Think</span>
                    <ChevronDown className="h-3 w-3 opacity-70" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="start"
                    side="top"
                    sideOffset={8}
                    className="z-[var(--z-dropdown)] w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--shadow-popover)]"
                  >
                    {(Object.keys(THINKING_BUDGETS) as ThinkingEffort[]).map((tier) => (
                      <DropdownMenu.Item
                        key={tier}
                        onSelect={() => setComposerThinkingEffort(tier)}
                        className={cn(
                          "flex cursor-pointer flex-col rounded-lg px-2.5 py-1.5 text-left outline-none hover:bg-[var(--bg-surface-3)]",
                          composerThinkingEffort === tier && "bg-[var(--status-violet-soft)]",
                        )}
                      >
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {THINKING_BUDGETS[tier].label}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {THINKING_BUDGETS[tier].description}
                        </span>
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>

              {/* Live Web Search Toggle */}
              <button
                type="button"
                onClick={() => setComposerSearchEnabled(!composerSearchEnabled)}
                disabled={!isOnline}
                aria-pressed={composerSearchEnabled}
                aria-label="Toggle live Google Search grounding"
                title={isOnline ? "Live Google Search (Alt+W)" : "Offline"}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition disabled:opacity-40",
                  composerSearchEnabled
                    ? "border-[var(--status-cyan)]/40 bg-[var(--status-cyan-soft)] text-[var(--status-cyan)]"
                    : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)]",
                )}
              >
                <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Web</span>
              </button>

              {/* Deep Research Mode */}
              <button
                type="button"
                onClick={() => {
                  const next = !composerDeepResearch;
                  setComposerDeepResearch(next);
                  if (next) {
                    setComposerSearchEnabled(true);
                    setComposerThinkingEffort("high");
                  }
                }}
                disabled={!isOnline}
                aria-pressed={composerDeepResearch}
                aria-label="Toggle Deep Research mode"
                title="Deep Research (Web + High Thinking)"
                className={cn(
                  "hidden h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition sm:inline-flex disabled:opacity-40",
                  composerDeepResearch
                    ? "border-[var(--status-emerald)]/40 bg-[var(--status-emerald-soft)] text-[var(--status-emerald)]"
                    : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)]",
                )}
              >
                <Telescope className="h-3.5 w-3.5" strokeWidth={1.75} />
                Research
              </button>

              {/* Persona / Gem Picker */}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Select AI persona"
                    className="hidden h-8 items-center gap-1 rounded-lg border border-transparent px-2 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-3)] md:inline-flex"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-base)]" strokeWidth={1.75} />
                    <span className="max-w-[110px] truncate">{activePersona?.name ?? "Nexus"}</span>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="start"
                    side="top"
                    sideOffset={8}
                    className="z-[var(--z-dropdown)] max-h-72 w-64 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--shadow-popover)]"
                  >
                    {allPersonas.map((p) => (
                      <DropdownMenu.Item
                        key={p.id}
                        onSelect={() => {
                          setComposerPersona(p.id);
                          setComposerThinkingEffort(p.defaultThinkingEffort);
                          setComposerSearchEnabled(p.defaultSearchEnabled);
                        }}
                        className={cn(
                          "flex cursor-pointer flex-col rounded-lg px-2.5 py-1.5 outline-none hover:bg-[var(--bg-surface-3)]",
                          p.id === composerPersonaId && "bg-[var(--accent-soft)]",
                        )}
                      >
                        <span className="text-xs font-semibold text-[var(--text-primary)]">{p.name}</span>
                        <span className="line-clamp-1 text-[11px] text-[var(--text-muted)]">{p.description}</span>
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>

            {/* Right: Token badge, Enhance, Mic, Send/Stop */}
            <div className="flex shrink-0 items-center gap-1">
              {totalTokens > 100 && (
                <span className="hidden font-mono text-[10px] text-[var(--text-muted)] tabular-nums sm:inline">
                  ~{formatTokenCount(totalTokens)} tok
                </span>
              )}

              {preEnhanceDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setComposerDraft(preEnhanceDraft);
                    setPreEnhanceDraft(null);
                  }}
                  aria-label="Undo prompt enhancement"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]"
                >
                  <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}

              {composerDraft.trim().length >= 6 && !isGenerating && (
                <button
                  type="button"
                  onClick={() => void handleEnhancePrompt()}
                  disabled={enhancing}
                  aria-label="Enhance prompt"
                  title="Sharpen prompt with AI"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--accent-base)] transition hover:bg-[var(--accent-soft)] disabled:opacity-40"
                >
                  <Wand2 className={cn("h-3.5 w-3.5", enhancing && "animate-pulse")} strokeWidth={1.75} />
                </button>
              )}

              {voice.isSupported && (
                <button
                  type="button"
                  onClick={voice.toggleListening}
                  aria-label={voice.isListening ? "Stop dictation" : "Start voice dictation"}
                  className={cn(
                    "touch-target inline-flex h-8 w-8 items-center justify-center rounded-lg transition",
                    voice.isListening
                      ? "bg-[var(--status-crimson-soft)] text-[var(--status-crimson)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-3)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {voice.isListening ? (
                    <MicOff className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Mic className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!isGenerating && !composerDraft.trim() && attachments.length === 0}
                aria-label={isGenerating ? "Stop generation" : "Send message"}
                className={cn(
                  "touch-target inline-flex h-8 w-8 items-center justify-center rounded-lg transition active:scale-95",
                  isGenerating
                    ? "bg-[var(--status-crimson)] text-white hover:opacity-90"
                    : composerDraft.trim() || attachments.length > 0
                      ? "bg-[var(--accent-base)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                      : "cursor-not-allowed bg-[var(--bg-surface-3)] text-[var(--text-muted)]",
                )}
              >
                {isGenerating ? (
                  <Square className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
