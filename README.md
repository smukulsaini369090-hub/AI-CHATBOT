# Nexus AI 3D (v2.1)

Local-first, institutional-grade multimodal AI workspace engineered with **Next.js 15**, **React 19**, **TypeScript 5.9**, **Tailwind CSS v4 (OKLCH)**, **Dexie.js (IndexedDB)**, and the official **`@google/genai`** SDK.

Engineered by **Mukul Saini**, powered by the **Google Gemini API**.

---

## Business & Zero-Cost Model

- **Developer Cost: ₹0 / $0 mandatory spend.** Runs out-of-the-box on Vercel Hobby Free Tier, GitHub Actions Free Tier, IndexedDB local storage, and user-supplied Gemini API keys.
- **Free Forever (BYOK):** Every flagship feature — active Gemini 4 / 3.8 / 3.5-Flash-Lite models, encrypted multi-key AES-GCM rotation vault (up to 20 keys), DeepThink reasoning traces, Google Search grounding citations, sandboxed Live Artifacts, offline PWA shell, Voice STT/TTS, import/export, and DAG branching — works free forever.
- **Optional Hosted Pro / Team (Env-Flagged):** Clean entitlements & billing adapter (`src/config/plans.ts`, `src/lib/billing/provider.ts`) supporting Razorpay (INR/UPI) or Stripe (USD) strictly when merchant keys are configured. When unset, zero fake checkout buttons are rendered.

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
