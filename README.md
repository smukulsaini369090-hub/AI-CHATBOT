# AI-CHATBOT (Nexus AI 3D)

Multimodal conversational AI workspace built with **Python**, **Streamlit**, and the official **Google GenAI SDK** (`google-genai`), featuring streaming responses, Google Search grounding, persona switching, multilingual output (English / Hinglish / Hindi), and automatic Gemini model failover.

[![Live Demo](https://img.shields.io/badge/Live_App-Streamlit_Cloud-FF4B4B?style=for-the-badge&logo=streamlit&logoColor=white)](https://ai-chatbot-gxfjubgh8wlywvyua6turi.streamlit.app/)

---

## Project Overview

**Nexus AI 3D** solves plain single-turn chatbot limitations by pairing a custom glassmorphic Streamlit interface with production resilience:
- **Streaming + Model Failover Queue:** Streams tokens in real time and automatically rotates across fallback Gemini models (`gemini-2.5-flash`, `gemini-flash-lite-latest`, `gemini-3-flash-preview`, `gemini-flash-latest`, `gemini-3-pro-preview`) on `429` rate-limit or `503` transient errors.
- **Multimodal Context Injection:** Supports image uploads (`PNG`, `JPG`, `JPEG`, `WEBP`) via `types.Part.from_bytes` and source/text file uploads (`.py`, `.js`, `.ts`, `.html`, `.json`, `.txt`, `.md`) directly from the sidebar.
- **Personas, Languages & Live Grounding:** Switches across 4 engineered system personas (`PERSONA_PROMPTS`), 3 language modes (`English`, `Hinglish`, `Hindi`), optional Google Search grounding (`{"google_search": {}}`), and live temperature / Top-P tuning.
- **Zero Hardcoded Secrets (`get_default_api_key`):** Resolves `GEMINI_API_KEY` from `.env`, Streamlit `st.secrets`, or password-masked BYOK sidebar input, with 1-click Markdown conversation export (`nexus_ai_export.md`).

---

## Architecture & Directory Tree

```text
AI-CHATBOT/
├── app.py              # Full Streamlit app: custom glass CSS/JS UI, sidebar controls, multimodal payload builder & Gemini streaming failover loop
├── requirements.txt    # Runtime dependencies (streamlit, google-genai, python-dotenv, Pillow)
├── README.md           # Project overview, architecture, OS setup commands & troubleshooting
├── llms.txt            # llmstxt.org context guide and symbol index for AI crawlers
└── .gitignore          # Excludes .env, .streamlit/secrets.toml, virtual environments & Python caches
```

### Request Flow (`app.py`)
1. `load_dotenv()` initializes environment variables, and `st.set_page_config` sets up the wide glassmorphic workspace.
2. `get_default_api_key()` reads `GEMINI_API_KEY` from `os.getenv` -> `st.secrets` -> sidebar password input.
3. Prior `st.session_state.messages[1:-1]` turns are converted into `types.Content` objects (skipping index `0` initial greeting so conversations start with a `user` turn).
4. Uploaded code/text files are decoded as UTF-8 into `prompt_payload`, and uploaded images are attached as `types.Part.from_bytes`.
5. `client.models.generate_content_stream` streams chunks through `model_queue` until a model succeeds.

---

## Prerequisites

- **Python:** `3.10+` (Python `3.11+` recommended)
- **pip** (or [`uv`](https://docs.astral.sh/uv/))
- **Google Gemini API Key:** Free or paid key from [Google AI Studio](https://aistudio.google.com/apikey)

---

## Step-by-Step OS Setup Guide

### Windows (PowerShell)
```powershell
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT

python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Configure your API key locally (never commit .env)
Set-Content -Path .env -Value "GEMINI_API_KEY=your_gemini_api_key_here"

streamlit run app.py
```

### Linux / macOS (Bash / Zsh)
```bash
git clone https://github.com/smukulsaini369090-hub/AI-CHATBOT.git
cd AI-CHATBOT

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Configure your API key locally (never commit .env)
echo "GEMINI_API_KEY=your_gemini_api_key_here" > .env

streamlit run app.py
```
Streamlit will open automatically at `http://localhost:8501`.

---

## Configuration & Usage

- **Environment Variable (`GEMINI_API_KEY`):**
  - Local runs read `GEMINI_API_KEY` from `.env` (`python-dotenv`).
  - Streamlit Community Cloud deployments read `GEMINI_API_KEY` from `.streamlit/secrets.toml` (App Settings -> Secrets).
  - End users without server-configured keys can paste their own key into **Parameters & System Debugger -> Gemini API Key** (`type="password"`).
- **Controls:** Choose Persona, Output Language (`English`, `Hinglish`, `Hindi`), AI Engine model, toggle **Live Google Search Grounding**, or upload images/code files from the sidebar before messaging.

---

## Troubleshooting

- **`⚠️ Please enter your valid Gemini API Key`:** `.env` is missing/empty or `GEMINI_API_KEY` is not set in Streamlit Secrets. Add `.env` with `GEMINI_API_KEY=...` or paste it inside the sidebar expander.
- **`429 RESOURCE_EXHAUSTED` or `503 UNAVAILABLE`:** The failover loop automatically retries backup models in `DEFAULT_MODELS`. Wait briefly if your free-tier key exhausted all quotas, or switch the selected engine.
- **PowerShell script execution blocked (`Activate.ps1 cannot be loaded`):** Run `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` followed by `.\.venv\Scripts\python.exe -m streamlit run app.py` directly without activating the script.
