# Coercion Shield — Real-Time Digital Arrest & Coercion Protection System

**Coercion Shield** is a full-stack, AI-powered Progressive Web App (PWA) designed to detect **digital arrest scams**, **fake police/CBI/ED/bank impersonation**, **financial coercion**, and **psychological intimidation** in real time.

> [!IMPORTANT]
> **Hackathon Scope & Platform Transparency**
> Browser-based PWAs cannot intercept cellular calls, WhatsApp audio, or private SMS databases due to browser and OS security sandboxes. Coercion Shield provides realistic, permission-based protection: user-controlled microphone monitoring, pasted WhatsApp/SMS text analysis, uploaded audio recording analysis, real-time alerts, and emergency assistance. Native Android call/SMS screening is documented as a future extension.

---

## System Architecture

```
+-----------------------+
|      REACT PWA        |  (Mobile-first UI, Mic Capture, Web Speech/Audio,
|  Vite + JS + SW + UI  |   Notifications, Risk Charts, Emergency Help)
+-----------+-----------+
            |
            | REST API + Socket.IO (JWT Auth, Real-time Events)
            v
+-----------------------+
|   NODE.JS + EXPRESS   |  (Auth, Sessions, Uploads, Socket.IO Hub,
|   Backend + Sockets   |   Incident/Alert Persistence, Emergency Notify)
+-----+-----------+-----+
      |           |
      |           +----------------------> [ MongoDB ] (Users, Sessions,
      |                                     Incidents, Alerts, Contacts)
      | Internal HTTP API
      v
+-----------------------+
| PYTHON + FASTAPI AI   |  (Whisper / Fallback STT, Preprocessing,
| NLP + Context Scoring |   10-Category Coercion Engine, Risk Scorer)
+-----------------------+
```

---

## Repository Structure

```text
coercion-shield/
├── frontend/          # React + Vite PWA (Member 1)
├── backend/           # Node.js + Express + Socket.IO + MongoDB (Member 2)
├── ai-engine/         # Python + FastAPI + NLP/Whisper AI Engine (Member 3)
├── docs/              # Architecture, API Contracts, Schema, Team & Setup (Member 4)
├── .gitignore
└── README.md
```

---

## Quick Start (All 3 Modules)

### Option A: One-Command Launch (Recommended for Team)
```powershell
cd coercion-shield
.\setup.ps1      # First-time setup (creates .env files, venv, npm installs)
.\start-dev.ps1  # Starts AI Engine (:8000), Backend (:5000), and Frontend (:5173)
```
*(macOS/Linux teammates can run `./start-dev.sh`.)*

### Option B: Run Each Module Independently

#### 1. Python AI Service (`http://localhost:8000`)
```bash
cd ai-engine
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

#### 2. Node.js Backend (`http://localhost:5000`)
```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

#### 3. React PWA Frontend (`http://localhost:5173`)
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

See [docs/setup-guide.md](docs/setup-guide.md) for detailed setup, MongoDB configuration, test commands, and sample scam test cases.

---

## Documentation Index

- [Architecture & Platform Limitations](docs/architecture.md)
- [API Contracts (REST, AI & Socket.IO)](docs/api-contracts.md)
- [MongoDB Database Schema](docs/database-schema.md)
- [4-Member Team Division & Git Workflow](docs/team-division.md)
- [Step-by-Step Setup & Demo Guide](docs/setup-guide.md)
