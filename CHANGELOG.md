# Changelog

## v2.1.0 — Institutional-Grade Hardening & Freemium Foundation (2026-12-24)

### Security & Supply Chain
- Upgraded `zod` to `^4.6.7`, pinned `postcss` (`^8.5.35`) and `katex` (`^0.19.1`) overrides — clearing all `npm audit --omit=dev` and `trivy fs` HIGH/CRITICAL CVEs (`0` runtime vulnerabilities).
- Added `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy` headers in `next.config.ts`.
- Eliminated length side-channel in `timingSafeEqualStrings()` via SHA-256 + `crypto.timingSafeEqual`.
- Added `SECURITY.md`, `.gitattributes` (cross-OS LF pinning), and CI gates (`npm audit`, `trivy`, Playwright E2E + `@axe-core/playwright`).

### AI Pipeline & Chat Stability
- Added `src/lib/ai/model-capabilities.ts` enforcing active late-2026 Gemini models only (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `*-latest`), migrating to `ThinkingLevel` enums, omitting deprecated `temperature`/`topP`/`topK`, trimming trailing `model` turns, and auto-retrying config rejections.
- Fixed React `#418` SSR hydration mismatch (`BentoEmptyState.tsx`), filtered non-chat `gemini-live-*` models, fixed DeepThink `0ms` display, lowered `auto` TTFT on `gemini-4-hydrogen`, and switched `ChatStream.tsx` auto-scroll to explicit user-intent tracking with deferred `ResizeObserver`.
- Added bounded 1-retry pre-token reconnect in `useChatStream.ts` for transient `ERR_CONNECTION_RESET` drops.

### Zero-Cost Distributed Adapters, Freemium & Cross-Platform
- Added zero-dependency Upstash Redis REST rate-limit adapter with automatic in-memory fallback.
- Added opt-in Supabase/Postgres Cloud Sync adapter contract + strict RLS `supabase/schema.sql`.
- Added **minimal one-time Studio packs** (`Power-User Studio` ₹99 / `Commercial / Agency` ₹499, ~98% developer margin, ₹0 fixed cost) with offline-ready **Ed25519 license verification** (`/api/license/verify`, `scripts/mint-license.mjs`), **White-Label Branded HTML Export**, **formula-safe Token-Spend Audit CSV**, **Pro Engineering Pack** (3 specialist Gems + 6 RFC/PR/SQL prompts), and setup guide (`MONETIZATION.md`).
- Added **zero-middleman Free vs. Direct Provider Paid** model (`Nexus Free` ₹0 forever, `Google Paid API` direct links, and `FREE`/`PAID` model badges).
- Added production-only Service Worker (`public/sw.js`), `/offline` fallback route, `src-tauri/tauri.conf.json`, and `capacitor.config.ts`.

## v2.0.0 — Complete Zero-Scratch Rebirth (2026-12-24)
- Deleted legacy v1 single-file Streamlit monolith (`app.py`), `requirements.txt`, and Streamlit-era config.
- Rebuilt full-stack Next.js 15 + React 19 + TypeScript 5.9 + Tailwind CSS v4 (OKLCH) + Dexie.js IndexedDB DAG + official `@google/genai` SSE workspace with DeepThink traces, sandboxed Live Artifacts, Google Search citations, encrypted BYOK vault, Command Palette, Gems, Memory Vault, and Prompt Library.
