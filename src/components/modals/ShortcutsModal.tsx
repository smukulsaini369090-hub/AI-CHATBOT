"use client";

import { Keyboard, X } from "lucide-react";
import { KEYBOARD_SHORTCUTS } from "@/config/shortcuts";
import { useUiStore } from "@/stores/ui-store";

export function ShortcutsModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const isMac =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.userAgent);

  const categories = Array.from(new Set(KEYBOARD_SHORTCUTS.map((s) => s.category)));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[var(--accent-base)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close shortcuts guide"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          {categories.map((cat) => (
            <div key={cat} className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                {cat}
              </div>
              {KEYBOARD_SHORTCUTS.filter((s) => s.category === cat).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg bg-[var(--bg-surface-1)] px-3 py-2 text-xs"
                >
                  <span className="text-[var(--text-primary)]">{item.label}</span>
                  <div className="flex items-center gap-1">
                    {(isMac ? item.macKeys : item.winKeys).map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
