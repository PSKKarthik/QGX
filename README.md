# QGX — Learning Management System

A full-featured LMS with AI question generation, gamification, anti-cheat, and real-time class management.

## Features

- Role-based access: admin / teacher / student
- Test engine: MCQ, MSQ, True/False, Short Answer, Fill-in-the-blank, Code
- AI question generation via Groq (Llama 3.3-70B)
- Anti-cheat: QR-code access, webcam capture, tab-switch detection
- XP gamification with 6 levels and leaderboards
- Live attendance with code verification
- Timetable with recurring classes, Jitsi video, notes upload
- Direct messaging, forum, announcements
- Push notifications (Web Push + VAPID)
- PWA: offline support, installable
- Admin audit log, XP settings, batch management
- PDF certificate generation

## Prerequisites

- Node.js 18+
- A MongoDB Atlas cluster (free tier works)
- A Gmail account with an [App Password](https://support.google.com/accounts/answer/185833) enabled
- A [Groq API key](https://console.groq.com/) (free tier available)

## Setup

**1. Install dependencies**
```bash
cd backend
npm install
```

**2. Configure environment**
```bash
cp .env.example .env
```
Edit `.env` and fill in every variable. See `.env.example` for descriptions and generation commands.

**3. Generate the admin password hash**
```bash
node scripts/hash-admin-password.js
```
Copy the output hash into `ADMIN_PASSWORD_HASH` in `.env`.

**4. Start the server**
```bash
npm run dev       # development (nodemon)
npm start         # production
```

The server starts on `http://localhost:5000` by default.  
The frontend is served from the same origin — open `http://localhost:5000` in your browser.

## API Documentation

Swagger UI is available at `http://localhost:5000/api/docs` once the server is running.

## Project Structure

```
backend/
  controllers/   — request handlers (24 files)
  models/        — Mongoose schemas (25 files)
  routes/        — Express routers (23 files)
  middleware/    — auth guards, validation
  services/      — push notification service
  jobs/          — cron jobs (5 scheduled tasks)
  utils/         — ID generation, OTP, certificates, cache
  scripts/       — admin password hasher
  socket.js      — Socket.io setup (JWT-authenticated)
  server.js      — entry point

frontend/
  index.html     — root redirect
  pages/         — 57 HTML pages across 20 sections
  js/            — core.js (shared lib) + 13 page-specific files
  css/           — design token system + 9 component stylesheets
  sw.js          — service worker (PWA)
  manifest.json  — PWA manifest
```

## Environment Variables

See [`backend/.env.example`](backend/.env.example) for the full reference with generation instructions.

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | 64-character hex secret for signing tokens |
| `PORT` | Server port (default: 5000) |
| `EMAIL_USER` | Gmail address for sending emails |
| `EMAIL_PASS` | Gmail App Password |
| `ADMIN_USERNAME` | Admin login username |
| `ADMIN_PASSWORD_HASH` | bcrypt hash of admin password |
| `FRONTEND_URL` | Allowed CORS origin |
| `GROQ_API_KEY` | Groq API key for AI question generation |
| `VAPID_PUBLIC_KEY` | Web Push public key |
| `VAPID_PRIVATE_KEY` | Web Push private key |
| `VAPID_MAILTO` | Contact email for Web Push |
