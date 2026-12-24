import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { getPlanEntitlements, NEXUS_PLANS } from "@/config/plans";
import { PRO_STUDIO_PERSONAS, PRO_STUDIO_PROMPTS } from "@/config/pro-pack";
import { verifyLicenseToken } from "@/lib/billing/license";
import { getBillingStatus } from "@/lib/billing/provider";
import { getCloudSyncConfig, pushCloudSyncBatch } from "@/lib/db/cloud-adapter";
import { formatTokenAuditCsv, formatWhiteLabelHtml } from "@/lib/db/import-export";
import {
  checkDistributedRateLimit,
  getRateLimitBackend,
  isDistributedRateLimitConfigured,
} from "@/lib/utils/rate-limiter";
import { timingSafeEqualStrings } from "@/lib/ai/client";
import type { ChatRecord, MessageNode } from "@/types";

describe("Institutional readiness, security & hybrid monetization contracts", () => {
  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXUS_LICENSE_PUBLIC_KEY;
    delete process.env.NEXT_PUBLIC_RAZORPAY_LINK_POWER;
    delete process.env.NEXT_PUBLIC_RAZORPAY_LINK_COMMERCIAL;
    delete process.env.NEXUS_RAZORPAY_LINK_POWER;
    delete process.env.NEXUS_RAZORPAY_LINK_COMMERCIAL;
    delete process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
    delete process.env.NEXUS_SUPPORT_EMAIL;
  });

  it("compares passcodes in constant time regardless of length", () => {
    expect(timingSafeEqualStrings("nexus-pass-1", "nexus-pass-1")).toBe(true);
    expect(timingSafeEqualStrings("nexus-pass-1", "nexus-pass-2")).toBe(false);
    expect(timingSafeEqualStrings("short", "much-longer-passcode")).toBe(false);
  });

  it("falls back seamlessly to in-memory rate limiting when Redis env vars are absent", async () => {
    expect(isDistributedRateLimitConfigured()).toBe(false);
    expect(getRateLimitBackend()).toBe("memory");
    const res = await checkDistributedRateLimit("unit-test-ip");
    expect(res.allowed).toBe(true);
    expect(res.limit).toBeGreaterThan(0);
  });

  it("fails closed for Cloud Sync when Supabase env vars are absent", async () => {
    expect(getCloudSyncConfig()).toEqual({ enabled: false, provider: "none" });
    const res = await pushCloudSyncBatch("", { entity: "chats", records: [{ id: "1" }] });
    expect(res.ok).toBe(false);
    expect(res.syncedCount).toBe(0);
  });

  it("resolves env-gated Razorpay payment links with zero developer fixed cost", () => {
    const def = getBillingStatus();
    expect(def.mode).toBe("direct-provider");
    expect(def.hostedPlansEnabled).toBe(false);
    expect(def.developerCostInr).toBe(0);

    process.env.NEXT_PUBLIC_RAZORPAY_LINK_POWER = "javascript:alert(1)";
    expect(getBillingStatus().powerCheckoutUrl).toBeNull();

    process.env.NEXT_PUBLIC_RAZORPAY_LINK_POWER = "https://rzp.io/l/sample-power";
    process.env.NEXT_PUBLIC_RAZORPAY_LINK_COMMERCIAL = "https://rzp.io/l/sample-agency";
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = "owner@example.com";
    const live = getBillingStatus();
    expect(live.provider).toBe("razorpay-links");
    expect(live.hostedPlansEnabled).toBe(true);
    expect(live.powerCheckoutUrl).toBe("https://rzp.io/l/sample-power");
    expect(live.commercialCheckoutUrl).toBe("https://rzp.io/l/sample-agency");
    expect(live.supportEmail).toBe("owner@example.com");

    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = "bad<email>@x.com";
    expect(getBillingStatus().supportEmail).toBeNull();
  });

  it("keeps Free Forever at ₹0 alongside minimal one-time Studio packs", () => {
    expect(NEXUS_PLANS.map((p) => p.id)).toEqual([
      "free-byok",
      "studio-power",
      "studio-commercial",
      "google-paid-direct",
    ]);
    expect(getPlanEntitlements("free-byok").maxByokKeys).toBe(20);
    expect(getPlanEntitlements("studio-power").developerProfit).toBe(true);
    expect(getPlanEntitlements("studio-power").whiteLabelExport).toBe(true);
    expect(getPlanEntitlements("studio-commercial").commercialRights).toBe(true);
    expect(getPlanEntitlements("google-paid-direct").directProviderBilling).toBe(true);
    expect(PRO_STUDIO_PERSONAS).toHaveLength(3);
    expect(PRO_STUDIO_PROMPTS).toHaveLength(6);
  });

  it("verifies authentic Ed25519 NXPRO license tokens and rejects tampered or unconfigured states", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

    const payload = {
      tier: "power",
      email: "buyer@example.com",
      issuedAt: "2026-12-24T16:00:00.000Z",
      licenseId: "lic-unit-001",
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sigB64 = sign(null, Buffer.from(`NXPRO.${payloadB64}`, "utf8"), privPem).toString("base64url");
    const validToken = `NXPRO.${payloadB64}.${sigB64}`;

    // Missing public key fails closed
    expect(verifyLicenseToken(validToken).configured).toBe(false);
    expect(verifyLicenseToken(validToken).valid).toBe(false);

    // Valid signature passes
    const ok = verifyLicenseToken(validToken, pubPem);
    expect(ok.valid).toBe(true);
    expect(ok.payload?.tier).toBe("power");
    expect(ok.payload?.email).toBe("buyer@example.com");

    // Tampered payload upgrading tier to commercial fails verification
    const evilPayloadB64 = Buffer.from(
      JSON.stringify({ ...payload, tier: "commercial" }),
      "utf8",
    ).toString("base64url");
    expect(verifyLicenseToken(`NXPRO.${evilPayloadB64}.${sigB64}`, pubPem).valid).toBe(false);
    expect(verifyLicenseToken("BAD.token", pubPem).valid).toBe(false);
  });

  it("exports watermark-free white-label HTML and formula-safe Token Audit CSV", () => {
    const chat: ChatRecord = {
      id: "c1",
      title: "=CMD|' /C calc'!A0 <script>x</script>",
      folderId: null,
      tags: [],
      personaId: "nexus-ultimate",
      modelId: "gemini-4-hydrogen",
      rootMessageId: "m1",
      messageCount: 1,
      isPinned: false,
      isArchived: false,
      isTemporary: false,
      hasAttachments: false,
      hasArtifacts: false,
      hasGrounding: false,
      hasBookmarkedMessage: false,
      lastMessagePreview: "hi",
      createdAt: 1735000000000,
      updatedAt: 1735000000000,
    };
    const msg: MessageNode = {
      id: "m1",
      chatId: "c1",
      parentId: null,
      childrenIds: [],
      activeChildIndex: 0,
      role: "assistant",
      content: "Clean report body",
      model: "gemini-4-hydrogen",
      usage: { promptTokens: 120, outputTokens: 80, thoughtTokens: 20, totalTokens: 220, ttftMs: 500, tokensPerSecond: 40 },
      status: "complete",
      createdAt: 1735000000000,
      updatedAt: 1735000000000,
    };

    const html = formatWhiteLabelHtml(chat, [msg], { brandName: "Acme Labs", footerNote: "Confidential" });
    expect(html).toContain("Acme Labs");
    expect(html).toContain("Confidential");
    expect(html).not.toContain("Nexus AI");
    expect(html).not.toContain("<script>");

    const csv = formatTokenAuditCsv([chat], { c1: { m1: msg } });
    expect(csv).toContain(`"'=CMD|' /C calc'!A0 <script>x</script>"`);
    expect(csv).toContain('"220"');
  });
});
