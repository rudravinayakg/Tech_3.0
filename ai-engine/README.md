# Coercion Shield — AI Engine (`ai-engine/`)

This directory is owned by **Member 3 (AI/ML Developer)** on branch `feature/ai-engine`.
It provides the Python **FastAPI** service for speech-to-text transcription (`/ai/transcribe`), context-aware coercion detection (`/ai/analyze`), and service health (`/ai/health`).

## Current Module Layout

```text
ai-engine/
├── app/
│   ├── __init__.py
│   ├── main.py                  # FastAPI routes (/ai/health, /ai/analyze, /ai/transcribe)
│   ├── audio/
│   │   └── transcriber.py       # Whisper STT integration with fallback mode
│   ├── detection/
│   │   ├── patterns.py          # 10 coercion & scam category definitions
│   │   └── context_analyzer.py  # Context-aware analyzer (scam vs. benign reporting)
│   ├── models/
│   │   └── schemas.py           # Pydantic request/response models
│   ├── preprocessing/
│   │   └── text_cleaner.py      # Text cleaning and sentence segmentation
│   └── risk_scoring/
│       └── scorer.py            # Heuristic 0-100 risk scorer vs. 0-1 category confidence
├── tests/
│   ├── test_api.py              # API endpoint and validation tests
│   └── test_detection.py        # Context-aware detection & scoring tests
├── .env.example
├── requirements.txt
└── README.md
```

## Setup & Installation

### 1. Create and Activate a Virtual Environment

**Windows (PowerShell):**
```powershell
cd coercion-shield\ai-engine
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**
```bash
cd coercion-shield/ai-engine
python3 -m venv .venv
source .venv/bin/activate
```

### 2. Install Core Dependencies

```bash
pip install -r requirements.txt
```

> Whisper and audio-processing packages (`faster-whisper` or `openai-whisper`, plus `ffmpeg` on `PATH`) are commented in `requirements.txt` and can be installed during the audio implementation stage.

### 3. Configure Environment Variables

**Windows (PowerShell):**
```powershell
copy .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Never commit `.env` or any API keys/secrets.

## Running the AI Service

From inside `coercion-shield/ai-engine` (with `.venv` activated):

```bash
uvicorn app.main:app --reload --port 8000
```

Verify in your browser or terminal:
- Health endpoint: `http://127.0.0.1:8000/ai/health`
- Interactive FastAPI docs (Swagger UI): `http://127.0.0.1:8000/docs`

## Running Tests

From inside `coercion-shield/ai-engine` (with `.venv` activated):

```bash
pytest -v
```
