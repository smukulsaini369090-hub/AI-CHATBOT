import { z } from "zod";
import { verifyLicenseToken } from "@/lib/billing/license";
import { checkDistributedRateLimit, getClientIp } from "@/lib/utils/rate-limiter";
import { createErrorResponse, isAllowedOrigin } from "@/lib/utils/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const verifySchema = z.object({
  licenseKey: z.string().min(12).max(1200),
});

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!isAllowedOrigin(request)) {
    return createErrorResponse(403, "FORBIDDEN_ORIGIN", "Cross-origin requests are blocked.", requestId);
  }

  const rl = await checkDistributedRateLimit(`license:${getClientIp(request.headers)}`);
  if (!rl.allowed) {
    return createErrorResponse(429, "RATE_LIMITED", "Too many verification attempts. Wait a minute.", requestId);
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return createErrorResponse(400, "INVALID_JSON", "Malformed JSON body.", requestId);
  }

  const parsed = verifySchema.safeParse(json);
  if (!parsed.success) {
    return createErrorResponse(400, "VALIDATION_ERROR", "Enter a valid NXPRO license key.", requestId);
  }

  const result = verifyLicenseToken(parsed.data.licenseKey);
  if (!result.configured) {
    return createErrorResponse(
      503,
      "VERIFIER_NOT_CONFIGURED",
      result.error ?? "License verification is not enabled on this deployment.",
      requestId,
    );
  }
  if (!result.valid || !result.payload) {
    return createErrorResponse(
      401,
      "INVALID_LICENSE",
      result.error ?? "License key could not be verified.",
      requestId,
    );
  }

  return Response.json(
    {
      valid: true,
      tier: result.payload.tier,
      email: result.payload.email,
      licenseId: result.payload.licenseId,
      issuedAt: result.payload.issuedAt,
      requestId,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
