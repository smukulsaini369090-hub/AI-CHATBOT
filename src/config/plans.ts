export type PlanTierId = "free-byok" | "google-paid-direct" | "cloud-infra-direct";

export interface ProviderBillingLink {
  label: string;
  url: string;
  summary: string;
}

export interface PlanEntitlements {
  developerFeeInr: 0;
  directProviderBilling: boolean;
  highQuotaCarbonNeon: boolean;
  zeroTrainingGuarantee: boolean;
  cloudSyncReady: boolean;
  distributedRateLimits: boolean;
  maxByokKeys: number;
}

export interface PlanDefinition {
  id: PlanTierId;
  name: string;
  payerLabel: string;
  priceDisplay: string;
  tagline: string;
  highlighted?: boolean;
  badge: string;
  features: readonly string[];
  billingLinks: readonly ProviderBillingLink[];
  entitlements: PlanEntitlements;
}

/**
 * Zero-Middleman Dual-Tier Architecture:
 * - Developer cost: strictly ₹0 forever. Every feature Nexus AI 3D can provide
 *   without paying an upstream vendor is 100% unlocked free forever.
 * - Direct-Provider Paid Tiers: Capabilities that inherently require paid API
 *   quotas, privacy SLAs, or cloud databases are unlocked by paying the company
 *   (Google / Supabase / Upstash / Vercel) directly — zero commission, zero
 *   developer middleman billing.
 */
export const NEXUS_PLANS: readonly PlanDefinition[] = [
  {
    id: "free-byok",
    name: "Nexus Free (Forever)",
    payerLabel: "₹0 to developer • ₹0 to Google (Free Tier)",
    priceDisplay: "₹0",
    tagline:
      "Every Nexus AI 3D feature unlocked completely free using Google AI Studio's free-tier API keys.",
    badge: "Unlocked Free",
    features: [
      "Full Next.js workspace, OKLCH themes, Command Palette (Cmd+K) & offline PWA",
      "Active Gemini 4 Hydrogen, 3.8 Flash & 3.5 Flash-Lite (Google free-tier quota)",
      "Encrypted multi-key AES-GCM vault (up to 20 keys) with automatic 429 rotation",
      "DeepThink reasoning traces + Google Search grounding citations",
      "Sandboxed Live Interactive Artifacts (HTML / React / SVG / Mermaid / CSV)",
      "Unlimited local chats, DAG branching, Gems, Memory Vault, Voice STT/TTS & exports",
      "Pre-flight PII redaction guard + strict zero-tracker local-first privacy",
    ],
    billingLinks: [
      {
        label: "Get Free Gemini API Key",
        url: "https://aistudio.google.com/app/api-keys",
        summary: "Free-tier key directly from Google AI Studio.",
      },
    ],
    entitlements: {
      developerFeeInr: 0,
      directProviderBilling: false,
      highQuotaCarbonNeon: false,
      zeroTrainingGuarantee: false,
      cloudSyncReady: false,
      distributedRateLimits: false,
      maxByokKeys: 20,
    },
  },
  {
    id: "google-paid-direct",
    name: "Google Paid API (Direct)",
    payerLabel: "Pay Google directly • ₹0 to developer",
    priceDisplay: "Pay-as-you-go",
    tagline:
      "Unlocks Google's paid-only API guarantees, frontier quotas, and higher rate limits directly on your own Google account.",
    highlighted: true,
    badge: "Pay Google Direct",
    features: [
      "Everything in Nexus Free (zero extra charge from Nexus AI 3D)",
      "High-volume Gemini 4 Carbon & Gemini 4 Neon quotas without free-tier 429 walls",
      "Zero data-training privacy guarantee under Google Paid API terms",
      "Heavy multimodal bursts (large PDFs, audio, multi-image Vision & long context)",
      "High-volume Live Google Search Grounding & Deep Research workflows",
      "Full direct billing visibility, spend caps & invoices inside your Google Cloud console",
    ],
    billingLinks: [
      {
        label: "Enable Billing on Google AI Studio",
        url: "https://aistudio.google.com/app/billing",
        summary: "Upgrade your own API project directly with Google.",
      },
      {
        label: "View Official Gemini Pricing",
        url: "https://ai.google.dev/gemini-api/docs/pricing",
        summary: "Transparent token rates published by Google.",
      },
    ],
    entitlements: {
      developerFeeInr: 0,
      directProviderBilling: true,
      highQuotaCarbonNeon: true,
      zeroTrainingGuarantee: true,
      cloudSyncReady: false,
      distributedRateLimits: false,
      maxByokKeys: 20,
    },
  },
  {
    id: "cloud-infra-direct",
    name: "Own Cloud & Team Infra",
    payerLabel: "Pay vendor directly (free tiers first) • ₹0 to developer",
    priceDisplay: "Free → Usage",
    tagline:
      "Self-host private team instances, encrypted cross-device DB sync, and global Redis rate limits on your own vendor accounts.",
    badge: "Self-Owned",
    features: [
      "Cross-device RLS-isolated PostgreSQL sync using your own Supabase project",
      "Distributed serverless rate limits using your own Upstash Redis REST database",
      "Private passcode-gated or custom-domain hosting on your own Vercel / Docker host",
      "Desktop (Tauri v2) & Mobile (Capacitor) packaging scaffolds ready out-of-the-box",
      "Zero vendor lock-in: full SQL schema, .env.example & JSON/Markdown export included",
    ],
    billingLinks: [
      {
        label: "Supabase Plans (Free + Pro)",
        url: "https://supabase.com/pricing",
        summary: "Optional Postgres sync & Auth backed by supabase/schema.sql.",
      },
      {
        label: "Upstash Redis Pricing",
        url: "https://upstash.com/pricing",
        summary: "Optional distributed rate limiting (500k cmds/mo free).",
      },
      {
        label: "Vercel Hosting Plans",
        url: "https://vercel.com/pricing",
        summary: "Optional private or team deployment hosting.",
      },
    ],
    entitlements: {
      developerFeeInr: 0,
      directProviderBilling: true,
      highQuotaCarbonNeon: true,
      zeroTrainingGuarantee: true,
      cloudSyncReady: true,
      distributedRateLimits: true,
      maxByokKeys: 20,
    },
  },
] as const;

export function getPlanEntitlements(tier: PlanTierId): PlanEntitlements {
  return (NEXUS_PLANS.find((p) => p.id === tier) ?? NEXUS_PLANS[0]!).entitlements;
}
