import { ThinkingLevel } from "@google/genai";
import { beforeEach, describe, expect, it } from "vitest";
import { BUILT_IN_MODELS, getAllModels } from "@/config/models";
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
import {
  buildGenerateConfig,
  buildThinkingConfig,
  isConfigRejectedError,
  isModelDeprecated,
  stripOptionalConfig,
  supportsLegacySamplingParams,
} from "@/lib/ai/model-capabilities";
import { normalizeAndRankModels, syncModelsWithKeyPool } from "@/lib/ai/model-sync";
import { serializeMessagesForGemini } from "@/lib/ai/prompt-compiler";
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

    markKeyModelCooldown(k1, "gemini-4-carbon", 60_000, "RATE_LIMITED");
    expect(isKeyModelCoolingDown(k1, "gemini-4-carbon")).toBe(true);
    expect(isKeyModelCoolingDown(k1, "gemini-4-hydrogen")).toBe(false);

    const prioritizedForCarbon = prioritizeHealthyKeys(pool, "gemini-4-carbon");
    expect(prioritizedForCarbon[0]?.key).toBe(k2);
    expect(prioritizedForCarbon[1]?.key).toBe(k1);

    markKeyCooldown(k2, 60_000, "INVALID_API_KEY");
    expect(isKeyModelCoolingDown(k2, "gemini-4-hydrogen")).toBe(true);
  });

  it("builds 2D rotation plan staying on flagship model across keys before downgrading", () => {
    const plan = buildRotationPlan(
      ["gemini-4-carbon", "gemini-4-hydrogen"],
      ["key-1", "key-2"],
      true,
    );
    expect(plan).toEqual([
      { model: "gemini-4-carbon", key: "key-1" },
      { model: "gemini-4-carbon", key: "key-2" },
      { model: "gemini-4-hydrogen", key: "key-1" },
      { model: "gemini-4-hydrogen", key: "key-2" },
    ]);

    const noRotate = buildRotationPlan(
      ["gemini-4-carbon", "gemini-4-hydrogen"],
      ["key-1", "key-2"],
      false,
    );
    expect(noRotate).toEqual([
      { model: "gemini-4-carbon", key: "key-1" },
      { model: "gemini-4-hydrogen", key: "key-1" },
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
    const parsed = parseBulkApiKeys(
      '\u200BGEMINI_API_KEY="AQ.sample-quoted-alpha"\nexport GEMINI_API_KEYS=\'legacy-quoted-beta\'',
    );
    expect(parsed.valid).toEqual(["AQ.sample-quoted-alpha", "legacy-quoted-beta"]);
    expect(parsed.rejectedCount).toBe(0);
  });
});

describe("Model capabilities & late-2026 breaking-change guards", () => {
  it("permanently marks retired/inactive Gemini models as deprecated while keeping active ones", () => {
    const retired = [
      "gemini-1.5-pro",
      "gemini-2.0-flash",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.5-pro",
      "gemini-3.5-flash",
      "gemini-3.5-pro",
      "gemini-3.7-flash",
      "gemini-4-argon",
      "gemini-4-live",
      "gemini-live-1",
      "gemini-live-duplex-1",
      "gemini-3.8-flash-tts",
      "gemini-nano-banana-2.1",
      "text-embedding-004",
    ];
    for (const id of retired) {
      expect(isModelDeprecated(id), `Expected ${id} to be deprecated`).toBe(true);
    }

    const active = [
      "gemini-4-hydrogen",
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
      "gemini-pro-latest",
    ];
    for (const id of active) {
      expect(isModelDeprecated(id), `Expected ${id} to be active`).toBe(false);
    }

    // Built-in registry itself must contain ZERO deprecated models
    for (const m of BUILT_IN_MODELS) {
      expect(isModelDeprecated(m.id)).toBe(false);
    }
  });

  it("emits ThinkingLevel enums (never thinkingBudget) and never MINIMAL on Gemini 3.8 / 4", () => {
    const h4Off = buildThinkingConfig("gemini-4-hydrogen", "off");
    expect(h4Off?.thinkingLevel).toBe(ThinkingLevel.LOW);
    expect(h4Off?.thinkingBudget).toBeUndefined();
    expect(h4Off?.includeThoughts).toBe(false);

    const f38Off = buildThinkingConfig("gemini-3.8-flash", "off");
    expect(f38Off?.thinkingLevel).toBe(ThinkingLevel.LOW);
    expect(f38Off?.thinkingBudget).toBeUndefined();

    const liteOff = buildThinkingConfig("gemini-3.5-flash-lite", "off");
    expect(liteOff?.thinkingLevel).toBe(ThinkingLevel.MINIMAL);
    expect(liteOff?.thinkingBudget).toBeUndefined();

    const h4Auto = buildThinkingConfig("gemini-4-hydrogen", "auto");
    expect(h4Auto?.thinkingLevel).toBe(ThinkingLevel.LOW);
    expect(h4Auto?.includeThoughts).toBe(true);

    const carbonAuto = buildThinkingConfig("gemini-4-carbon", "auto");
    expect(carbonAuto?.thinkingLevel).toBe(ThinkingLevel.MEDIUM);
    expect(carbonAuto?.includeThoughts).toBe(true);

    const carbonHigh = buildThinkingConfig("gemini-4-carbon", "high");
    expect(carbonHigh?.thinkingLevel).toBe(ThinkingLevel.HIGH);
    expect(carbonHigh?.includeThoughts).toBe(true);
  });

  it("omits deprecated temperature/topP/topK on Gemini 3.5 Flash-Lite, 3.8 Flash, and Gemini 4", () => {
    expect(supportsLegacySamplingParams("gemini-4-hydrogen")).toBe(false);
    expect(supportsLegacySamplingParams("gemini-3.8-flash")).toBe(false);
    expect(supportsLegacySamplingParams("gemini-3.5-flash-lite")).toBe(false);
    expect(supportsLegacySamplingParams("gemini-flash-latest")).toBe(false);

    const cfg = buildGenerateConfig({
      modelId: "gemini-4-hydrogen",
      systemInstruction: "Be concise.",
      temperature: 0.7,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 1024,
      thinkingEffort: "medium",
    });
    expect(cfg.temperature).toBeUndefined();
    expect(cfg.topP).toBeUndefined();
    expect(cfg.topK).toBeUndefined();
    expect(cfg.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.MEDIUM,
      includeThoughts: true,
    });

    const stripped = stripOptionalConfig(cfg);
    expect(stripped.thinkingConfig).toBeUndefined();
    expect(stripped.systemInstruction).toBe("Be concise.");
    expect(isConfigRejectedError(new Error("400 INVALID_ARGUMENT: thinking_budget is not supported"))).toBe(true);
    expect(isConfigRejectedError(new Error("400 INVALID_ARGUMENT: malformed image payload"))).toBe(false);
  });

  it("trims trailing model turns so final Gemini input role is always user", () => {
    const turns = serializeMessagesForGemini([
      { role: "model", text: "Welcome greeting" },
      { role: "user", text: "First question" },
      { role: "model", text: "Draft prefill answer" },
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.role).toBe("user");
  });
});

describe("Live Gemini model auto-sync & best-model ranker", () => {
  it("excludes retired/non-chat models and ranks Gemini 4 + 3.8 + 3.5-flash-lite accurately", () => {
    const ranked = normalizeAndRankModels([
      { name: "models/text-embedding-004", supportedActions: ["embedContent"] },
      { name: "models/imagen-3.0-generate-002", supportedActions: ["predict"] },
      { name: "models/gemini-1.5-pro", supportedActions: ["generateContent"] },
      { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-2.5-flash-lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.7-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-argon", supportedActions: ["generateContent"] },
      { name: "models/gemini-4-live", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-4-neon", displayName: "Gemini 4 Neon", supportedActions: ["generateContent"], thinking: true },
      { name: "models/gemini-4-carbon", displayName: "Gemini 4 Carbon", supportedActions: ["generateContent"], thinking: true },
    ]);

    const ids = ranked.models.map((m) => m.id);
    expect(ids).not.toContain("text-embedding-004");
    expect(ids).not.toContain("gemini-1.5-pro");
    expect(ids).not.toContain("gemini-2.5-flash");
    expect(ids).not.toContain("gemini-2.5-flash-lite");
    expect(ids).not.toContain("gemini-3.5-flash");
    expect(ids).not.toContain("gemini-3.7-flash");
    expect(ids).not.toContain("gemini-4-argon");
    expect(ids).not.toContain("gemini-4-live");
    expect(ranked.recommendedDefault).toBe("gemini-4-hydrogen");
    expect(ranked.recommendedReasoning).toBe("gemini-4-carbon");
    expect(ranked.recommendedFast).toBe("gemini-3.5-flash-lite");
    expect(ranked.models[0]?.isDefault).toBe(true);
  });

  it("never fakes a model sync without a real API key and purges deprecated models from synced lists", async () => {
    await expect(syncModelsWithKeyPool([])).rejects.toThrow(/No API key/i);

    const synced = normalizeAndRankModels([
      { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedActions: ["generateContent"] },
    ]);
    const list = getAllModels([], synced.models);
    expect(list.map((m) => m.id)).toEqual(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
    expect(list.map((m) => m.id)).not.toContain("gemini-2.5-flash");
  });

  it("unwraps nested SDK JSON error strings cleanly for users", () => {
    const nested = JSON.stringify({
      error: {
        message: JSON.stringify({
          error: {
            code: 404,
            message: "This model is no longer available to new users.",
          },
        }),
      },
    });
    const classified = classifyGeminiError(new Error(nested));
    expect(classified.statusCode).toBe(404);
    expect(classified.userMessage).toContain("no longer available to new users");
    expect(classified.userMessage).not.toContain('{"error"');
  });

  it("prioritizes Google rolling *-latest aliases when explicit 4.x models are absent", () => {
    const ranked = normalizeAndRankModels([
      { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-flash-latest", supportedActions: ["generateContent"] },
      { name: "models/gemini-flash-lite-latest", supportedActions: ["generateContent"] },
      { name: "models/gemini-pro-latest", supportedActions: ["generateContent"] },
    ]);
    expect(ranked.models.map((m) => m.id)).not.toContain("gemini-2.5-flash");
    expect(ranked.recommendedDefault).toBe("gemini-flash-latest");
    expect(ranked.recommendedFast).toBe("gemini-flash-lite-latest");
    expect(ranked.recommendedReasoning).toBe("gemini-pro-latest");
  });
});
