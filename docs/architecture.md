# Architecture — Coercion Shield

## 1. High-Level Data Flow

```text
REACT PWA (Browser / Android Chrome)
   │
   ├── REST API (HTTPS / JSON / Multipart Audio)
   └── Socket.IO (transcript:update, risk:update, alert:triggered, session:ended, error:occurred)
   ▼
NODE.JS + EXPRESS BACKEND
   │
   ├── MongoDB (Mongoose ODM: Users, Sessions, Incidents, Alerts, TrustedContacts)
   └── Internal HTTP API
   ▼
PYTHON + FASTAPI AI SERVICE
   │
   ├── /ai/transcribe (Whisper STT with graceful fallback)
   └── /ai/analyze    (Preprocessing -> Context-Aware NLP -> 10-Category Detection -> Risk Scorer)
```

---

## 2. Module Responsibilities

| Module | Stack | Core Responsibilities |
| :--- | :--- | :--- |
| **Frontend PWA** | React, Vite, CSS, Service Worker, Web Audio/MediaRecorder, Notification API | User-controlled protection toggle, explicit mic permission & capture, text/conversation paste, audio upload, live transcript, risk gauge & chart, instant red warning modal, trusted contacts, emergency helpline 1930 & portal links. |
| **Backend API** | Node.js, Express, Socket.IO, Mongoose, Multer, JWT | User auth, monitoring session lifecycle, forwarding text/audio to Python AI service, saving incidents & alerts to MongoDB, pushing real-time Socket.IO alerts, handling user-confirmed emergency notifications. |
| **AI Service** | Python, FastAPI, Pydantic, Whisper (optional), Rule + Context NLP | Audio transcription, text normalization, context-aware coercion detection across 10 threat categories, heuristic risk scoring (0–100) separate from per-category detection confidence (0–1). |
| **Database** | MongoDB | Persistent storage of users, sessions, analyzed incidents, alerts, and trusted contacts. Supports an explicit development in-memory fallback (`ALLOW_IN_MEMORY_DB=true`) when local MongoDB is not running. |

---

## 3. Risk Score vs. Detection Confidence

Coercion Shield explicitly separates two metrics so users are never misled:

1. **Detection Confidence (`0.0` to `1.0`)**: Indicates how strongly the linguistic patterns and grammatical context in the input match a given scam category (e.g., first-person police claim + imperative demand yields high confidence).
2. **Overall Risk Score (`0` to `100`)**: A heuristic severity index combining category weights, contextual threat multipliers (e.g., authority impersonation + arrest threat + payment demand), and urgency/isolation cues.
   - `0 – 29`: **Low**
   - `30 – 69`: **Medium**
   - `70 – 100`: **High** (Triggers immediate warning modal & browser notification)

> Note: The overall risk score is a heuristic severity indicator for user safety awareness, not a scientifically calibrated statistical probability of fraud.

---

## 4. Platform Limitations & Realistic Alternatives

### What Works Today in a Browser PWA
- Explicit user-initiated microphone recording (`MediaRecorder`) and live speech capture (`Web Speech API` where browser supports it).
- Pasting suspicious WhatsApp, SMS, Telegram, or email text for instant analysis.
- Uploading saved `.wav`, `.mp3`, `.webm`, `.m4a` call recordings.
- In-app real-time warning banners/modals via Socket.IO and browser notifications via the Notifications API (with user permission).
- Installable mobile-first PWA on Android Chrome and Desktop Chrome/Edge.

### What Cannot Work in a Browser PWA (OS/Sandbox Limits)
- Background silent microphone recording when the browser/screen is locked.
- Reading incoming/outgoing SMS databases automatically.
- Intercepting cellular call audio or encrypted WhatsApp/Telegram voice/video call streams.
- Blocking calls at the telecom dialer level.

### Future Native Android Companion Path
To add automatic call-screening or notification-listener alerts in future phases, a companion native Android service (using `NotificationListenerService`, `CallScreeningService`, and explicit Accessibility/Foreground Service consent) would stream anonymized text/snippets to the same Node.js + FastAPI backend.
