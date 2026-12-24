"use client";

import { useMemo, useState } from "react";
import { BookOpen, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { createId } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useUiStore } from "@/stores/ui-store";
import type { PromptTemplateRecord } from "@/types";

export function PromptLibraryModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const getAllPrompts = useChatStore((s) => s.getAllPrompts);
  const savePrompt = useChatStore((s) => s.savePrompt);
  const deletePrompt = useChatStore((s) => s.deletePrompt);
  const setComposerDraft = useChatStore((s) => s.setComposerDraft);
  const incrementPromptUsage = useChatStore((s) => s.incrementPromptUsage);

  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const prompts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return getAllPrompts().filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [getAllPrompts, query]);

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      toast.error("Title and template body are required.");
      return;
    }
    const tpl: PromptTemplateRecord = {
      id: `prompt-${createId()}`,
      title: title.trim(),
      description: content.trim().slice(0, 90),
      category: "custom",
      content: content.trim(),
      tags: ["custom"],
      isFavorite: false,
      isBuiltIn: false,
      usageCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await savePrompt(tpl);
    setTitle("");
    setContent("");
    setCreating(false);
    toast.success("Prompt saved to library.");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Prompt Library"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Prompt Library</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreating((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-base)] px-2.5 py-1 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> New template
            </button>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close prompt library"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 overflow-y-auto p-5 text-xs">
          {creating && (
            <div className="space-y-2 rounded-xl border border-[var(--accent-border)] bg-[var(--bg-surface-1)] p-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Template title..."
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 outline-none"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={4}
                placeholder="Use {{topic}} or {{code}} placeholders..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-2.5 font-mono text-[11px] outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-1"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="rounded-lg bg-[var(--accent-base)] px-3 py-1 font-semibold text-[var(--accent-fg)]"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates or tags..."
              className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] pl-9 pr-3 outline-none focus:border-[var(--accent-border)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {prompts.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[var(--text-primary)]">{p.title}</div>
                    {!p.isBuiltIn && (
                      <button
                        type="button"
                        onClick={() => void deletePrompt(p.id)}
                        aria-label={`Delete ${p.title}`}
                        className="text-[var(--text-muted)] hover:text-[var(--status-crimson)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {p.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setComposerDraft(p.content);
                    void incrementPromptUsage(p.id);
                    closeModal();
                    document.getElementById("nexus-composer-input")?.focus();
                  }}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] py-1.5 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
                >
                  Insert into composer
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
