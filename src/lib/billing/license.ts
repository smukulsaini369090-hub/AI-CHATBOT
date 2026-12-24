import { createPublicKey, verify } from "node:crypto";

export type LicenseTier = "power" | "commercial";

export interface LicensePayload {
  tier: LicenseTier;
  email: string;
  issuedAt: string;
  licenseId: string;
}

export interface LicenseVerificationResult {
  valid: boolean;
  configured: boolean;
  payload?: LicensePayload;
  error?: string;
}

function getConfiguredPublicKey(): string | null {
  const raw = process.env.NEXUS_LICENSE_PUBLIC_KEY?.trim();
  if (!raw) return null;
  // Support escaped newlines from Vercel single-line env vars
  return raw.replace(/\\n/g, "\n");
}

export function isLicenseVerifierConfigured(): boolean {
  return getConfiguredPublicKey() !== null;
}

/**
 * Cryptographically verify an Ed25519-signed Nexus Studio license token.
 * Token format: `NXPRO.<base64url(JSON payload)>.<base64url(Ed25519 signature)>`
 * Fails closed when `NEXUS_LICENSE_PUBLIC_KEY` is absent or signature mismatches.
 */
export function verifyLicenseToken(
  token: string,
  overridePublicKeyPem?: string,
): LicenseVerificationResult {
  const pem = overridePublicKeyPem ?? getConfiguredPublicKey();
  if (!pem) {
    return {
      valid: false,
      configured: false,
      error: "License verification is not configured on this deployment (missing NEXUS_LICENSE_PUBLIC_KEY).",
    };
  }

  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "NXPRO") {
    return {
      valid: false,
      configured: true,
      error: "Invalid license key format. Expected NXPRO.<payload>.<signature>.",
    };
  }

  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return { valid: false, configured: true, error: "Incomplete license key." };
  }

  try {
    const publicKey = createPublicKey(pem);
    const sigBytes = Buffer.from(sigB64, "base64url");
    const signedData = Buffer.from(`${parts[0]}.${payloadB64}`, "utf8");
    const ok = verify(null, signedData, publicKey, sigBytes);
    if (!ok) {
      return { valid: false, configured: true, error: "License signature verification failed." };
    }

    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Partial<LicensePayload>;
    if (
      (decoded.tier !== "power" && decoded.tier !== "commercial") ||
      typeof decoded.email !== "string" ||
      typeof decoded.issuedAt !== "string" ||
      typeof decoded.licenseId !== "string"
    ) {
      return { valid: false, configured: true, error: "License payload is malformed." };
    }

    return {
      valid: true,
      configured: true,
      payload: {
        tier: decoded.tier,
        email: decoded.email,
        issuedAt: decoded.issuedAt,
        licenseId: decoded.licenseId,
      },
    };
  } catch {
    return {
      valid: false,
      configured: true,
      error: "Unable to verify license signature with configured public key.",
    };
  }
}
