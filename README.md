# Nexus AI 3D (v2.1)

Local-first, institutional-grade multimodal AI workspace engineered with **Next.js 15**, **React 19**, **TypeScript 5.9**, **Tailwind CSS v4 (OKLCH)**, **Dexie.js (IndexedDB)**, and the official **`@google/genai`** SDK.

Engineered by **Mukul Saini**, powered by the **Google Gemini API**.

---

## Business & Zero-Cost Model

- **Developer Cost: ₹0 / $0 mandatory spend.** Runs out-of-the-box on Vercel Hobby Free Tier, GitHub Actions Free Tier, IndexedDB local storage, and user-supplied Gemini API keys.
- **Nexus Free (Forever — ₹0):** Every core Nexus AI 3D feature unlocked free forever using Google AI Studio's free-tier API keys (up to 20 keys rotated in the encrypted AES-GCM vault).
- **Minimal One-Time Studio Packs (`₹99` / `₹499` → ~98% Developer Profit):** Pure local add-ons (White-Label Branded HTML reports, Token-Spend Audit CSV ledger, 3 Specialist Gems + 6 institutional RFC/PR/SQL prompts, commercial deliverable rights) unlocked via **Ed25519-signed license keys** (`/api/license/verify`, `scripts/mint-license.mjs`, see [MONETIZATION.md](MONETIZATION.md)).
- **Direct Provider Paid Unlocks (`₹0` to developer):** Heavy Gemini 4 Carbon/Neon quotas, zero data-training privacy terms, and optional Supabase/Upstash/Vercel cloud scaling are billed directly between user and vendor.

---

## Institutional Architecture

```mermaid
flowchart LR
  UI["React 19 AppShell + Zustand + PWA SW"] --> StreamHook["useChatStream (rAF + 1x reconnect)"]
  UI --> Dexie["Dexie.js IndexedDB (DAG Tree)"]
  UI --> Vault["Web Crypto AES-GCM Multi-Key Vault"]
  UI --> Canvas["Sandboxed iframe Canvas (no same-origin)"]
  StreamHook -->|"SSE POST + AbortSignal"| API["/api/chat Route Handler"]
  API --> Guards["Origin + SHA-256 Passcode + Redis/Memory RL + Zod v4 + Magic Bytes"]
  Guards --> Sync["Live Discovery + 2D (Model x Key) Rotation"]
  Sync --> Caps["model-capabilities.ts (thinkingLevel, no legacy sampling)"]
  Caps --> Gemini["@google/genai (Gemini 4 / 3.8 / 3.5 Flash-Lite)"]
  Gemini -->|"part.thought + groundingMetadata + usage"| API
```

---

## Quick Start

### Windows (PowerShell 5.1+)
```powershell
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT
npm install
Copy-Item .env.example .env.local
npm run dev
```

### Linux / macOS (Bash / Zsh)
```bash
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. All env vars in `.env.example` are optional when using the in-app **Settings → API Key Vault**.

### Desktop & Mobile Packaging Scaffolds
- **Desktop (Windows / macOS / Linux):** `src-tauri/tauri.conf.json` (Tauri v2 wrapper).
- **Mobile (Android / iOS):** `capacitor.config.ts` (Capacitor shell wrapping `NEXUS_MOBILE_URL`).
- **PWA Offline:** `public/sw.js` + `/offline` fallback route (production builds only; `/api/*` bypassed).

---

## Optional Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` / `GEMINI_API_KEYS` | *(empty)* | Server-side single or multi-key rotation pool |
| `NEXUS_ACCESS_CODE` | *(empty)* | Private deployment passcode (SHA-256 constant-time check) |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | *(empty)* | Free-tier distributed serverless rate limiting (falls back to memory) |
| `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY` | *(empty)* | Optional RLS-hardened Cloud Sync (`supabase/schema.sql`) |
| `NEXUS_BILLING_PROVIDER` | `none` | Optional hosted plans (`none`, `razorpay`, `stripe`) |
| `RATE_LIMIT_RPM` / `RATE_LIMIT_BURST` | `30` / `10` | Per-IP rate limit windows |
| `MAX_CHAT_PAYLOAD_BYTES` | `12582912` | Maximum `/api/chat` payload size (12 MB) |
| `GEMINI_TIMEOUT_MS` | `90000` | Upstream Gemini timeout ceiling |

---

## Verification & Security Gates

```bash
npm run typecheck     # Strict TypeScript (tsc --noEmit)
npm run lint          # ESLint 9 + jsx-a11y (--max-warnings=0)
npm run test          # Vitest unit suite
npm run test:e2e      # Playwright E2E + @axe-core/playwright a11y (390px & 1440px)
npm run build         # Production standalone Next.js build
npm audit --omit=dev  # Runtime dependency CVE audit
gitleaks detect --source . --redact --no-banner
semgrep scan --config p/typescript --config p/nextjs --config p/owasp-top-ten --severity ERROR src
trivy fs . --severity HIGH,CRITICAL --skip-dirs node_modules,.next,.git
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [TASKS.md](TASKS.md), [SECURITY.md](SECURITY.md), and [CHANGELOG.md](CHANGELOG.md).
