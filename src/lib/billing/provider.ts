export type BillingProvider = "direct-provider" | "razorpay" | "stripe";

export interface BillingStatus {
  provider: BillingProvider;
  hostedPlansEnabled: boolean;
  mode: "direct-provider" | "hosted-plans";
  developerCostInr: 0;
  checkoutNote: string;
}

/**
 * Zero-middleman billing resolver (zero secrets exposed to client).
 * Default mode is `direct-provider`: users get every Nexus AI 3D feature free
 * forever (`₹0` to developer) and pay upstream providers (Google / Supabase /
 * Upstash / Vercel) directly only for paid quotas, privacy SLAs, or cloud hosting.
 */
export function getBillingStatus(): BillingStatus {
  const configured = (process.env.NEXUS_BILLING_PROVIDER ?? "direct-provider")
    .trim()
    .toLowerCase();

  if (
    configured === "razorpay" &&
    Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim())
  ) {
    return {
      provider: "razorpay",
      hostedPlansEnabled: true,
      mode: "hosted-plans",
      developerCostInr: 0,
      checkoutNote: "Optional operator-hosted billing enabled via Razorpay.",
    };
  }

  if (configured === "stripe" && Boolean(process.env.STRIPE_SECRET_KEY?.trim())) {
    return {
      provider: "stripe",
      hostedPlansEnabled: true,
      mode: "hosted-plans",
      developerCostInr: 0,
      checkoutNote: "Optional operator-hosted billing enabled via Stripe.",
    };
  }

  return {
    provider: "direct-provider",
    hostedPlansEnabled: false,
    mode: "direct-provider",
    developerCostInr: 0,
    checkoutNote:
      "Nexus AI 3D never acts as a billing middleman. Core features are free forever; paid API quotas and cloud infrastructure are billed directly between you and the provider.",
  };
}
