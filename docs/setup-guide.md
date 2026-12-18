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

---

## Production Deployment Checklist (HTTPS & Security)

1. **HTTPS Required**: Browsers require HTTPS for `navigator.mediaDevices.getUserMedia` (microphone), Service Workers, and `Notification` permissions on non-localhost domains. Place Nginx, Caddy, or a managed cloud TLS load balancer in front of the app.
2. **Reverse Proxy Routing**: Serve the built `frontend/dist` bundle statically and proxy `/api/*` and `/socket.io/*` (with WebSocket upgrade headers) to the Node.js backend (`:5000`), keeping the Python FastAPI service (`:8000`) on an internal private network only.
3. **Required Production Environment Variables (`backend/.env`)**:
   - `NODE_ENV=production`
   - `ALLOW_IN_MEMORY_DB=false`
   - `USE_MOCK_AI_FALLBACK=false`
   - `JWT_SECRET=<at-least-32-char-random-secret>` (the backend refuses to start in production with placeholder secrets)
   - `MONGODB_URI=<managed-mongodb-tls-uri>`
   - `AI_SERVICE_URL=<internal-ai-service-url>`
   - `FRONTEND_ORIGIN=https://your-domain.com`
4. **Audio Upload Limits**: `multer` rejects non-audio MIME types/extensions (`HTTP 400`) and enforces a `15 MB` upload cap (`HTTP 413`). Ensure your reverse proxy (e.g., Nginx `client_max_body_size 16m;`) matches.

### Cloud Hosting Option (Vercel + Render + MongoDB Atlas)

1. **MongoDB Atlas (Free M0)**: Create an `M0` cluster, add a DB user with readWrite access to `coercion_shield`, configure network access cleanly, and copy the `mongodb+srv://...` connection string (`MONGODB_URI`).
2. **Python AI Engine (`ai-engine/` on Render / Railway / Hugging Face Spaces)**: Deploy via `render.yaml` (`coercion-shield-ai`) or `ai-engine/Dockerfile`. Use `WHISPER_MODEL=tiny` on 512 MB free plans (or `base` on >= 2 GB RAM / HF Spaces free tier). Health URL: `/ai/health`.
3. **Node.js Backend (`backend/` on Render / Railway)**: Deploy via `render.yaml` (`coercion-shield-backend`) or `backend/Dockerfile` with `NODE_ENV=production`, `ALLOW_IN_MEMORY_DB=false`, `USE_MOCK_AI_FALLBACK=false`, a strong `JWT_SECRET`, `MONGODB_URI`, `AI_SERVICE_URL`, and `FRONTEND_ORIGIN`.
4. **React PWA Frontend (`frontend/` on Vercel / Netlify)**: Deploy `frontend/` (`npm run build` -> `dist/`). SPA fallback routes are preconfigured in `frontend/vercel.json` and `frontend/public/_redirects`. Set `VITE_API_BASE_URL=https://<backend-host>/api` and `VITE_SOCKET_URL=https://<backend-host>`.
