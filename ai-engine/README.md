# Coercion Shield — AI Engine (`ai-engine/`)

Owned by **Member 3 (AI/ML Developer)** on branch `feature/ai-engine`.

## 1. Project Purpose
The AI Engine analyzes suspicious call transcripts, pasted WhatsApp/SMS messages, and uploaded audio transcripts to detect **digital arrest scams**, **fake police/CBI/ED impersonation**, **bank/KYC verification lures**, **OTP/credential theft**, **isolation tactics**, **financial coercion**, and **psychological intimidation** while suppressing false alarms on harmless conversations.

---

## 2. Architecture & Detection Pipeline

The engine uses a **3-layer hybrid text pipeline**:

1. **Preprocessing (`app/preprocessing/`)**:
   - `text_cleaner.py`: Strips control characters, preserves quotes, currency symbols (`₹`), and line breaks `\n`, and enforces `MAX_INPUT_CHARS = 20000` (API rejects payloads `> 50000` chars with HTTP `422`).
   - `sentence_splitter.py`: Splits transcripts by sentence punctuation or newlines and groups sentences into `4000`-char chunks without breaking sentence boundaries.
2. **Layer A — Explainable Rules & Evidence (`app/detection/rules.py`, `evidence_extractor.py`)**:
   - Matches 10 internal `CategorySpec` rules mapped to 8 canonical threat categories (`authority_impersonation`, `arrest_threat`, `money_demand`, `otp_credential_fraud`, `isolation`, `psychological_pressure`, `fake_bank_verification`, `urgency_manipulation`), including tested Hinglish scam patterns.
   - Extracts exact matched substrings (`evidence`) and 1-based `sentence_references`.
3. **Layer B — Sentence-Level Context Analyzer (`app/detection/context_analyzer.py`)**:
   - Evaluates each sentence for direct 1st/2nd-person coercion vs. protective negation (`"Never share your OTP"`, `"Do not transfer money"`), third-person reporting, quoted speech, hypotheticals, educational tips, fictional movie/TV framing, and benign family transfers/OTPs.
   - Aggregates multi-sentence coercion across chunks and labels insufficient generic cues as `uncertain`.
4. **Layer C — Local Auxiliary ML Classifier (`app/detection/nlp_classifier.py`)**:
   - CPU-only `scikit-learn` `TfidfVectorizer(ngram_range=(1, 2))` + `LogisticRegression(class_weight="balanced")` trained strictly on the `train` split (`74` samples).
   - Used solely as an auxiliary signal; contextual rules override keyword-driven false positives.
5. **Heuristic Risk Scorer (`app/risk_scoring/scorer.py`)**:
   - Produces a deterministic `0–100` heuristic severity score (`Low`, `Medium`, `High`) separate from per-category `rule_strength` (`0.0–1.0`). Not a calibrated statistical probability of fraud.

---

## 3. Folder Structure

```text
ai-engine/
├── app/
│   ├── __init__.py
│   ├── main.py                      # FastAPI app, safe error handler, GET /
│   ├── evaluation.py                # 3-way held-out evaluation (Rule-Only vs ML-Only vs Hybrid)
│   ├── api/
│   │   ├── routes.py                # GET /ai/health, POST /ai/analyze, POST /ai/transcribe
│   │   └── schemas.py               # Pydantic request & response schemas
│   ├── dataset/
│   │   └── loader.py                # JSONL loader, schema checks & train/test leakage audit
│   ├── detection/
│   │   ├── detector.py              # Hybrid detect_scam() & detect_rules_only()
│   │   ├── rules.py                 # Threat category rules (re-exported by patterns.py)
│   │   ├── context_analyzer.py      # Sentence-level context & sentence-reference tracker
│   │   ├── evidence_extractor.py    # Deduplicated evidence & sentence references
│   │   └── nlp_classifier.py        # Local TF-IDF + LogisticRegression classifier
│   ├── preprocessing/
│   │   ├── text_cleaner.py          # Safe whitespace/Unicode normalization
│   │   └── sentence_splitter.py     # Sentence splitting & chunking
│   ├── risk_scoring/
│   │   └── scorer.py                # Deterministic 0-100 heuristic risk scorer
│   └── audio/
│       └── transcriber.py           # Whisper STT wrapper (later audio phase; fallback ready)
├── data/
│   ├── sample_conversations.jsonl   # 114 synthetic labelled records (74 train, 40 held-out test)
│   └── README.md                    # Dataset format & scope disclaimer
├── tests/
│   ├── test_rules.py
│   ├── test_context.py
│   ├── test_detector.py
│   ├── test_detection.py
│   └── test_api.py
├── .env.example
├── requirements.txt
└── README.md
```

---

## 4. Installation & Starting the FastAPI Server on Windows

```powershell
cd coercion-shield\ai-engine
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env

# Start FastAPI server
uvicorn app.main:app --reload --port 8000
```

Interactive Swagger UI: `http://127.0.0.1:8000/docs`  
Local HTML Testing Page: `http://127.0.0.1:8000/tester`

---

## 5. Available Endpoints & Member 2 Backend Integration

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/` | Service metadata and links (`/docs`, `/tester`, `/ai/health`, `/ai/analyze`) |
| `GET` | `/tester` | Local HTML development testing UI for pasted conversations |
| `GET` | `/ai/health` | Health and transcription mode check |
| `POST` | `/ai/analyze` | Hybrid text scam analysis (JSON) |
| `POST` | `/ai/transcribe` | Audio transcription (Whisper or fallback) |

### Request (`POST /ai/analyze`)
```json
{
  "text": "I am from CBI. Your Aadhaar is involved in illegal activity. Transfer ₹50,000 immediately or you will be arrested. Do not inform your family.",
  "source": "whatsapp_paste"
}
```
(`source` is optional and defaults to `"text_input"`.)

### Response (`200 OK`)
Member 2's Node.js backend (`backend/src/services/aiService.js`) can continue reading its existing camelCase fields (`transcript`, `normalizedText`, `riskScore`, `riskLevel`, `isCoercionDetected`, `overallAssessment`, `summary`, `scoreNote`, `contextSignals`, `detectedCategories`, `recommendedActions`), while Phase 2 consumers also receive `overall_assessment`, `detected_threats` (with `sentence_references`), `explanation`, `recommended_action`, `nlp_prediction`, and `metadata`.

- Validation & error codes: `400` on whitespace-only text; `422` on invalid JSON, non-string `text`, empty `""`, or `text > 50000` chars; `500` returns a sanitized `{"detail": "Internal AI processing error."}` without stack traces.

---

## 6. Dataset Structure & Evaluation Results

- **Dataset (`data/sample_conversations.jsonl`)**: `117` synthetic records (`75` `train`, `42` held-out `test`) covering `suspicious`, `normal`, and `uncertain` labels across 12 groups (including Hinglish and video-surveillance scenarios). `validate_dataset()` confirms `0` duplicate IDs, `0` exact duplicates, and `0` cross-split near-duplicates (`>= 0.85`).
- **ML Toggle**: Set `ENABLE_ML_CLASSIFIER=false` in `.env` to disable the auxiliary TF-IDF classifier and run pure rule + context detection.
- **Held-Out Evaluation (`python -m app.evaluation` on 40 test samples)**:
  - **Rule-Only**: Accuracy `0.7500`, Binary Precision `0.7812`, Recall `1.0000`, F1 `0.8772` (`FP=7, FN=0`).
  - **ML-Only (TF-IDF + LogisticRegression)**: Accuracy `0.7500`, Binary Precision `0.7143`, Recall `1.0000`, F1 `0.8333` (`FP=10, FN=0`). Because TF-IDF relies on n-gram frequencies from a small synthetic corpus, it should remain **auxiliary only**.
  - **Combined Hybrid (Rules + Context + ML auxiliary)**: Accuracy `1.0000`, Binary Precision `1.0000`, Recall `1.0000`, F1 `1.0000` (`FP=0, FN=0`).

---

## 7. Running Tests & Audits

```powershell
cd coercion-shield\ai-engine
.\.venv\Scripts\Activate.ps1

# Run all unit, integration, and API tests
pytest tests -v

# Validate dataset integrity and leakage checks
python -c "from app.dataset import validate_dataset; import json; print(json.dumps(validate_dataset(), indent=2))"

# Run 3-way held-out evaluation metrics
python -m app.evaluation
```

---

## 8. Privacy, Security & Limitations

- **Privacy & Logging**: User-submitted messages, OTPs, PINs, and passwords are processed strictly in memory for the current request—never written to disk, logged to stdout, or sent to any external/paid AI API.
- **Decision Support Only**: Neither `riskScore` nor TF-IDF probabilities are scientifically calibrated fraud probabilities or legal determinations. A `normal` or `Low` result does not prove a caller is legitimate.
- **Scope Limits**: Evaluation metrics come from a small (`114`-sample) synthetic dataset; unseen paraphrasing or regional languages beyond tested English/Hinglish phrases are not guaranteed. Whisper audio transcription remains in fallback mode until the audio phase.


---

## 9. Phase 2 Implementation & Hardening Changelog

- **Hybrid 3-Layer Detection Engine**: Implemented explainable threat rules (`app/detection/rules.py`), deduplicated evidence and 1-based `sentence_references` extraction (`evidence_extractor.py`), sentence-level context analysis (`context_analyzer.py`), and an auxiliary CPU-only TF-IDF + LogisticRegression classifier (`nlp_classifier.py`).
- **Context & False-Positive Hardening**: Added suppression for protective negation, benign personal OTPs and family transfers, third-person reporting, quoted speech, hypotheticals, educational tips, and fictional plots; added `uncertain` classification for vague messages; added Hinglish scam/protective patterns and `₹` currency support.
- **Preprocessing & Scoring Reliability**: Preserved `\n` boundaries across multi-line chats, added safe chunking across `4,000`-char sentence windows (`MAX_INPUT_CHARS = 20000`, API limit `50,000`), prevented repeated-phrase score inflation, and enforced a `Medium` (`>= 35`) floor for confirmed high-severity threats (`app/risk_scoring/scorer.py`).
- **Dataset & 3-Way Evaluation**: Built a `114`-sample JSONL dataset (`74` train / `40` held-out test) with schema and cross-split leakage checks (`validate_dataset()`), and added `app/evaluation.py` comparing Rule-Only (`0.75`), ML-Only (`0.75`), and Hybrid (`1.00`) on the synthetic held-out split.
- **API & Verification**: Added `GET /`, sanitized `500` error handling, preserved all Member 2 backend response fields, and verified **28/28 `pytest` tests** passing.
