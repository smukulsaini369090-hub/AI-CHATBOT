"use client";

import { useState } from "react";
import { Brain, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { createId, estimateTokens } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useUiStore } from "@/stores/ui-store";
import type { MemoryRecord } from "@/types";

export function MemoryVaultModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const memories = useChatStore((s) => s.memories);
  const saveMemory = useChatStore((s) => s.saveMemory);
  const deleteMemory = useChatStore((s) => s.deleteMemory);

  const [draft, setDraft] = useState("");
  const [category, setCategory] = useState<MemoryRecord["category"]>("preference");

  const activeTokens = memories
    .filter((m) => m.enabled)
    .reduce((sum, m) => sum + estimateTokens(m.content), 0);

  const handleAdd = async () => {
    const clean = draft.trim();
    if (!clean) return;
    await saveMemory({
      id: createId(),
      content: clean,
      category,
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    setDraft("");
    toast.success("Added to local Memory Vault.");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Persistent Memory Vault"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-[var(--status-violet)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Memory Vault</h2>
            <span className="rounded-full bg-[var(--bg-surface-3)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
              ~{activeTokens} tok active
            </span>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close memory vault"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          <p className="text-[var(--text-muted)]">
            Stored strictly on your device in IndexedDB. Only enabled facts are injected into chat context. You can also type <code className="rounded bg-[var(--bg-surface-3)] px-1">/remember ...</code> in the composer.
          </p>

          <div className="flex gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryRecord["category"])}
              aria-label="Memory category"
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-2 outline-none"
            >
              <option value="preference">Preference</option>
              <option value="project">Project</option>
              <option value="context">Context</option>
              <option value="identity">Identity</option>
              <option value="other">Other</option>
            </select>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleAdd()}
              placeholder="e.g. Prefer TypeScript strict mode and Tailwind v4..."
              className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-3 outline-none focus:border-[var(--accent-border)]"
            />
            <button
              type="button"
              onClick={() => void handleAdd()}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--accent-base)] px-3 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>

          {memories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-10 text-center text-[var(--text-muted)]">
              No saved memories yet.
            </div>
          ) : (
            <div className="space-y-2">
              {memories.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3"
                >
                  <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={m.enabled}
                      onChange={() =>
                        void saveMemory({ ...m, enabled: !m.enabled, updatedAt: Date.now() })
                      }
                      className="mt-0.5 accent-[var(--accent-base)]"
                    />
                    <div className="space-y-0.5">
                      <span className={m.enabled ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] line-through"}>
                        {m.content}
                      </span>
                      <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                        {m.category}
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => void deleteMemory(m.id)}
                    aria-label="Delete memory"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-crimson-soft)] hover:text-[var(--status-crimson)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
