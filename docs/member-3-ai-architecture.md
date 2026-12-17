# Member 3 — AI Engine Architecture (`ai-engine/`)

## Overview
`ai-engine/` implements the text-based digital arrest and coercion detection service for **Coercion Shield**. It runs independently on `http://127.0.0.1:8000` using Python, FastAPI, Pydantic, regex/contextual NLP, and an optional local `scikit-learn` TF-IDF classifier.

## Pipeline Stages

1. **Preprocessing (`app/preprocessing/`)**
   - `text_cleaner.py`: Strips control characters while preserving punctuation, quotes, currency symbols (`₹`), and line breaks `\n`. Truncates oversized inputs safely at `20,000` chars (`AnalyzeTextRequest` rejects `> 50,000` chars with `422`).
   - `sentence_splitter.py`: Splits transcripts on sentence boundaries or newlines and groups them into `4,000`-char chunks without splitting sentences in half.

2. **Layer A — Rules & Evidence (`app/detection/rules.py`, `evidence_extractor.py`)**
   - Covers 9 threat domains (`authority_impersonation`, `arrest_threat`, `money_demand`, `otp_credential_fraud`, `isolation`, `psychological_pressure`, `fake_bank_verification`, `urgency_manipulation`, `video_surveillance_coercion`).
   - Returns matched phrases (`evidence`) and 1-based `sentence_references`.

3. **Layer B — Contextual Analysis (`app/detection/context_analyzer.py`)**
   - Inspects speaker/target direction per sentence and outputs `conversation_context` (`is_quoted`, `is_negated`, `is_directed_at_recipient`).
   - Suppresses false positives on protective negation (`"Never share your OTP"`, `"The caller did not ask for money"`), third-person news/reporting, quoted dialogue, hypotheticals, educational discussions, fictional scenes, and personal family transfers.
   - Identifies coordinated multi-sentence threats and labels insufficient generic cues as `uncertain`.

4. **Layer C — Optional Local ML Signal (`app/detection/nlp_classifier.py`)**
   - CPU-only `TfidfVectorizer` + `LogisticRegression` fitted strictly on the `train` split of `data/sample_conversations.jsonl`.
   - Controlled via `ENABLE_ML_CLASSIFIER=true|false`; never overrides contextual suppression rules.

5. **Heuristic Risk Scorer (`app/risk_scoring/scorer.py`)**
   - Deterministic `0–100` severity score (`0–29` Low, `30–69` Medium, `70–100` High) separate from per-category `confidence` (`0.0–1.0`).
   - Includes a `Medium` (`>= 35`) floor for confirmed high-severity threats while preventing repeated-phrase score inflation.

6. **API & Local Testing UI (`app/api/`, `app/main.py`, `app/static/tester.html`)**
   - `GET /`, `GET /ai/health`, `POST /ai/analyze`, `POST /ai/transcribe`, Swagger UI at `/docs`, and standalone local HTML testing page at `/tester`.
