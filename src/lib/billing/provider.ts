export type BillingProvider = "none" | "razorpay" | "stripe";

export interface BillingStatus {
  provider: BillingProvider;
  hostedPlansEnabled: boolean;
  mode: "byok-free" | "hosted-plans";
  currency: "INR" | "USD";
  checkoutNote: string;
}

/**
 * Env-gated payment provider resolver (zero secrets exposed to client).
 * When no merchant keys are configured, Nexus AI 3D runs cleanly in `byok-free`
 * mode at ₹0 developer cost with ZERO fake checkout actions.
 */
export function getBillingStatus(): BillingStatus {
  const configured = (process.env.NEXUS_BILLING_PROVIDER ?? "none").trim().toLowerCase();

  if (
    configured === "razorpay" &&
    Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim())
  ) {
    return {
      provider: "razorpay",
      hostedPlansEnabled: true,
      mode: "hosted-plans",
      currency: "INR",
      checkoutNote: "Secured by Razorpay (UPI / Cards / NetBanking).",
    };
  }

  if (configured === "stripe" && Boolean(process.env.STRIPE_SECRET_KEY?.trim())) {
    return {
      provider: "stripe",
      hostedPlansEnabled: true,
      mode: "hosted-plans",
      currency: "USD",
      checkoutNote: "Secured by Stripe.",
    };
  }

  return {
    provider: "none",
    hostedPlansEnabled: false,
    mode: "byok-free",
    currency: "INR",
    checkoutNote:
      "Hosted billing is not enabled on this deployment. Free (BYOK) gives you full access with your own Gemini API key at ₹0.",
  };
}
