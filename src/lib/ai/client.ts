import { GoogleGenAI } from "@google/genai";
import { isPlausibleGeminiApiKey } from "@/lib/utils/validators";
import { timingSafeEqualStrings } from "@/lib/utils/security";

export interface ResolvedApiKey {
  key: string;
  source: "byok" | "server";
}

/**
 * Verify optional self-hosted NEXUS_ACCESS_CODE gate when configured on server.
 * Returns true if no passcode is set or if client supplies a matching header.
 */
export function verifyAccessPasscode(headers: Headers): boolean {
  const configured = process.env.NEXUS_ACCESS_CODE?.trim();
  if (!configured) return true;
  const supplied = headers.get("x-nexus-access-code")?.trim() ?? "";
  if (!supplied) return false;
  return timingSafeEqualStrings(configured, supplied);
}

/**
 * Resolve Gemini API key cleanly with zero hardcoding:
 * 1) Encrypted client-side BYOK header (`x-gemini-api-key`) sent over HTTPS
 * 2) Server environment variable (`GEMINI_API_KEY`)
 * Never logs or echoes the key value.
 */
export function resolveGeminiApiKey(headers: Headers): ResolvedApiKey | null {
  const byok = headers.get("x-gemini-api-key")?.trim();
  if (byok && isPlausibleGeminiApiKey(byok)) {
    return { key: byok, source: "byok" };
  }

  const serverKey = process.env.GEMINI_API_KEY?.trim();
  if (serverKey && isPlausibleGeminiApiKey(serverKey)) {
    return { key: serverKey, source: "server" };
  }

  return null;
}

/**
 * Construct an official GoogleGenAI SDK client instance.
 */
export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

export function isServerKeyConfigured(): boolean {
  const serverKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  return serverKey.length > 0 && isPlausibleGeminiApiKey(serverKey);
}

export function isAccessCodeConfigured(): boolean {
  return (process.env.NEXUS_ACCESS_CODE?.trim() ?? "").length > 0;
}
