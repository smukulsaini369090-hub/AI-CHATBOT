"use client";

import { useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { NEXUS_PLANS } from "@/config/plans";
import { cn } from "@/lib/utils/tokens";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

export function PlansModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const billingMode = useSettingsStore((s) => s.billingMode);
  const billingNote = useSettingsStore((s) => s.billingNote);
  const [currency, setCurrency] = useState<"INR" | "USD">("INR");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nexus AI 3D Plans"
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-sm"
      onClick={closeModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Free Forever (BYOK) &amp; Optional Hosted Plans
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Use every flagship feature free with your own Gemini key, or upgrade when hosted plans are enabled.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCurrency("INR")}
                className={cn(
                  "rounded-md px-2 py-0.5 font-medium transition",
                  currency === "INR"
                    ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                    : "text-[var(--text-muted)]",
                )}
              >
                INR (₹)
              </button>
              <button
                type="button"
                onClick={() => setCurrency("USD")}
                className={cn(
                  "rounded-md px-2 py-0.5 font-medium transition",
                  currency === "USD"
                    ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                    : "text-[var(--text-muted)]",
                )}
              >
                USD ($)
              </button>
            </div>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close plans"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-3)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {NEXUS_PLANS.map((plan) => {
              const price =
                currency === "INR"
                  ? plan.priceInrMonthly === 0
                    ? "₹0"
                    : `₹${plan.priceInrMonthly}`
                  : plan.priceUsdMonthly === 0
                    ? "$0"
                    : `$${plan.priceUsdMonthly}`;

              const isCurrent = plan.id === "free";
              const hostedReady = billingMode === "hosted-plans";

              return (
                <div
                  key={plan.id}
                  className={cn(
                    "flex flex-col justify-between rounded-2xl border p-4",
                    plan.highlighted
                      ? "border-[var(--accent-border)] bg-[var(--accent-soft)]/35"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-1)]",
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {plan.name}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1">
                          <span className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                            {price}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">/ month</span>
                        </div>
                      </div>
                      {plan.badge && (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px]",
                            isCurrent
                              ? "bg-[var(--status-emerald-soft)] text-[var(--status-emerald)]"
                              : "bg-[var(--bg-surface-3)] text-[var(--text-secondary)]",
                          )}
                        >
                          {plan.badge}
                        </span>
                      )}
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

                  <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
                    {isCurrent ? (
                      <button
                        type="button"
                        onClick={() => openModal("settings", "api-key")}
                        className="w-full rounded-lg bg-[var(--accent-base)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
                      >
                        {serverKeyConfigured ? "Open API Key Vault" : "Add Free Gemini Key"}
                      </button>
                    ) : hostedReady ? (
                      <a
                        href={`mailto:support@example.com?subject=${encodeURIComponent(`Nexus AI 3D ${plan.name} Plan`)}`}
                        className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-3 py-2 text-center text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-3)]"
                      >
                        Request {plan.name}
                      </a>
                    ) : (
                      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)]/60 px-3 py-2 text-center text-[11px] font-medium text-[var(--text-muted)]">
                        Billing disabled — Free BYOK active
                      </div>
                    )}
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
              <strong>Zero lock-in guarantee.</strong>{" "}
              {billingNote ||
                "Hosted billing is not enabled on this deployment. Every core feature runs free forever with your own Gemini API key(s), encrypted locally with Web Crypto AES-GCM."}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
