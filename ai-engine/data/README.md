# Coercion Shield — Synthetic Labelled Conversation Dataset

## Purpose
This dataset (`sample_conversations.jsonl`) provides synthetic, privacy-safe examples for developing and evaluating the Phase 2 text-based scam detection engine. No real private user conversations are stored here.

## Format
Each line in `sample_conversations.jsonl` is a JSON object with:
- `id`: Unique sample identifier
- `split`: `"train"` (used to fit the lightweight local TF-IDF baseline) or `"test"` (held-out evaluation set, never used during training)
- `group`: Thematic group (`authority_impersonation`, `arrest_threats`, `money_demands`, `otp_credential_requests`, `isolation_tactics`, `psychological_pressure`, `fake_bank_verification`, `combined_digital_arrest`, `normal_conversations`, `educational_discussions`, `quoted_reported`, `ambiguous_conversations`)
- `text`: Synthetic conversation or message text
- `label`: Overall ground-truth label (`"suspicious"`, `"normal"`, or `"uncertain"`)
- `categories`: List of expected internal rule category keys
- `evidence`: Expected supporting text spans
- `explanation`: Brief human-readable rationale

## Important Limitation
All records are synthetic hackathon examples created for prototyping and regression testing. Evaluation metrics on the held-out `test` split measure consistency on synthetic scenarios—not real-world population fraud rates.
