import { isLicenseVerifierConfigured } from "@/lib/billing/license";

export type BillingProvider = "direct-provider" | "razorpay-links";

export interface BillingStatus {
  provider: BillingProvider;
  hostedPlansEnabled: boolean;
  mode: "direct-provider" | "hosted-plans";
  developerCostInr: 0;
  licenseVerifierReady: boolean;
  powerCheckoutUrl: string | null;
  commercialCheckoutUrl: string | null;
  supportEmail: string | null;
  checkoutNote: string;
}

function safeEmail(raw: string | undefined): string | null {
  const val = raw?.trim();
  if (!val || val.length > 160) return null;
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(val) ? val : null;
}

function safeHttpsUrl(raw: string | undefined): string | null {
  const val = raw?.trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Env-gated Razorpay Payment Link & Ed25519 license status resolver.
 * - Developer fixed hosting cost stays ₹0 forever.
 * - When `NEXUS_RAZORPAY_LINK_POWER` / `NEXUS_RAZORPAY_LINK_COMMERCIAL` are set,
 *   users pay directly via Razorpay (~98% profit margin to the developer).
 * - When unset, zero fake checkout dialogs are shown.
 */
export function getBillingStatus(): BillingStatus {
  const powerCheckoutUrl = safeHttpsUrl(
    process.env.NEXT_PUBLIC_RAZORPAY_LINK_POWER ?? process.env.NEXUS_RAZORPAY_LINK_POWER,
  );
  const commercialCheckoutUrl = safeHttpsUrl(
    process.env.NEXT_PUBLIC_RAZORPAY_LINK_COMMERCIAL ?? process.env.NEXUS_RAZORPAY_LINK_COMMERCIAL,
  );
  const supportEmail = safeEmail(
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? process.env.NEXUS_SUPPORT_EMAIL,
  );
  const licenseVerifierReady = isLicenseVerifierConfigured();
  const hasLinks = Boolean(powerCheckoutUrl || commercialCheckoutUrl);

  return {
    provider: hasLinks ? "razorpay-links" : "direct-provider",
    hostedPlansEnabled: hasLinks,
    mode: hasLinks ? "hosted-plans" : "direct-provider",
    developerCostInr: 0,
    licenseVerifierReady,
    powerCheckoutUrl,
    commercialCheckoutUrl,
    supportEmail,
    checkoutNote: hasLinks
      ? "One-time Studio packs are processed via Razorpay (UPI / Cards). ~98% goes directly to the developer with zero recurring subscription."
      : "Core Nexus AI 3D is free forever. To activate ₹99 / ₹499 checkout links, set NEXT_PUBLIC_RAZORPAY_LINK_POWER, NEXT_PUBLIC_RAZORPAY_LINK_COMMERCIAL, and NEXUS_LICENSE_PUBLIC_KEY in Vercel env.",
  };
}
