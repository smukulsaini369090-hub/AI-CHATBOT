export type PlanTierId =
  | "free-byok"
  | "studio-power"
  | "studio-commercial"
  | "google-paid-direct";

export interface ProviderBillingLink {
  label: string;
  url: string;
  summary: string;
}

export interface PlanEntitlements {
  developerProfit: boolean;
  directProviderBilling: boolean;
  whiteLabelExport: boolean;
  tokenAuditCsv: boolean;
  proStudioPack: boolean;
  commercialRights: boolean;
  maxByokKeys: number;
}

export interface PlanDefinition {
  id: PlanTierId;
  name: string;
  payerLabel: string;
  priceDisplay: string;
  cadence: string;
  tagline: string;
  highlighted?: boolean;
  badge: string;
  features: readonly string[];
  billingLinks: readonly ProviderBillingLink[];
  entitlements: PlanEntitlements;
}

/**
 * Hybrid Zero-Cost Revenue Architecture (TypingMind / Obsidian Catalyst Model):
 * 1) Free Forever (`₹0`) — Complete core workspace + BYOK free-tier Gemini keys.
 * 2) Minimal One-Time Studio Add-Ons (`₹99` / `₹499` one-time) — Pure local Pro
 *    utilities (~98% profit margin directly to the developer, ₹0 server cost!).
 * 3) Direct Provider Paid (`Google AI Studio / Supabase / Upstash`) — User pays
 *    the upstream vendor directly for paid quotas, privacy terms, or cloud infra.
 */
export const NEXUS_PLANS: readonly PlanDefinition[] = [
  {
    id: "free-byok",
    name: "Nexus Free",
    payerLabel: "₹0 to developer • Free Gemini key works",
    priceDisplay: "₹0",
    cadence: "forever",
    tagline: "Every core Nexus AI 3D feature unlocked completely free with zero ads or tracking.",
    badge: "Free Forever",
    features: [
      "All active Gemini 4 Hydrogen, 3.8 Flash & 3.5 Flash-Lite models",
      "Encrypted multi-key AES-GCM vault (up to 20 keys) + auto 429 rotation",
      "DeepThink reasoning traces + Google Search grounding citations",
      "Sandboxed Live Artifacts (HTML / React / SVG / Mermaid / CSV)",
      "Unlimited local chats, DAG branching, Gems, Memory, Voice & offline PWA",
      "Standard Markdown, HTML, JSON & workspace backup exports",
    ],
    billingLinks: [
      {
        label: "Get Free Gemini API Key",
        url: "https://aistudio.google.com/app/api-keys",
        summary: "Official free-tier API key from Google AI Studio.",
      },
    ],
    entitlements: {
      developerProfit: false,
      directProviderBilling: false,
      whiteLabelExport: false,
      tokenAuditCsv: false,
      proStudioPack: false,
      commercialRights: false,
      maxByokKeys: 20,
    },
  },
  {
    id: "studio-power",
    name: "Power-User Studio",
    payerLabel: "One-time fee → supports the developer",
    priceDisplay: "₹99",
    cadence: "one-time ($2)",
    tagline: "Lightweight one-time local productivity & reporting pack — zero monthly subscription.",
    highlighted: true,
    badge: "Developer Profit",
    features: [
      "White-label Branded HTML / PDF report export (custom author/brand, watermark removed)",
      "Token-Spend & Audit CSV ledger export (per-turn tokens, TTFT, TPS, failovers)",
      "1-Click Pro Engineering Pack (3 specialist Gems + 6 institutional RFC/PR/SQL prompts)",
      "Signed Ed25519 offline-ready license key tied to your email",
      "Zero recurring fees — pay once, keep your local Studio features forever",
    ],
    billingLinks: [],
    entitlements: {
      developerProfit: true,
      directProviderBilling: false,
      whiteLabelExport: true,
      tokenAuditCsv: true,
      proStudioPack: true,
      commercialRights: false,
      maxByokKeys: 20,
    },
  },
  {
    id: "studio-commercial",
    name: "Commercial / Agency",
    payerLabel: "One-time license → supports the developer",
    priceDisplay: "₹499",
    cadence: "one-time ($9)",
    tagline: "For freelancers, agencies, and teams delivering branded AI research & audits to clients.",
    badge: "Commercial License",
    features: [
      "Everything in Power-User Studio (white-label export, CSV audit, Pro Pack)",
      "Commercial rights for client deliverables & branded client reports",
      "Custom organization header & disclaimer footer on exported HTML/PDF dossiers",
      "Ready-to-deploy Supabase RLS schema + Tauri/Capacitor packaging configs",
    ],
    billingLinks: [],
    entitlements: {
      developerProfit: true,
      directProviderBilling: false,
      whiteLabelExport: true,
      tokenAuditCsv: true,
      proStudioPack: true,
      commercialRights: true,
      maxByokKeys: 20,
    },
  },
  {
    id: "google-paid-direct",
    name: "Google Paid API",
    payerLabel: "Pay Google directly • ₹0 to developer",
    priceDisplay: "Usage",
    cadence: "direct",
    tagline: "Need high Carbon/Neon quotas or zero data-training? Upgrade your own key directly with Google.",
    badge: "Pay Google Direct",
    features: [
      "Higher RPM/TPM limits for Gemini 4 Carbon & Gemini 4 Neon",
      "Zero data-training guarantee under Google Paid API terms",
      "Heavy multimodal PDF/audio bursts & high-volume Live Web Search",
      "Optional self-owned Supabase / Upstash / Vercel cloud scaling",
    ],
    billingLinks: [
      {
        label: "Google AI Studio Billing",
        url: "https://aistudio.google.com/app/billing",
        summary: "Enable paid billing directly on your Google project.",
      },
      {
        label: "Official Gemini Pricing",
        url: "https://ai.google.dev/gemini-api/docs/pricing",
        summary: "Official per-token pricing published by Google.",
      },
    ],
    entitlements: {
      developerProfit: false,
      directProviderBilling: true,
      whiteLabelExport: false,
      tokenAuditCsv: false,
      proStudioPack: false,
      commercialRights: false,
      maxByokKeys: 20,
    },
  },
] as const;

export function getPlanEntitlements(tier: PlanTierId): PlanEntitlements {
  return (NEXUS_PLANS.find((p) => p.id === tier) ?? NEXUS_PLANS[0]!).entitlements;
}
