# Changelog

## v2.0.0 — Complete Zero-Scratch Rebirth (2026-12-24)

### Removed
- Deleted legacy v1 single-file Streamlit monolith (`app.py`), `requirements.txt`, and Streamlit-era config.

### Added
- **Full-Stack Next.js 15 + React 19 + TypeScript 5.9 + Tailwind CSS v4** architecture with OKLCH perceptual themes (`obsidian`, `oled`, `light`, `high-contrast`, `system`) and 5 dynamic accent hues.
- **Official `@google/genai` SSE Streaming Engine** (`/api/chat`) with strict error classification, capability-matched failover queue, 60s circuit-breaker cooldowns, heartbeats, and transactional `event: reset`.
- **DeepThink Reasoning Trace** accordion with native `part.thought` + XML `<think>` fallback splitting and live `0.1s` timer.
- **Google Search Grounding UI** surfacing search query pills, horizontal Sources Bar, and safe external citation links.
- **Live Interactive Artifacts Canvas** rendering HTML, React/JSX, SVG, Mermaid, CSV, JSON, and Markdown inside a strictly sandboxed `iframe` (no `allow-same-origin`) with editable auto-save, diff viewer, version rollback, runtime error catcher + **Fix with AI**, and ZIP export.
- **Local-First DAG Conversation Persistence** (Dexie.js IndexedDB + `BroadcastChannel` sync + in-memory fallback) with edit-and-fork branching, `< 1/2 >` sibling switching, folders, filters, search, and temporary/incognito chat mode.
- **Per-Turn Multimodal Attachment Pipeline** fixing legacy sticky-sidebar file leakage, with `Ctrl+V` screenshot paste, Canvas image compression, large-paste chip conversion, and SHA-256 deduplication.
- **Encrypted BYOK Vault** (Web Crypto AES-GCM), IP rate limiter, magic-byte upload checks, pre-flight PII guard, and secret-redacting structured server logger.
- **Command Palette (`Cmd/Ctrl+K`)**, Custom Gems Builder, Memory Vault, Prompt Library, Import/Export (including ChatGPT `conversations.json` DAG migration), Diagnostics HUD, Vitest unit tests, Playwright E2E tests, Dockerfile, docker-compose, Vercel config, and GitHub Actions CI.
