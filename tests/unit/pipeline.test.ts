import { beforeEach, describe, expect, it } from "vitest";
import {
  clearKeyCooldowns,
  getCandidateBackends,
  isKeyModelCoolingDown,
  markKeyCooldown,
  markKeyModelCooldown,
  prioritizeHealthyKeys,
  resolveGeminiApiKeys,
  setKeyBackend,
} from "@/lib/ai/client";
import { buildRotationPlan, classifyGeminiError } from "@/lib/ai/failover";
import { getAllModels } from "@/config/models";
import { normalizeAndRankModels, syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { parseBulkApiKeys } from "@/lib/utils/validators";

describe("Multi-key pool & rotation pipeline", () => {
  beforeEach(() => {
    clearKeyCooldowns();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
  });

  it("parses bulk pasted keys cleanly across newlines, commas, and semicolons", () => {
    const res = parseBulkApiKeys(
      [
        "AQ.sample-one-alpha",
        "legacy-two-beta, AQ.sample-one-alpha; bad",
        "sample.three:gamma",
      ].join("\n"),
    );
    expect(res.valid).toHaveLength(3);
    expect(res.rejectedCount).toBe(1);
    expect(res.valid[0]).toBe("AQ.sample-one-alpha");
  });

  it("resolves deduplicated BYOK + server keys with masked labels only", () => {
    process.env.GEMINI_API_KEYS = "serverKeyA_0123456789abcdef, serverKeyB_0123456789abcdef";
    const headers = new Headers({
      "x-gemini-api-keys": JSON.stringify([
        "AQ.byokKeyOne_0123456789abcdef",
        "serverKeyA_0123456789abcdef",
      ]),
    });
    const pool = resolveGeminiApiKeys(headers);
    expect(pool).toHaveLength(3);
    expect(pool[0]?.source).toBe("byok");
    expect(pool[0]?.label).not.toContain("0123456789abcdef");
    // Duplicate key supplied by BYOK keeps higher-priority BYOK attribution
    expect(pool[1]?.source).toBe("byok");
    expect(pool[1]?.key).toBe("serverKeyA_0123456789abcdef");
    expect(pool[2]?.source).toBe("server");
    expect(pool[2]?.key).toBe("serverKeyB_0123456789abcdef");
  });

  it("tracks per-key and per-(key, model) cooldowns using fingerprints", () => {
    const k1 = "keyAlpha_0123456789abcdef";
    const k2 = "keyBeta_0123456789abcdef";
    const pool = resolveGeminiApiKeys(
      new Headers({ "x-gemini-api-keys": JSON.stringify([k1, k2]) }),
    );

    markKeyModelCooldown(k1, "gemini-2.5-pro", 60_000, "RATE_LIMITED");
    expect(isKeyModelCoolingDown(k1, "gemini-2.5-pro")).toBe(true);
    expect(isKeyModelCoolingDown(k1, "gemini-2.5-flash")).toBe(false);

    const prioritizedForPro = prioritizeHealthyKeys(pool, "gemini-2.5-pro");
    expect(prioritizedForPro[0]?.key).toBe(k2);
    expect(prioritizedForPro[1]?.key).toBe(k1);

    markKeyCooldown(k2, 60_000, "INVALID_API_KEY");
    expect(isKeyModelCoolingDown(k2, "gemini-2.5-flash")).toBe(true);
  });

  it("builds 2D rotation plan staying on flagship model across keys before downgrading", () => {
    const plan = buildRotationPlan(
      ["gemini-2.5-pro", "gemini-2.5-flash"],
      ["key-1", "key-2"],
      true,
    );
    expect(plan).toEqual([
      { model: "gemini-2.5-pro", key: "key-1" },
      { model: "gemini-2.5-pro", key: "key-2" },
      { model: "gemini-2.5-flash", key: "key-1" },
      { model: "gemini-2.5-flash", key: "key-2" },
    ]);

    const noRotate = buildRotationPlan(
      ["gemini-2.5-pro", "gemini-2.5-flash"],
      ["key-1", "key-2"],
      false,
    );
    expect(noRotate).toEqual([
      { model: "gemini-2.5-pro", key: "key-1" },
      { model: "gemini-2.5-flash", key: "key-1" },
    ]);
  });
  it("routes AIza keys strictly to Google AI Studio and never Vertex Express; AQ. keys probe both", () => {
    const aizaKey = "AIza-sample-unit-test-only";
    expect(getCandidateBackends(aizaKey)).toEqual(["gemini"]);

    const aqKey = "AQ.sample-express-unit-test";
    expect(getCandidateBackends(aqKey)).toEqual(["gemini", "vertex-express"]);
    setKeyBackend(aqKey, "vertex-express");
    expect(getCandidateBackends(aqKey)).toEqual(["vertex-express", "gemini"]);

    const apiDisabled = classifyGeminiError(
      new Error('403 {"error":{"message":"Generative Language API has not been used in project"}}'),
    );
    expect(apiDisabled.statusCode).toBe(403);
    expect(apiDisabled.userMessage).toContain("Generative Language API");

    const referrerBlocked = classifyGeminiError(
      new Error('403 {"error":{"message":"Requests from referer blocked API_KEY_HTTP_REFERRER_BLOCKED"}}'),
    );
    expect(referrerBlocked.userMessage).toContain("HTTP referrer restrictions");

    const oauthErr = classifyGeminiError(
      new Error('401 {"error":{"message":"API keys are not supported by this API. Expected OAuth2"}}'),
    );
    expect(oauthErr.userMessage).toContain("Google AI Studio");
    expect(oauthErr.userMessage).not.toContain("Expected OAuth2");
  });

  it("strips .env prefix, quotes, and zero-width chars when pasting keys", () => {
    const parsed = parseBulkApiKeys('\u200BGEMINI_API_KEY="AQ.sample-quoted-alpha"\nexport GEMINI_API_KEYS=\'legacy-quoted-beta\'');
    expect(parsed.valid).toEqual(["AQ.sample-quoted-alpha", "legacy-quoted-beta"]);
    expect(parsed.rejectedCount).toBe(0);
  });
});

describe("Live Gemini model auto-sync & best-model ranker", () => {
  it("excludes non-chat/legacy models and auto-promotes newest flagship generations", () => {
    const ranked = normalizeAndRankModels([
      { name: "models/text-embedding-004", supportedActions: ["embedContent"] },
      { name: "models/imagen-3.0-generate-002", supportedActions: ["predict"] },
      { name: "models/gemini-1.5-pro", supportedActions: ["generateContent"] },
      { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-2.5-flash-lite", displayName: "Gemini 2.5 Flash-Lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-2.5-pro", displayName: "Gemini 2.5 Pro", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-3.5-flash", displayName: "Gemini 3.5 Flash", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-3.5-pro", displayName: "Gemini 3.5 Pro", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedActions: ["generateContent"] },
    ]);

    expect(ranked.models.map((m) => m.id)).not.toContain("text-embedding-004");
    expect(ranked.models.map((m) => m.id)).not.toContain("imagen-3.0-generate-002");
    expect(ranked.models.map((m) => m.id)).not.toContain("gemini-1.5-pro");
    expect(ranked.recommendedDefault).toBe("gemini-3.5-flash");
    expect(ranked.recommendedReasoning).toBe("gemini-3.5-pro");
    expect(ranked.recommendedFast).toBe("gemini-3.5-flash-lite");
    expect(ranked.models[0]?.isDefault).toBe(true);
  });

  it("never fakes a model sync without a real API key and hides dead fallbacks once synced", async () => {
    await expect(syncModelsWithKeyPool([])).rejects.toThrow(/No API key/i);

    const synced = normalizeAndRankModels([
      { name: "models/gemini-3.5-flash", displayName: "Gemini 3.5 Flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedActions: ["generateContent"] },
    ]);
    const list = getAllModels([], synced.models);
    expect(list.map((m) => m.id)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
    expect(list.map((m) => m.id)).not.toContain("gemini-2.5-flash");
  });

  it("unwraps nested SDK JSON error strings cleanly for users", () => {
    const nested = JSON.stringify({
      error: {
        message: JSON.stringify({
          error: {
            code: 404,
            message: "This model models/gemini-2.5-flash-lite is no longer available to new users.",
          },
        }),
      },
    });
    const classified = classifyGeminiError(new Error(nested));
    expect(classified.statusCode).toBe(404);
    expect(classified.userMessage).toContain("no longer available to new users");
    expect(classified.userMessage).not.toContain('{"error"');
  });

  it("prioritizes Google rolling *-latest aliases ahead of older versions", () => {
    const ranked = normalizeAndRankModels([
      { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-flash-latest", supportedActions: ["generateContent"] },
      { name: "models/gemini-flash-lite-latest", supportedActions: ["generateContent"] },
      { name: "models/gemini-pro-latest", supportedActions: ["generateContent"] },
    ]);
    expect(ranked.recommendedDefault).toBe("gemini-flash-latest");
    expect(ranked.recommendedFast).toBe("gemini-flash-lite-latest");
    expect(ranked.recommendedReasoning).toBe("gemini-pro-latest");
  });
});
