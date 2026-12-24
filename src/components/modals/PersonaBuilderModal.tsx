"use client";

import { useState } from "react";
import { Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { CORE_IDENTITY_RULE } from "@/config/constants";
import { DEFAULT_MODEL_ID } from "@/config/models";
import { createId, estimateTokens } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useUiStore } from "@/stores/ui-store";
import type { AccentHue, PersonaRecord, ThinkingEffort } from "@/types";

export function PersonaBuilderModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const customPersonas = useChatStore((s) => s.customPersonas);
  const getAllPersonas = useChatStore((s) => s.getAllPersonas);
  const savePersona = useChatStore((s) => s.savePersona);
  const deletePersona = useChatStore((s) => s.deletePersona);
  const setComposerPersona = useChatStore((s) => s.setComposerPersona);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [emoji, setEmoji] = useState("🧩");
  const [color, setColor] = useState<AccentHue>("indigo");
  const [systemPrompt, setSystemPrompt] = useState(
    `${CORE_IDENTITY_RULE}\nAct as a specialist assistant for...`,
  );
  const [thinking, setThinking] = useState<ThinkingEffort>("auto");
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [temperature, setTemperature] = useState(0.6);

  const handleSave = async () => {
    if (!name.trim() || !systemPrompt.trim()) {
      toast.error("Name and system prompt are required.");
      return;
    }
    const persona: PersonaRecord = {
      id: `custom-${createId()}`,
      name: name.trim(),
      description: description.trim() || "Custom Nexus AI Gem",
      emoji: emoji.trim() || "✨",
      color,
      systemPrompt: systemPrompt.trim(),
      defaultModelId: DEFAULT_MODEL_ID,
      defaultTemperature: temperature,
      defaultTopP: 0.95,
      defaultThinkingEffort: thinking,
      defaultSearchEnabled: searchEnabled,
      starterPrompts: [],
      knowledgeFiles: [],
      isBuiltIn: false,
      isPinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await savePersona(persona);
    setComposerPersona(persona.id);
    setName("");
    setDescription("");
    toast.success(`Gem "${persona.name}" created and selected.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Custom Gems Builder"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Custom Gems & Personas</h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close Gems Builder"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
          {/* Create form */}
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">Create New Gem</div>
            <div className="flex gap-2">
              <input
                value={emoji}
                onChange={(e) => setEmoji(e.target.value.slice(0, 4))}
                aria-label="Gem emoji"
                className="h-9 w-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-center text-base outline-none"
              />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Gem name (e.g. Rust Systems Coach)"
                className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 outline-none focus:border-[var(--accent-border)]"
              />
            </div>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description..."
              className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 outline-none focus:border-[var(--accent-border)]"
            />
            <div>
              <div className="mb-1 flex justify-between text-[11px] text-[var(--text-muted)]">
                <label htmlFor="gem-prompt">System Prompt</label>
                <span className="font-mono">{estimateTokens(systemPrompt)} tok</span>
              </div>
              <textarea
                id="gem-prompt"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                rows={5}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-2.5 font-mono text-[11px] outline-none focus:border-[var(--accent-border)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">Default Thinking</span>
                <select
                  value={thinking}
                  onChange={(e) => setThinking(e.target.value as ThinkingEffort)}
                  className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 outline-none"
                >
                  <option value="off">Off</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="auto">Auto</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">Accent</span>
                <select
                  value={color}
                  onChange={(e) => setColor(e.target.value as AccentHue)}
                  className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 outline-none"
                >
                  <option value="indigo">Indigo</option>
                  <option value="cyan">Cyan</option>
                  <option value="emerald">Emerald</option>
                  <option value="violet">Violet</option>
                  <option value="amber">Amber</option>
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={searchEnabled}
                  onChange={(e) => setSearchEnabled(e.target.checked)}
                  className="accent-[var(--accent-base)]"
                />
                Enable Web Search by default
              </label>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">Temp {temperature} (legacy)</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              aria-label="Default temperature"
              className="w-full accent-[var(--accent-base)]"
            />

            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-base)] py-2 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Save & Activate Gem
            </button>
          </div>

          {/* Existing Gems List */}
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">
              All Gems ({getAllPersonas().length}) • Custom ({customPersonas.length})
            </div>
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {getAllPersonas().map((p) => (
                <div
                  key={p.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setComposerPersona(p.id);
                      closeModal();
                      toast.success(`Active persona: ${p.name}`);
                    }}
                    className="flex-1 text-left"
                  >
                    <div className="font-semibold text-[var(--text-primary)]">
                      {p.emoji} {p.name}
                      {p.isBuiltIn && (
                        <span className="ml-1.5 rounded bg-[var(--bg-surface-3)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">
                          BUILT-IN
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {p.description}
                    </p>
                  </button>
                  {!p.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => void deletePersona(p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-crimson-soft)] hover:text-[var(--status-crimson)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
