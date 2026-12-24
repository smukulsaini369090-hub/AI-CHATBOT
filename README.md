# Nexus AI 3D (v2.0)

Local-first multimodal AI workspace rebuilt from scratch with **Next.js 15**, **React 19**, **TypeScript 5.9**, **Tailwind CSS v4 (OKLCH)**, **Dexie.js (IndexedDB)**, and the official **`@google/genai`** SDK.

Engineered by **Mukul Saini**, powered by the **Google Gemini API**.

---

## Why v2.0 Replaced Legacy v1 Streamlit

| Capability | Legacy v1 (`app.py` Streamlit) | Nexus AI 3D v2.0 |
| :--- | :--- | :--- |
| **Rendering & Streaming** | Full-script reruns on every click | 60fps `requestAnimationFrame` SSE streaming with zero flicker |
| **Failover Queue** | Blind `except Exception`, mixed partial chunks | Error classifier + circuit breaker + transactional `event: reset` |
| **Reasoning UX** | None | Collapsible DeepThink trace with live `0.1s` timer & token count |
| **Web Grounding** | Discarded `groundingMetadata` | Query pills, Sources Bar, expandable drawer & safe external links |
| **Live Artifacts** | None | Split-pane sandboxed Canvas (`HTML`/`React`/`SVG`/`Mermaid`/`CSV`) + Diff & versions |
| **Persistence & Branching** | Volatile `st.session_state` | Local-first IndexedDB DAG tree (edit-and-fork, `< 1/2 >`, folders, search, sync) |
| **Attachments** | Sticky sidebar leaked stale files | Per-turn tray, `Ctrl+V` paste, Canvas image resize, SHA-256 dedup |
| **Security & Secrets** | Unencrypted sidebar input | Server `.env` or AES-GCM encrypted BYOK vault, CSP, rate limiter, PII guard |

---

## Architecture

```mermaid
flowchart LR
  UI["React 19 AppShell + Zustand"] --> StreamHook["useChatStream (rAF batching)"]
  UI --> Dexie["Dexie.js IndexedDB (DAG Tree)"]
  UI --> Vault["Web Crypto AES-GCM BYOK Vault"]
  UI --> Canvas["Sandboxed iframe Canvas (no same-origin)"]
  StreamHook -->|"SSE POST + AbortSignal"| API["/api/chat Route Handler"]
  API --> Guards["Origin + Passcode + Rate Limit + Zod + Magic Bytes"]
  Guards --> Failover["Transactional Failover Queue"]
  Failover --> Gemini["@google/genai (Gemini 2.5 / 3)"]
  Gemini -->|"part.thought + groundingMetadata + usage"| API
  API -->|"meta / thought / token / grounding / reset / usage / done"| StreamHook
```

---

## Prerequisites

- **Node.js:** `20+` (Node `22` or `24` recommended)
- **npm:** `10+`
- **Google Gemini API Key:** Free or paid key from [Google AI Studio](https://aistudio.google.com/apikey) (optional on server if supplied per-user via the encrypted BYOK Vault in **Settings → API Key Vault**)

---

## Quick Start

### Windows (PowerShell 5.1+)
```powershell
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT

npm install
Copy-Item .env.example .env.local
# Edit .env.local and add GEMINI_API_KEY=... (optional if using BYOK Vault)

npm run dev
```

### Linux / macOS (Bash / Zsh)
```bash
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT

npm install
cp .env.example .env.local
# Edit .env.local and add GEMINI_API_KEY=... (optional if using BYOK Vault)

npm run dev
```

Open `http://localhost:3000`.

### Docker Compose
```bash
cp .env.example .env.local
docker compose up --build
```

### Vercel Deployment
1. Import the GitHub repository into Vercel.
2. Add `GEMINI_API_KEY` (and optional `NEXUS_ACCESS_CODE`) under **Project Settings → Environment Variables**.
3. Deploy — `vercel.json` automatically configures streaming `maxDuration` and `X-Accel-Buffering: no`.

---

## Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(empty)* | Server-side Gemini API key (optional if users use BYOK Vault) |
| `NEXUS_ACCESS_CODE` | *(empty)* | Optional passcode gate for private self-hosted deployments |
| `RATE_LIMIT_RPM` | `30` | Per-IP requests per minute on `/api/chat` |
| `RATE_LIMIT_BURST` | `10` | Per-IP burst limit per 10 seconds |
| `MAX_CHAT_PAYLOAD_BYTES` | `12582912` | Max `/api/chat` body size (12 MB) |
| `GEMINI_TIMEOUT_MS` | `90000` | Upstream Gemini request timeout (90 s) |

---

## Scripts

```bash
npm run dev           # Next.js dev server (Turbopack)
npm run typecheck     # Strict TypeScript check (tsc --noEmit)
npm run lint          # ESLint 9 + jsx-a11y (--max-warnings=0)
npm run test          # Vitest unit tests (DAG, failover, SSE, crypto, PII, security)
npm run test:e2e      # Playwright E2E tests (1440px desktop & 390px mobile)
npm run build         # Production standalone build
npm run smoke         # Health check ping against /api/health
```

---

## Troubleshooting

- **`API_KEY_MISSING` / `INVALID_API_KEY`:** Set `GEMINI_API_KEY` in `.env.local` and restart the dev server, or open **Settings → API Key Vault** to store a personal key encrypted locally with Web Crypto AES-GCM.
- **`429 RESOURCE_EXHAUSTED` or `503 UNAVAILABLE`:** Automatic failover retries backup Gemini models cleanly after resetting any partial buffer and cools down throttled models for 60 s.
- **PowerShell script policy errors:** Run `npm.cmd` instead of `npm` if script execution is restricted.
- **Voice dictation unavailable:** Web Speech API works best in Chromium browsers (Chrome, Edge, Brave).

---

## License

MIT — Copyright (c) 2026 **Mukul Saini**. See [LICENSE](LICENSE).
