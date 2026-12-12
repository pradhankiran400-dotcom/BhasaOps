# BhashaOps — Vernacular Voice & Order OS for Indian MSMEs

Voice-first order management, inventory matching, and store ledger for Indian kirana & MSME shops powered by **Gnani Prisma v3.0 / Timbre v3.0**, **Adaption AI**, **Featherless Qwen2.5**, and **LangGraph + SQLite**.

---

## Local Development

### 1. Backend (FastAPI)
```powershell
.\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend (React + Vite)
```powershell
cd frontend-react
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Cloud Deployment (Render Backend + Vercel Frontend)

### Backend on Render
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:**
  ```bash
  uvicorn backend.main:app --host 0.0.0.0 --port $PORT
  ```
- **Health Check Path:** `/health` (returns `{"status": "ok"}`)
- **Environment Variables:**
  - `ALLOWED_ORIGINS`: Comma-separated frontend URLs, e.g. `https://your-app.vercel.app,http://localhost:5173`
  - `AUTH_SECRET_KEY`: Random 32+ char secret for signing session tokens across restarts
  - `ADAPTION_API_KEY`, `ADAPTION_BASE_URL`, `ADAPTION_MODEL`
  - `FEATHERLESS_API_KEY`, `FEATHERLESS_BASE_URL`, `FEATHERLESS_MODEL`
  - `GNANI_API_KEY`
  - Optional Gmail OTP SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`

### Frontend on Vercel
- **Root Directory:** `frontend-react`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_BASE_URL`: Your deployed Render backend URL (e.g. `https://bhashaops-api.onrender.com`) — defaults to `http://127.0.0.1:8000` in local dev.
  - Optional Google Sign-In: `VITE_GOOGLE_CLIENT_ID`
