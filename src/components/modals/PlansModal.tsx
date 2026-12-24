"use client";

import { useState } from "react";
import { Check, ExternalLink, KeyRound, PackagePlus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { NEXUS_PLANS } from "@/config/plans";
import { PRO_STUDIO_PERSONAS, PRO_STUDIO_PROMPTS } from "@/config/pro-pack";
import { cn } from "@/lib/utils/tokens";
import { useChatStore } from "@/stores/chat-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

export function PlansModal() {
  const closeModal = useUiStore((s) => s.closeModal);
  const openModal = useUiStore((s) => s.openModal);
  const serverKeyConfigured = useSettingsStore((s) => s.serverKeyConfigured);
  const billingNote = useSettingsStore((s) => s.billingNote);
  const powerCheckoutUrl = useSettingsStore((s) => s.powerCheckoutUrl);
  const commercialCheckoutUrl = useSettingsStore((s) => s.commercialCheckoutUrl);
  const supportEmail = useSettingsStore((s) => s.supportEmail);
  const licenseVerifierReady = useSettingsStore((s) => s.licenseVerifierReady);
  const studioLicense = useSettingsStore((s) => s.studioLicense);
  const verifyingLicense = useSettingsStore((s) => s.verifyingLicense);
  const activateStudioLicense = useSettingsStore((s) => s.activateStudioLicense);
  const clearStudioLicense = useSettingsStore((s) => s.clearStudioLicense);

  const savePersona = useChatStore((s) => s.savePersona);
  const savePrompt = useChatStore((s) => s.savePrompt);

  const [licenseInput, setLicenseInput] = useState("");
  const [installingPack, setInstallingPack] = useState(false);

  const handleActivate = async () => {
    const res = await activateStudioLicense(licenseInput);
    if (res.ok) {
      setLicenseInput("");
      toast.success(`Studio ${res.tier?.toUpperCase()} license verified and unlocked!`);
    } else {
      toast.error(res.error ?? "License activation failed.");
    }
  };

  const handleInstallProPack = async () => {
    if (!studioLicense) return;
    setInstallingPack(true);
    try {
      for (const persona of PRO_STUDIO_PERSONAS) {
        await savePersona({ ...persona, updatedAt: Date.now() });
      }
      for (const tpl of PRO_STUDIO_PROMPTS) {
        await savePrompt({ ...tpl, updatedAt: Date.now() });
      }
      toast.success("Installed 3 specialist Gems + 6 RFC/PR/SQL prompts into your local Vault!");
    } catch {
      toast.error("Failed to install Pro Studio Pack.");
    } finally {
      setInstallingPack(false);
    }
  };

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
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Free Forever • Minimal One-Time Studio Packs • Direct Google Upgrades
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Core AI stays ₹0 forever. Optional one-time Studio packs (₹99 / ₹499) go directly to the developer (~98% margin, zero subscription). Heavy API quotas are billed directly by Google.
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
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {NEXUS_PLANS.map((plan) => {
              const isFree = plan.id === "free-byok";
              const isPower = plan.id === "studio-power";
              const isCommercial = plan.id === "studio-commercial";
              const checkoutUrl = isPower
                ? powerCheckoutUrl
                : isCommercial
                  ? commercialCheckoutUrl
                  : null;
              const unlockedThis =
                (isPower && Boolean(studioLicense)) ||
                (isCommercial && studioLicense?.tier === "commercial");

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
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {plan.name}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                            {plan.priceDisplay}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {plan.cadence}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          {plan.payerLabel}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 font-mono text-[9px]",
                          isFree || unlockedThis
                            ? "bg-[var(--status-emerald-soft)] text-[var(--status-emerald)]"
                            : plan.highlighted
                              ? "bg-[var(--accent-soft)] text-[var(--accent-base)]"
                              : "bg-[var(--bg-surface-3)] text-[var(--text-secondary)]",
                        )}
                      >
                        {unlockedThis ? "Unlocked" : plan.badge}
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
                    {isFree && (
                      <button
                        type="button"
                        onClick={() => openModal("settings", "api-key")}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
                      >
                        <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {serverKeyConfigured ? "Open API Key Vault" : "Add Free Gemini Key"}
                      </button>
                    )}

                    {(isPower || isCommercial) && unlockedThis && (
                      <button
                        type="button"
                        disabled={installingPack}
                        onClick={() => void handleInstallProPack()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--status-emerald)] px-3 py-2 text-xs font-semibold text-white transition disabled:opacity-60"
                      >
                        <PackagePlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {installingPack ? "Installing..." : "Install 3 Gems + 6 Prompts"}
                      </button>
                    )}

                    {(isPower || isCommercial) && !unlockedThis && checkoutUrl && (
                      <a
                        href={checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-base)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
                      >
                        Buy {plan.priceDisplay} One-Time
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </a>
                    )}

                    {(isPower || isCommercial) && !unlockedThis && !checkoutUrl && (
                      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)]/70 px-2.5 py-2 text-center text-[10px] text-[var(--text-muted)]">
                        Checkout link not set in env yet (see MONETIZATION.md)
                      </div>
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

                    {plan.billingLinks.length > 0 && (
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
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* License Activation Box (Ed25519 Signed Offline-Ready Token) */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">
                Activate Studio License Key (NXPRO....)
              </div>
              {studioLicense ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[var(--status-emerald-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--status-emerald)]">
                    Active: {studioLicense.tier.toUpperCase()} ({studioLicense.email})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearStudioLicense();
                      toast.info("Studio license removed from this browser.");
                    }}
                    className="text-[11px] text-[var(--status-crimson)] hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  Verifier: {licenseVerifierReady ? "Ready (Ed25519)" : "Unconfigured"}
                </span>
              )}
            </div>

            {!studioLicense && (
              <>
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value)}
                    placeholder="Paste your signed NXPRO.<payload>.<signature> key..."
                    className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 font-mono text-[11px] outline-none focus:border-[var(--accent-border)]"
                  />
                  <button
                    type="button"
                    disabled={verifyingLicense || !licenseInput.trim()}
                    onClick={() => void handleActivate()}
                    className="shrink-0 rounded-lg bg-[var(--accent-base)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {verifyingLicense ? "Verifying..." : "Activate License"}
                  </button>
                </div>
                {supportEmail && (
                  <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                    Already paid? Email your receipt to{" "}
                    <a
                      href={`mailto:${supportEmail}?subject=${encodeURIComponent("Nexus AI 3D Studio License Request")}`}
                      className="font-medium text-[var(--accent-base)] underline"
                    >
                      {supportEmail}
                    </a>{" "}
                    to receive your signed NXPRO key.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-emerald)]"
              strokeWidth={1.75}
            />
            <div>
              <strong>Zero-risk, ₹0 fixed cost.</strong> {billingNote}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
