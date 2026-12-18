# Digital Arrest & Coercion Shield — Frontend

Citizen-safety web application protecting users from digital arrest scams, fake Police/CBI/ED impersonation, online blackmail, and urgent financial coercion.

## Tech Stack
- **React 18 + Vite**
- **React Router DOM** (`react-router-dom`)
- **Lucide React** (`lucide-react`)
- **Axios** (`axios`)
- **Socket.IO Client** (`socket.io-client`)
- **Browser MediaDevices API** & **Web Speech API** (with manual text fallback)

## Setup & Run

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Build for production:

```bash
npm run build
```

## Pages Implemented
1. **Login & Register** (`/login`, `/register`): Email/password validation, show/hide password, and instant Demo Login.
2. **Home Dashboard** (`/`): Security status hero card, dynamic stats, recent alerts, quick actions, and safety tips.
3. **Live Monitoring** (`/monitoring`): Permission-based microphone capture (`navigator.mediaDevices.getUserMedia`), live recording indicator, live transcript / manual text input, and Clear Transcript.
4. **AI Risk Detection** (`/risk-detection`): Risk score (0–100), Low/Medium/High risk badge, progress bar, suspicious phrases, explanation, safety recommendations, and 3 demo test cases.
5. **Trusted Contacts** (`/contacts`): Add, edit, and delete trusted contacts; Emergency Alert button with mandatory confirmation modal (`AlertModal`).
6. **Report Assistance** (`/reports`): Incident history, generated incident summary, Copy Report, Download `.TXT`, and links to `https://cybercrime.gov.in/` and Helpline `1930`.
7. **About & Settings** (`/about`): Project overview, team integration map, privacy settings, live microphone permission status, and Logout.

## Team Integration Points
- **Member 2 (Backend - Node.js/Express/MongoDB/Socket.IO):** Configure `VITE_API_BASE_URL` and `VITE_SOCKET_URL` in `.env`. Service modules in `src/services/` (`api.js`, `authService.js`, `monitoringService.js`, `contactService.js`, `reportService.js`, `socketService.js`) fall back to local demo data when the backend is offline.
- **GitHub Pages preview:** The deployment workflow enables demo mode because Pages cannot host the Node.js API. Login and registration use the explicit Demo Login flow; configure a public backend URL and deploy the backend separately to enable real accounts.
- **Member 3 (AI/ML):** `src/services/riskService.js` normalizes the expected AI JSON contract (`transcript`, `riskScore`, `riskLevel`, `suspiciousPhrases`, `explanation`, `recommendations`) and provides clearly labeled demo results until connected.
- **Member 4 (Emergency Alerts):** `sendEmergencyAlert` in `src/services/contactService.js` enforces `userConfirmed === true` before dispatching alerts.
