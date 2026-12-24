export type PlanTierId = "free" | "pro" | "team";

export interface PlanEntitlements {
  managedApiCredits: boolean;
  cloudSync: boolean;
  distributedPriorityLimits: boolean;
  sharedTeamWorkspaces: boolean;
  auditLogExports: boolean;
  maxByokKeys: number;
  maxRpm: number;
}

export interface PlanDefinition {
  id: PlanTierId;
  name: string;
  tagline: string;
  priceInrMonthly: number;
  priceUsdMonthly: number;
  highlighted?: boolean;
  badge?: string;
  features: readonly string[];
  entitlements: PlanEntitlements;
}

/**
 * Dual-Mode Freemium Catalog:
 * - Developer cost remains ₹0/month: the Free (BYOK) tier runs completely locally
 *   with user-supplied Gemini keys and zero mandatory cloud services.
 * - Hosted Pro / Team tiers unlock managed quota, Cloud Sync, and team collaboration
 *   only when the operator enables Razorpay or Stripe via server env variables.
 */
export const NEXUS_PLANS: readonly PlanDefinition[] = [
  {
    id: "free",
    name: "Free (BYOK)",
    tagline: "Full local-first flagship — free forever with your own Gemini API key(s).",
    priceInrMonthly: 0,
    priceUsdMonthly: 0,
    badge: "Active Forever",
    features: [
      "All active Gemini 4, 3.8 Flash & 3.5 Flash-Lite models",
      "Encrypted multi-key AES-GCM rotation vault (up to 20 keys)",
      "DeepThink reasoning traces + Google Search grounding citations",
      "Sandboxed Live Interactive Artifacts (HTML / React / SVG / Mermaid)",
      "Unlimited local chats, DAG branching, Gems, memories & exports",
      "Offline PWA shell + Voice STT/TTS + PII redaction guard",
    ],
    entitlements: {
      managedApiCredits: false,
      cloudSync: false,
      distributedPriorityLimits: false,
      sharedTeamWorkspaces: false,
      auditLogExports: false,
      maxByokKeys: 20,
      maxRpm: 30,
    },
  },
  {
    id: "pro",
    name: "Pro Hosted",
    tagline: "Zero key setup, encrypted cross-device sync, and higher burst quotas.",
    priceInrMonthly: 499,
    priceUsdMonthly: 9,
    highlighted: true,
    badge: "Optional Upgrade",
    features: [
      "Everything in Free (BYOK), plus zero API-key setup needed",
      "Managed Gemini 4 Hydrogen / Carbon monthly credit pool",
      "Cross-device encrypted Cloud Sync (Supabase Postgres + RLS)",
      "Priority distributed Redis rate limits (120 RPM burst)",
      "Scheduled daily cloud backups & version history recovery",
    ],
    entitlements: {
      managedApiCredits: true,
      cloudSync: true,
      distributedPriorityLimits: true,
      sharedTeamWorkspaces: false,
      auditLogExports: false,
      maxByokKeys: 50,
      maxRpm: 120,
    },
  },
  {
    id: "team",
    name: "Team & Studio",
    tagline: "Shared workspaces, governance, and audit logs for engineering teams.",
    priceInrMonthly: 1499,
    priceUsdMonthly: 24,
    badge: "Institutional",
    features: [
      "Everything in Pro Hosted for every team member",
      "Shared Gems, Prompt Libraries & Project Knowledge folders",
      "Workspace access codes, SSO-ready auth hooks & RBAC",
      "Compliance JSON/CSV audit log exports & SLA priority routing",
      "Dedicated self-hosted Docker / private Vercel deployment support",
    ],
    entitlements: {
      managedApiCredits: true,
      cloudSync: true,
      distributedPriorityLimits: true,
      sharedTeamWorkspaces: true,
      auditLogExports: true,
      maxByokKeys: 100,
      maxRpm: 300,
    },
  },
] as const;

export function getPlanEntitlements(tier: PlanTierId): PlanEntitlements {
  return (NEXUS_PLANS.find((p) => p.id === tier) ?? NEXUS_PLANS[0]!).entitlements;
}
