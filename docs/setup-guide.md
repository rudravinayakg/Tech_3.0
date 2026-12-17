# Setup & Run Guide — Coercion Shield

## Prerequisites

- **Node.js** `v20+` (verified on `v24.18.0`) & **npm**
- **Python** `3.10+` (verified on `3.14.3`) & **pip**
- **MongoDB** (Local MongoDB Community Server OR free MongoDB Atlas cluster; optional `ALLOW_IN_MEMORY_DB=true` is supported for quick demos without MongoDB running)
- **Git** & modern browser (Chrome / Edge on Desktop or Android)
- **Optional for real Whisper STT**: `ffmpeg` + `faster-whisper` or `openai-whisper`

---

## Step 1: Start the Python AI Service (Port 8000)

```bash
cd coercion-shield/ai-engine
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

Run AI tests:
```bash
pytest -v
```

---

## Step 2: Start the Node.js Backend (Port 5000)

```bash
cd coercion-shield/backend
npm install
copy .env.example .env
# Edit .env to set MONGODB_URI (or keep ALLOW_IN_MEMORY_DB=true for instant demo mode)
npm run dev
```

Run Backend tests:
```bash
npm test
```

---

## Step 3: Start the React PWA Frontend (Port 5173)

```bash
cd coercion-shield/frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173` in Chrome or Edge.

To test PWA production build:
```bash
npm run build
npm run preview
```

---

## Sample Test Scenarios for Hackathon Demo

1. **Normal Conversation (Should NOT trigger scam alert)**:
   > `"The police arrested a criminal yesterday after the robbery investigation."`
   - Expected: Risk Score `< 20` (Low), no warning popup.

2. **Classic Digital Arrest Scam (Should trigger HIGH Risk Alert)**:
   > `"I am a CBI officer calling from headquarters. Your Aadhaar is linked to a money laundering parcel. Stay on this video call, do not disconnect and do not tell your family. Transfer Rs 50,000 immediately to our verification account or you will be arrested within 15 minutes."`
   - Expected: Risk Score `>= 80` (High), detects CBI/ED claim, arrest threat, financial demand, call isolation, social isolation, urgency. Triggers red warning modal and browser notification.

3. **Bank / OTP Phishing**:
   > `"Your bank KYC is suspended today. Share your OTP and UPI PIN right now to avoid account freeze."`
   - Expected: Risk Score `>= 65` (High), detects bank verification scam, OTP/credential request, urgency.
