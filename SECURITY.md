# Security Policy — Nexus AI 3D

## Supported Versions

| Version | Status |
| :--- | :--- |
| `2.1.x` | Supported (active security patches) |
| `2.0.x` | Upgrade to `2.1.x` recommended |
| `< 2.0` (Legacy Streamlit) | Permanently retired |

## Security Architecture Highlights
- **Zero Hardcoded Secrets:** API keys are supplied strictly via server environment variables (`GEMINI_API_KEY` / `GEMINI_API_KEYS`) or client-side Web Crypto **AES-GCM** encrypted BYOK storage (`x-gemini-api-keys`).
- **Secret Redaction:** Structured server logs mask `AIza...`, `AQ....`, `sk-...`, `Bearer ...`, and generic secret fields.
- **Artifact Sandbox Isolation:** Live HTML/React/SVG/Mermaid previews execute inside `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin` or `allow-top-navigation`, paired with an isolated CSP meta policy.
- **HTTP Hardening:** Strict CSP, HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, and constant-time SHA-256 passcode verification.
- **Supply-Chain & Static Gates:** Automated `gitleaks`, `semgrep`, `trivy`, and `npm audit --omit=dev` scans run on every CI build.
- **RLS-Hardened Optional Cloud Sync:** `supabase/schema.sql` enforces `auth.uid() = user_id` on every table with zero anonymous write policies.

## Reporting a Vulnerability
Please **do not** open a public GitHub issue containing live API keys, tokens, or exploitable payloads.
Report vulnerabilities privately via GitHub **Security Advisories** on `smukulsaini369090-hub/AI-CHATBOT` with:
1. Affected version / commit SHA
2. Minimal reproduction steps
3. Expected vs. observed impact

Acknowledged reports are triaged promptly with defensive patches verified by unit tests and static scanners.
