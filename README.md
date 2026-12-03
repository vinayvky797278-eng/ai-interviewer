# 🎙️ AI Interview Caller

An AI-powered mock interview platform that conducts realistic job interviews, proctors candidates via webcam, and delivers a detailed performance report — completely free to run.

**Live demo:** [ai-interviewer-kappa-ebon.vercel.app](https://ai-interviewer-kappa-ebon.vercel.app)

---

## Features

- **AI-driven interviews** — 8 adaptive questions tailored to job role, experience level, and interview type (Technical / HR / Mixed)
- **Resume-aware questions** — upload a CV (PDF, DOCX, TXT) and the AI asks about your actual skills
- **Voice I/O** — Orpheus TTS reads questions aloud; Web Speech API lets you answer by mic
- **Webcam proctoring** — face detection flags multiple faces or no face during the session
- **Integrity monitoring** — tab switches and large copy-paste attempts are logged
- **Retry** — one question retry allowed per interview
- **Detailed report** — overall score (0–100), skill breakdown, strengths, areas to improve, personal improvement plan, per-question feedback
- **Email report** — receive your full report by email via Resend

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite |
| Backend | Node.js + Express |
| AI (questions) | Groq — `qwen/qwen3.8-27b` |
| AI (report) | Groq — `openai/gpt-oss-120b` |
| TTS | Groq Orpheus + Web Speech API fallback |
| Face detection | face-api.js (TinyFaceDetector) |
| CV parsing | pdf-parse, mammoth |
| Email | Resend |
| Frontend hosting | Vercel |
| Backend hosting | Railway |

---

## Project Structure

```
ai-interviewer/
├── client/               # React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── Setup.jsx       # Interview configuration screen
│   │   │   ├── Interview.jsx   # Live interview + proctoring
│   │   │   └── Report.jsx      # Results and email delivery
│   │   ├── hooks/
│   │   │   └── useFaceDetection.js
│   │   ├── App.jsx
│   │   └── App.css
│   └── vercel.json
├── server/               # Express API
│   └── index.js          # All API endpoints
├── .env                  # Secret keys (never commit this)
├── .gitignore
└── README.md
```

---

## Local Development

### Prerequisites
- Node.js 18+
- A free [Groq](https://console.groq.com) account
- A free [Resend](https://resend.com) account

### 1. Clone the repo

```bash
git clone https://github.com/YOUR_USERNAME/ai-interviewer.git
cd ai-interviewer
```

### 2. Configure environment variables

Create a `.env` file in the root:

```env
GROQ_API_KEY=your_groq_api_key
RESEND_API_KEY=your_resend_api_key
PORT=3001
```

### 3. Start the backend

```bash
cd server
npm install
npm run dev
```

### 4. Start the frontend

```bash
cd client
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

---

## Deployment

### Backend → Railway

1. Push repo to GitHub
2. New project on [railway.app](https://railway.app) → Deploy from GitHub
3. Set **Root Directory** to `server`
4. Add environment variables: `GROQ_API_KEY`, `RESEND_API_KEY`, `PORT=3001`
5. Copy the generated Railway domain

### Frontend → Vercel

1. New project on [vercel.com](https://vercel.com) → Import from GitHub
2. Set **Root Directory** to `client`
3. Add environment variable:
   ```
   VITE_API_URL = https://your-railway-domain.up.railway.app
   ```
4. Deploy

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/parse-cv` | Extract text from PDF / DOCX / TXT |
| POST | `/api/start` | Begin interview, return first question |
| POST | `/api/answer` | Submit answer, get next question |
| POST | `/api/speak` | Text-to-speech via Orpheus |
| POST | `/api/report` | Generate full evaluation report |
| POST | `/api/send-report` | Email report via Resend |

---

## Environment Variables

| Variable | Where | Description |
|---|---|---|
| `GROQ_API_KEY` | server `.env` | Groq API key for AI + TTS |
| `RESEND_API_KEY` | server `.env` | Resend API key for email delivery |
| `PORT` | server `.env` | Server port (default 3001) |
| `VITE_API_URL` | Vercel env | Backend URL (Railway domain) |

---

## License

MIT
