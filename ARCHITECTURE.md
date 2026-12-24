# ARCHITECTURE.md — Nexus AI 3D (Institutional-Grade v2.1)

## 1. Scope, Attribution & ₹0 Cost Constraints
- **Product:** **Nexus AI 3D** — engineered by **Mukul Saini**, powered by the official `@google/genai` SDK (`>=3.12.0`).
- **Developer Infrastructure Cost:** **Strictly ₹0 / $0 mandatory spend.** All default features run on Vercel Hobby Free Tier + GitHub Actions Free Tier + client-side IndexedDB (Dexie.js) + user-supplied BYOK Gemini API keys.
- **Zero-Middleman Dual-Tier User Model:**
  - **Nexus Free (Forever — ₹0):** Every capability Nexus AI 3D can provide free (local-first workspace, unlimited chats/folders/Gems/memories, encrypted AES-GCM 20-key BYOK rotation, active Gemini 4 Hydrogen / 3.8 Flash / 3.5 Flash-Lite free-tier quotas, DeepThink, Live Artifacts, Google Search grounding, Voice STT/TTS, import/export, offline PWA).
  - **Direct Provider Paid Unlocks (`₹0` to developer):** Capabilities that inherently require paid vendor tiers (Google Paid API high-quota Gemini 4 Carbon/Neon, zero data-training privacy terms, massive PDF/audio/grounding bursts, or user-owned Supabase / Upstash / Vercel cloud sync & team infrastructure) are billed **directly between the user and the company** with zero middleman reseller markup.
- **Explicit Non-Goals:** Mandatory login before chatting, mandatory paid DB/Redis, legacy Streamlit (`app.py`), hardcoded credentials, or autonomous `git push`.

## 2. Tradeoff Matrix

| Layer | Option A (Selected) | Option B (Rejected) | Why Winner |
| :--- | :--- | :--- | :--- |
| **Data Storage** | Local-first IndexedDB (`Dexie.js`) default + opt-in `SupabasePostgresRepository` implementing `StorageRepository` | Mandatory Supabase/Postgres | Preserves ₹0 instant boot & privacy; enterprises opt in via env vars |
| **Rate Limiting & Cooldowns** | Sliding-window in-memory fallback + zero-dep Upstash Redis REST adapter (`fetch`) | Mandatory Redis server | Works locally/Hobby ₹0 with zero deps; scales across Vercel serverless regions via free Upstash tier |
| **Monetization** | Centralized `plans.ts` + env-gated Razorpay/Stripe adapter + honest status UI | Hardcoded Stripe checkout / fake "Upgrade" modal | Zero fake buttons; legal/ready to turn on once merchant keys are configured |
| **Security & CVEs** | `npm` overrides (`postcss`, `katex`), `zod` upgrade/hardening, `crypto.timingSafeEqual`, HSTS/COOP/CORP headers, CI `gitleaks` + `semgrep` + `trivy` | Manual spot-checks | Reproducible institutional security posture on every commit |
| **Cross-Platform** | Next.js PWA (`sw.js` + `/offline`) + Tauri v2 desktop config + Capacitor mobile config | Separate Electron + React Native rewrites | Single codebase, small native wrappers, zero duplicated UI |

## 3. Baseline Audit Findings (Empirically Verified 2026-12-24)
- **Git History Secrets (`gitleaks detect`):** 16 commits scanned (1.25 MB) → **0 leaks**.
- **SAST (`semgrep`, 27 ERROR rules, 67 files):** **0 blocking findings**.
- **Dependency CVEs (`trivy fs` + `npm audit --omit=dev`):**
  - **HIGH:** `postcss@8.4.31` (transitive in `next@15.5.31`): `CVE-2026-45623`, `CVE-2026-73646` (fixed `>=8.5.18` / `8.5.23`).
  - **HIGH:** `zod@3.25.76` (`GHSA-mrhx-c7xc-m3w5` DoS on oversized collections; fixed `>=4.6.6`).
  - **Low/Mod:** transitive `katex@0.11–0.18.1` (`GHSA-238p-pmpm-9mq7`; direct is `0.19.1`).
- **Headers & Crypto Gaps:**
  - `next.config.ts` lacks `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`.
  - `src/lib/utils/security.ts` `timingSafeEqualStrings()` returns early on length mismatch (timing leak on passcode length).
- **Resilience Gaps:**
  - Live QA caught `POST /api/chat -> net::ERR_CONNECTION_RESET` with no automatic client pre-token retry.
  - Rate limiter uses in-memory `Map` only (resets on serverless cold starts).
- **Platform & Governance Gaps:**
  - No `public/sw.js` / `/offline` route; no Tauri/Capacitor config scaffolds; CI lacks `format:check`, `playwright` + `@axe-core/playwright`, `semgrep`, `trivy`; docs (`README`, `llms*`, `CHANGELOG`) lag behind v2.1 multi-key + Gemini 4 `thinkingLevel`.

## 4. Data & API Contracts
- **Error Envelope:** `{ "error": { "code": string, "message": string, "requestId"?: string } }` with RFC status codes (`400`, `401`, `403`, `404`, `413`, `429`, `500`, `502`, `503`).
- **Optional Enterprise Env Vars (all optional, fail-safe ₹0 defaults):**
  - `GEMINI_API_KEY` / `GEMINI_API_KEYS` (server key pool)
  - `NEXUS_ACCESS_CODE` (private deployment gate)
  - `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (distributed rate limiting)
  - `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (cloud sync adapter)
  - `NEXUS_BILLING_PROVIDER` (`"none" | "razorpay" | "stripe"`) + provider keys (server-only)
- **Readiness/Liveness Endpoint:** `GET /api/health` returns app metadata, key-pool presence (counts only, zero secrets), rate-limit backend (`"redis" | "memory"`), cloud sync status, and billing mode (`"byok-free" | "hosted-plans"`).
- **Database Schema (`supabase/schema.sql`):** Row-Level Security (RLS) strictly enabled on every table (`auth.uid() = user_id`), soft-delete tombstones (`deleted_at`), UUID primary keys matching local Dexie schema.

## 5. Failure Modes & Security Boundaries
1. **Transient Serverless Drop (`ERR_CONNECTION_RESET`):** Client retries `/api/chat` up to 1 time with jitter **only before any output token is received**, preserving idempotency and abort responsiveness.
2. **Redis/Cloud Outage:** Distributed rate-limit adapter catches timeouts (`<=2s`) and fails safely back to the in-memory sliding window without crashing chat.
3. **Artifact Sandbox Escape:** `iframe sandbox="allow-scripts allow-forms allow-modals"` (no `allow-same-origin`), isolated CSP, origin-checked `postMessage`.
4. **Secret Exposure:** AES-GCM BYOK vault client-side; zero raw key echoes; `redactSecrets()` covers `AIza`, `AQ.`, `sk-`, `Bearer`, generic key/token pairs.
5. **Cross-OS Line Endings & Paths:** `.gitattributes` pins LF on source/scripts; `node:path` used everywhere; safe OS-independent build configs.
