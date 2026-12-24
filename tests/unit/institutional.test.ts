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

  it("defaults billing cleanly to Free BYOK mode with zero fake checkout", () => {
    const def = getBillingStatus();
    expect(def.mode).toBe("byok-free");
    expect(def.hostedPlansEnabled).toBe(false);
    expect(def.provider).toBe("none");

    process.env.NEXUS_BILLING_PROVIDER = "razorpay";
    expect(getBillingStatus().hostedPlansEnabled).toBe(false);

    process.env.RAZORPAY_KEY_ID = "rzp_test_placeholder";
    process.env.RAZORPAY_KEY_SECRET = "sample-not-real-secret";
    expect(getBillingStatus().provider).toBe("razorpay");
    expect(getBillingStatus().hostedPlansEnabled).toBe(true);
  });

  it("keeps Free (BYOK) at ₹0 / $0 with full core capabilities", () => {
    const free = NEXUS_PLANS.find((p) => p.id === "free");
    expect(free?.priceInrMonthly).toBe(0);
    expect(free?.priceUsdMonthly).toBe(0);
    expect(getPlanEntitlements("free").maxByokKeys).toBe(20);
    expect(getPlanEntitlements("pro").cloudSync).toBe(true);
    expect(getPlanEntitlements("team").auditLogExports).toBe(true);
  });
});
