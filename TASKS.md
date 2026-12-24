# TASKS.md — Institutional-Grade Upgrade (Nexus AI 3D v2.1)

Every task is atomic, targets exact files, keeps developer cost strictly ₹0, and requires an automated verification command.

## Milestone 1 — Security, CVE Remediation & Stream Resilience
- [x] Task 1: Patch `postcss` and `katex` transitive CVEs via `package.json` `overrides`, upgrade `zod` cleanly (if v4-compatible across all schemas/tests), and verify `npm audit --omit=dev` + `trivy fs .`.
  - Files: `package.json`, `package-lock.json`, `src/lib/utils/validators.ts`
  - Gate: `npm run typecheck; npm run test; trivy fs . --severity HIGH,CRITICAL --skip-dirs node_modules,.next,.git`
- [x] Task 2: Harden HTTP security headers (`HSTS`, `COOP`, `CORP`), fix `timingSafeEqualStrings()` length side-channel using SHA-256 + `crypto.timingSafeEqual`, and add unit tests.
  - Files: `next.config.ts`, `src/lib/utils/security.ts`, `tests/unit/security-and-utils.test.ts`
  - Gate: `npm run typecheck; npm run test`
- [x] Task 3: Add bounded pre-token auto-retry (1 retry on transient network/`ERR_CONNECTION_RESET`) inside `useChatStream.ts` with clean abort handling.
  - Files: `src/hooks/useChatStream.ts`
  - Gate: `npm run typecheck; npm run lint`

## Milestone 2 — Zero-Cost Distributed Adapters & Freemium Foundation
- [x] Task 4: Add zero-dependency Upstash Redis REST rate-limit adapter (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) with `<=2s` timeout and seamless fallback to in-memory sliding window; wire into `/api/chat`, `/api/models`, `/api/enhance-prompt`.
  - Files: `src/lib/utils/rate-limiter.ts`, `src/app/api/chat/route.ts`, `src/app/api/models/route.ts`, `src/app/api/enhance-prompt/route.ts`, `tests/unit/institutional.test.ts`
  - Gate: `npm run typecheck; npm run test`
- [x] Task 5: Create Cloud Sync adapter contract (`src/lib/db/cloud-adapter.ts`) + RLS-hardened `supabase/schema.sql` (strict `auth.uid() = user_id`, opt-in via env vars).
  - Files: `src/lib/db/cloud-adapter.ts`, `supabase/schema.sql`, `tests/unit/institutional.test.ts`
  - Gate: `npm run typecheck; npm run test`
- [x] Task 6: Add honest Freemium Dual-Mode Plans system (`Free Forever BYOK` vs `Optional Hosted Pro / Team` — env-gated Razorpay/Stripe status, zero fake checkout) + Plans modal + `/api/health` readiness metadata.
  - Files: `src/config/plans.ts`, `src/lib/billing/provider.ts`, `src/components/modals/PlansModal.tsx`, `src/components/layout/OverlayHost.tsx`, `src/components/sidebar/Sidebar.tsx`, `src/stores/ui-store.ts`, `src/app/api/health/route.ts`, `tests/unit/institutional.test.ts`
  - Gate: `npm run typecheck; npm run lint; npm run test`

## Milestone 3 — Offline PWA, Accessibility & Institutional CI
- [x] Task 7: Add production-only Service Worker (`public/sw.js`), `/offline` fallback page, and safe SW registration (never caches `/api/*`, ignores dev mode).
  - Files: `public/sw.js`, `src/app/offline/page.tsx`, `src/components/layout/AppShell.tsx`
  - Gate: `npm run typecheck; npm run build`
- [x] Task 8: Expand Playwright E2E + `@axe-core/playwright` accessibility checks (`390x844` + `1440x900`, zero console errors, Plans modal, offline route, `/api/health`).
  - Files: `tests/e2e/nexus.spec.ts`
  - Gate: `npm run test:e2e` (against local production build)
- [x] Task 9: Harden `.github/workflows/ci.yml` with `format:check`, `npm audit --omit=dev --audit-level=high`, `semgrep` scan, `trivy` scan, and Playwright E2E job (Node 20/22).
  - Files: `.github/workflows/ci.yml`, `.gitattributes`
  - Gate: Validate YAML structure + local checks

## Milestone 4 — Cross-Platform Scaffolds & Institutional Documentation
- [x] Task 10: Add cross-platform packaging scaffolds (`src-tauri/tauri.conf.json` for Win/macOS/Linux + `capacitor.config.ts` for Android/iOS) and document build steps honestly.
  - Files: `src-tauri/tauri.conf.json`, `capacitor.config.ts`
  - Gate: JSON/TS validity via `npx tsc --noEmit`
- [x] Task 11: Publish `SECURITY.md`, update `.env.example`, `README.md`, `llms.txt`, `llms-full.txt`, and `CHANGELOG.md` for v2.1.0 Institutional Release.
  - Files: `SECURITY.md`, `.env.example`, `README.md`, `llms.txt`, `llms-full.txt`, `CHANGELOG.md`
  - Gate: `gitleaks detect --source . --redact --no-banner`

## Milestone 5 — Final `/ship` Verification Gate
- [x] Task 12: Run full `/ship` matrix (`typecheck`, `lint`, `test`, `build`, `gitleaks`, `semgrep`, `trivy`, Playwright `390x844` & `1440x900` visual QA), commit cleanly, and output PowerShell push command.
  - Gate: Pass/Fail Matrix strictly verified after final edit.
