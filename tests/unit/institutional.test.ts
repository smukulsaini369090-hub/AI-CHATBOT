import { afterEach, describe, expect, it } from "vitest";
import { getPlanEntitlements, NEXUS_PLANS } from "@/config/plans";
import { getBillingStatus } from "@/lib/billing/provider";
import { getCloudSyncConfig, pushCloudSyncBatch } from "@/lib/db/cloud-adapter";
import {
  checkDistributedRateLimit,
  getRateLimitBackend,
  isDistributedRateLimitConfigured,
} from "@/lib/utils/rate-limiter";
import { timingSafeEqualStrings } from "@/lib/ai/client";

describe("Institutional readiness, security & freemium contracts", () => {
  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXUS_BILLING_PROVIDER;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.STRIPE_SECRET_KEY;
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

  it("defaults billing cleanly to direct-provider mode with zero developer fee or fake checkout", () => {
    const def = getBillingStatus();
    expect(def.mode).toBe("direct-provider");
    expect(def.hostedPlansEnabled).toBe(false);
    expect(def.provider).toBe("direct-provider");
    expect(def.developerCostInr).toBe(0);

    process.env.NEXUS_BILLING_PROVIDER = "razorpay";
    expect(getBillingStatus().hostedPlansEnabled).toBe(false);

    process.env.RAZORPAY_KEY_ID = "rzp_test_placeholder";
    process.env.RAZORPAY_KEY_SECRET = "sample-not-real-secret";
    expect(getBillingStatus().provider).toBe("razorpay");
    expect(getBillingStatus().hostedPlansEnabled).toBe(true);
  });

  it("keeps ₹0 developer fee across every tier with direct official provider links", () => {
    expect(NEXUS_PLANS.map((p) => p.id)).toEqual([
      "free-byok",
      "google-paid-direct",
      "cloud-infra-direct",
    ]);
    for (const plan of NEXUS_PLANS) {
      expect(plan.entitlements.developerFeeInr).toBe(0);
      expect(plan.billingLinks.length).toBeGreaterThan(0);
      for (const link of plan.billingLinks) {
        expect(link.url.startsWith("https://")).toBe(true);
      }
    }
    expect(getPlanEntitlements("free-byok").maxByokKeys).toBe(20);
    expect(getPlanEntitlements("google-paid-direct").zeroTrainingGuarantee).toBe(true);
    expect(getPlanEntitlements("cloud-infra-direct").cloudSyncReady).toBe(true);
  });
});
