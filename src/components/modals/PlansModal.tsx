"use client";

import { Check, ExternalLink, KeyRound, ShieldCheck, X } from "lucide-react";
import { NEXUS_PLANS } from "@/config/plans";
import { cn } from "@/lib/utils/tokens";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

export function PlansModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const billingNote = useSettingsStore((s) => s.billingNote);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Free Forever and Direct Provider Upgrades"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Free Forever + Direct Provider Premium Unlocks
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              ₹0 from the developer forever. If you want paid quotas, zero-training privacy terms, or cloud sync, you pay Google / Supabase / Upstash directly — no middleman markup.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close plans"
            className="shrink-0 rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {NEXUS_PLANS.map((plan) => {
              const isFree = plan.id === "free-byok";
              return (
                <div
                  key={plan.id}
                  className={cn(
                    "flex flex-col justify-between rounded-2xl border p-4",
                    plan.highlighted
                      ? "border-[var(--accent-border)] bg-[var(--accent-soft)]/30"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-1)]",
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {plan.name}
                        </div>
                        <div className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                          {plan.priceDisplay}
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          {plan.payerLabel}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px]",
                          isFree
                            ? "bg-[var(--status-emerald-soft)] text-[var(--status-emerald)]"
                            : plan.highlighted
                              ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                              : "bg-[var(--bg-surface-3)] text-[var(--text-secondary)]",
                        )}
                      >
                        {plan.badge}
                      </span>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {plan.tagline}
                    </p>

                    <ul className="space-y-1.5 text-[11px] text-[var(--text-secondary)]">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-emerald)]"
                            strokeWidth={2}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    {plan.id === "free-byok" && (
                      <button
                        type="button"
                        onClick={() => openModal("settings", "api-key")}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
                      >
                        <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {serverKeyConfigured ? "Open API Key Vault" : "Add Free Gemini Key"}
                      </button>
                    )}

                    {plan.id === "google-paid-direct" && (
                      <button
                        type="button"
                        onClick={() => openModal("settings", "api-key")}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--accent-soft)]"
                      >
                        <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Paste Paid Key in Vault
                      </button>
                    )}

                    <div className="space-y-1">
                      {plan.billingLinks.map((link) => (
                        <a
                          key={link.url}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={link.summary}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/80 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        >
                          <span className="truncate">{link.label}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-70" strokeWidth={1.75} />
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-emerald)]"
              strokeWidth={1.75}
            />
            <div>
              <strong>Zero middleman, zero lock-in.</strong>{" "}
              {billingNote ||
                "Nexus AI 3D never holds your money or resells tokens. Every free capability stays free forever, and paid upgrades are billed strictly between you and Google, Supabase, Upstash, or Vercel."}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
