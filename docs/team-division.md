# 4-Member Team Division & Git Workflow

## Team Ownership

### Member 1 — Frontend Developer (`feature/frontend`)
- **Directory**: `frontend/`
- **Focus**:
  - React + Vite PWA shell, `manifest.json`, `sw.js`
  - Dark navy/blue cybersecurity theme & mobile-first responsive UI
  - Welcome, Dashboard, Monitoring, Risk Analysis, Contacts, Incidents, and Emergency pages
  - Microphone capture (`useMicrophone.js`), Web Speech API live captioning, audio upload UI
  - Risk gauge, threat category chart, instant red warning modal

### Member 2 — Backend Developer (`feature/backend`)
- **Directory**: `backend/`
- **Focus**:
  - Express REST APIs (`/api/auth/*`, `/api/sessions/*`, `/api/analysis/*`, `/api/alerts`, `/api/reports`, `/api/emergency/notify`)
  - MongoDB Mongoose models + local in-memory fallback for rapid hackathon demos
  - JWT auth & Multer audio upload handling
  - Socket.IO server (`transcript:update`, `risk:update`, `alert:triggered`, `session:ended`, `error:occurred`)
  - Integration client (`aiService.js`) calling FastAPI

### Member 3 — AI / ML Developer (`feature/ai-engine`)
- **Directory**: `ai-engine/`
- **Focus**:
  - FastAPI service (`/ai/health`, `/ai/transcribe`, `/ai/analyze`)
  - Whisper STT integration with clean fallback mode
  - Preprocessing & sentence segmentation (`text_cleaner.py`)
  - Context-aware 10-category coercion detector (`patterns.py`, `context_analyzer.py`)
  - Heuristic risk scoring vs. per-category confidence (`scorer.py`)
  - Pytest test cases covering normal vs. digital arrest scam conversations

### Member 4 — Integration, Security & DevOps (`feature/integration`)
- **Directory**: `docs/`, end-to-end integration across `frontend/`, `backend/`, `ai-engine/`
- **Focus**:
  - API contract alignment & end-to-end testing
  - Security review (JWT secrets, `.env` hygiene, explicit consent before mic/emergency sharing)
  - Browser Notification API integration (`useNotifications.js`, `alertNotifier.js`)
  - Trusted contacts & cybercrime 1930 / `https://cybercrime.gov.in/` emergency workflow
  - Documentation, branch management, and hackathon demo script

---

## Git Branching & PR Workflow

Branches initialized in the repository:
- `main` (protected integration baseline)
- `feature/frontend`
- `feature/backend`
- `feature/ai-engine`
- `feature/integration`

Recommended hackathon workflow:
```bash
# Switch to your assigned branch
git checkout feature/frontend

# Pull latest main before starting new work
git pull origin main

# Commit small incremental changes
git add .
git commit -m "feat(frontend): enhance live transcript highlighting"
git push origin feature/frontend
```
Open a Pull Request on GitHub into `main`, have Member 4 (or a teammate) review API contract compatibility, and merge.
