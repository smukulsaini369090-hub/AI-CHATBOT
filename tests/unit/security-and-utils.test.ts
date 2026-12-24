import { describe, expect, it } from "vitest";
import { decryptWithKey, encryptWithKey } from "@/lib/crypto/byok-vault";
import { previewImportFile } from "@/lib/db/import-export";
import { buildSandboxSrcDoc, detectArtifactsInMarkdown } from "@/lib/utils/artifacts";
import { detectPii, redactPii } from "@/lib/utils/pii";
import { sanitizeSvgBasic } from "@/lib/utils/security";
import { estimateTokens } from "@/lib/utils/tokens";
import {
  chatApiRequestSchema,
  escapeCsvCell,
  isPlausibleGeminiApiKey,
  sanitizeFilename,
  sanitizeUrl,
} from "@/lib/utils/validators";

describe("Security & validators", () => {
  it("accepts all header-safe Gemini API key formats and rejects whitespace/control chars", () => {
    expect(isPlausibleGeminiApiKey("legacy-style_key-0123456789")).toBe(true);
    expect(isPlausibleGeminiApiKey("AQ.sampleDotFormatKey_0123456789abcdef")).toBe(true);
    expect(isPlausibleGeminiApiKey("custom:token+with/slashes=123456")).toBe(true);
    expect(isPlausibleGeminiApiKey("short")).toBe(false);
    expect(isPlausibleGeminiApiKey("key with spaces 1234567890")).toBe(false);
    expect(isPlausibleGeminiApiKey("bad\r\ninjected-header-12345")).toBe(false);
  });
  it("blocks dangerous URL schemes", () => {
    expect(sanitizeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeUrl("data:text/html,<script>x</script>")).toBeNull();
    expect(sanitizeUrl("https://example.com/docs")).toBe("https://example.com/docs");
  });

  it("sanitizes filenames and escapes CSV formulas", () => {
    expect(sanitizeFilename("../../etc/passwd")).not.toContain("..");
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe(`"'=CMD|' /C calc'!A0"`);
  });

  it("strips scripts and inline handlers from SVG", () => {
    const clean = sanitizeSvgBasic(`<svg onload="alert(1)"><script>evil()</script><circle r="5"/></svg>`);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onload");
    expect(clean).toContain("<circle");
  });

  it("validates chat API payloads strictly with Zod", () => {
    const bad = chatApiRequestSchema.safeParse({
      modelId: "../evil",
      messages: [],
    });
    expect(bad.success).toBe(false);

    const good = chatApiRequestSchema.safeParse({
      modelId: "gemini-4-hydrogen",
      messages: [{ role: "user", text: "Hello" }],
    });
    expect(good.success).toBe(true);
  });
});

describe("BYOK Web Crypto AES-GCM roundtrip", () => {
  it("encrypts and decrypts cleanly", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const secret = "nexus-unit-test-secret-roundtrip-value-001";
    const { iv, cipher } = await encryptWithKey(secret, key);
    const decrypted = await decryptWithKey(cipher, iv, key);
    expect(decrypted).toBe(secret);
  });
});

describe("PII detector & artifact sandbox", () => {
  it("detects and redacts synthetic PAN numbers and emails", () => {
    const sample = "Contact me at dev@example.com with PAN ABCDE1234F";
    const findings = detectPii(sample);
    expect(findings.map((f) => f.type)).toContain("pan");
    expect(findings.map((f) => f.type)).toContain("email");
    const redacted = redactPii(sample).sanitized;
    expect(redacted).toContain("[REDACTED_PAN]");
    expect(redacted).not.toContain("ABCDE1234F");
  });

  it("detects HTML artifacts and builds isolated CSP srcDoc", () => {
    const md =
      "Here is a widget:\n```html\n<div style=\"padding:20px\"><h2>Hello Nexus AI 3D World</h2><p>Interactive sample widget block with styling and structure.</p></div>\n```";
    const arts = detectArtifactsInMarkdown(md);
    expect(arts).toHaveLength(1);
    expect(arts[0]?.kind).toBe("html");

    const srcDoc = buildSandboxSrcDoc({
      kind: "html",
      code: arts[0]!.code,
      theme: "obsidian",
    });
    expect(srcDoc).toContain("Content-Security-Policy");
    expect(srcDoc).toContain("nexus-artifact-sandbox");
  });

  it("estimates higher token density for Devanagari text and previews Markdown import", () => {
    expect(estimateTokens("नमस्ते दुनिया")).toBeGreaterThan(estimateTokens("hello world"));
    const preview = previewImportFile("# Demo\n\n## User\nHi\n\n## Nexus AI\nHello", "demo.md");
    expect(preview.format).toBe("markdown");
    expect(preview.chatCount).toBe(1);
  });
});
