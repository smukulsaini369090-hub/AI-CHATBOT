export interface PiiFinding {
  type: "api_key" | "aadhaar" | "pan" | "card" | "phone" | "email";
  label: string;
  count: number;
}

interface PiiRule {
  type: PiiFinding["type"];
  label: string;
  regex: RegExp;
  replacement: string;
}

const PII_RULES: readonly PiiRule[] = [
  {
    type: "api_key",
    label: "API Key / Token",
    regex: /\b(?:AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|xoxb-[0-9A-Za-z-]{20,})\b/g,
    replacement: "[REDACTED_API_KEY]",
  },
  {
    type: "pan",
    label: "Indian PAN Number",
    regex: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
    replacement: "[REDACTED_PAN]",
  },
  {
    type: "aadhaar",
    label: "Indian Aadhaar Number",
    regex: /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g,
    replacement: "[REDACTED_AADHAAR]",
  },
  {
    type: "card",
    label: "Payment Card Number",
    regex: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g,
    replacement: "[REDACTED_CARD]",
  },
  {
    type: "phone",
    label: "Phone Number",
    regex: /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g,
    replacement: "[REDACTED_PHONE]",
  },
  {
    type: "email",
    label: "Email Address",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "[REDACTED_EMAIL]",
  },
] as const;

/**
 * Detect potential PII / secrets in outgoing user prompts before transmission.
 */
export function detectPii(text: string): PiiFinding[] {
  const findings: PiiFinding[] = [];
  for (const rule of PII_RULES) {
    const matches = text.match(rule.regex);
    if (matches && matches.length > 0) {
      findings.push({
        type: rule.type,
        label: rule.label,
        count: matches.length,
      });
    }
  }
  return findings;
}

/**
 * Redact detected PII patterns cleanly prior to sending to the Gemini API.
 */
export function redactPii(text: string): { sanitized: string; findings: PiiFinding[] } {
  const findings = detectPii(text);
  let sanitized = text;
  for (const rule of PII_RULES) {
    sanitized = sanitized.replace(rule.regex, rule.replacement);
  }
  return { sanitized, findings };
}
