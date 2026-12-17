# API Contracts — Coercion Shield

Base URLs (default local development):
- **Backend**: `http://localhost:5000`
- **Python AI Service**: `http://localhost:8000`

All protected Backend routes require header:
`Authorization: Bearer <jwt_token>`

---

## 1. Backend REST Endpoints

### `POST /api/auth/register`
Request:
```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "StrongPassword123",
  "phone": "+919876543210"
}
```
Response (`201 Created`):
```json
{
  "token": "eyJhbGciOi...",
  "user": {
    "id": "660f...",
    "name": "Aarav Sharma",
    "email": "aarav@example.com",
    "phone": "+919876543210"
  }
}
```

### `POST /api/auth/login`
Request:
```json
{
  "email": "aarav@example.com",
  "password": "StrongPassword123"
}
```
Response (`200 OK`): Same `{ token, user }` payload.

### `POST /api/sessions/start`
Request:
```json
{
  "sourceType": "microphone",
  "deviceInfo": "Chrome Android"
}
```
Response (`201 Created`):
```json
{
  "session": {
    "id": "sess_...",
    "status": "active",
    "sourceType": "microphone",
    "startedAt": "2026-01-01T10:00:00.000Z"
  }
}
```

### `POST /api/sessions/stop`
Request:
```json
{
  "sessionId": "sess_..."
}
```
Response (`200 OK`):
```json
{
  "session": {
    "id": "sess_...",
    "status": "stopped",
    "endedAt": "2026-01-01T10:05:00.000Z",
    "maxRiskScore": 84
  }
}
```

### `POST /api/analysis/text`
Request:
```json
{
  "text": "I am a CBI officer. Your Aadhaar is linked to money laundering. Stay on video call, do not tell your family, and transfer Rs 50,000 immediately or you will be arrested.",
  "source": "whatsapp_paste",
  "sessionId": "sess_optional"
}
```
Response (`200 OK`):
```json
{
  "incidentId": "inc_...",
  "analysis": {
    "transcript": "...",
    "riskScore": 92,
    "riskLevel": "High",
    "isCoercionDetected": true,
    "summary": "High-risk digital arrest and financial coercion pattern detected.",
    "scoreNote": "Heuristic risk severity index (0-100), not a statistical probability of fraud.",
    "detectedCategories": [
      {
        "category": "cbi_ed_authority_claim",
        "label": "Fake CBI / ED Authority Claim",
        "confidence": 0.91,
        "severity": "high",
        "matchedPhrases": ["I am a CBI officer", "money laundering"],
        "explanation": "Caller claims federal investigation authority in first-person context."
      }
    ],
    "recommendedActions": [
      "Do not transfer money.",
      "Do not share OTP or banking details.",
      "Independently verify the caller.",
      "Contact a trusted person."
    ]
  },
  "alert": {
    "id": "alt_...",
    "severity": "High",
    "title": "WARNING: POSSIBLE DIGITAL ARREST SCAM"
  }
}
```

### `POST /api/analysis/audio`
Multipart `form-data`:
- `audio`: Audio file (`.wav`, `.mp3`, `.webm`, `.m4a`, `.ogg`)
- `sessionId` (optional)
- `fallbackTranscript` (optional live browser transcript when Whisper is unavailable)

Response (`200 OK`): Same structure as `/api/analysis/text`, with `transcription` metadata (`engine`, `mode`, `durationSeconds`).

### `GET /api/alerts`
Response (`200 OK`):
```json
{
  "alerts": [
    {
      "id": "alt_...",
      "title": "WARNING: POSSIBLE DIGITAL ARREST SCAM",
      "riskScore": 92,
      "riskLevel": "High",
      "detectedCategories": ["Fake CBI / ED Authority Claim", "Threat of Arrest"],
      "acknowledged": false,
      "createdAt": "2026-01-01T10:02:00.000Z"
    }
  ]
}
```

### `POST /api/emergency/notify`
Requires explicit user confirmation (`userConfirmed: true`). Never sends private transcripts automatically without consent.
Request:
```json
{
  "userConfirmed": true,
  "includeSummary": true,
  "incidentId": "inc_...",
  "customMessage": "I may be receiving a digital arrest scam call. Please call me right away."
}
```
Response (`200 OK`):
```json
{
  "status": "dispatched",
  "notifiedContacts": [
    { "name": "Priya Sharma", "relation": "Sister", "channel": "simulated_sms_alert" }
  ],
  "helpline": {
    "number": "1930",
    "portal": "https://cybercrime.gov.in/"
  }
}
```

### `POST /api/reports` & `GET /api/reports`
`POST /api/reports`: Save an incident evidence report for Cybercrime 1930 / portal filing.
Request:
```json
{
  "incidentId": "inc_...",
  "callerInfo": "+91-98XXXXXXXX (Claimed CBI Officer)",
  "platform": "WhatsApp Video Call",
  "notes": "Demanded Rs 50,000 escrow transfer"
}
```
Response (`201 Created`): `{ "report": { ... } }`

Supporting endpoints:
- `GET /api/health`
- `GET /api/contacts`, `POST /api/contacts`, `DELETE /api/contacts/:id`
- `PATCH /api/alerts/:id/acknowledge`

---

## 2. Python FastAPI AI Endpoints

### `GET /ai/health`
Response: `{ "status": "ok", "whisperAvailable": false, "transcriptionMode": "fallback_mock", "engine": "coercion-shield-ai" }`

### `POST /ai/transcribe`
Multipart `form-data` (`audio` file, optional `fallback_text`).
Response:
```json
{
  "transcript": "...",
  "language": "en",
  "mode": "whisper | fallback_mock",
  "note": "..."
}
```

### `POST /ai/analyze`
Request:
```json
{
  "text": "...",
  "source": "microphone | whatsapp_paste | sms_paste | audio_upload"
}
```
Response: Structured risk score, level, per-category confidence, explanations, and recommended actions.

---

## 3. Socket.IO Real-Time Events

| Event Name | Direction | Payload |
| :--- | :--- | :--- |
| `transcript:update` | Server -> Client | `{ sessionId, text, timestamp, source }` |
| `risk:update` | Server -> Client | `{ sessionId, riskScore, riskLevel, detectedCategories, analysis }` |
| `alert:triggered` | Server -> Client | `{ alertId, title, riskScore, riskLevel, detectedLabels, recommendedActions }` |
| `session:ended` | Server -> Client | `{ sessionId, endedAt, maxRiskScore }` |
| `error:occurred` | Server -> Client | `{ code, message }` |
