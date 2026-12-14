# Project Progress

## Student Platform & Product Scope
- [x] Unified Student Command Center (`/today`) with daily study queue, due flashcards, open tasks, focus streak, and missed-block alerts.
- [x] PDF, DOCX, Markdown, and plain-text syllabus & course material ingestion (`pdf-parse` + `mammoth`) with chunked RAG retrieval citations.
- [x] Practice Quiz Generator & Grader (`/notebooks/[id]/quiz`) with attempt history and 1-click missed-question export to SM-2 flashcards.
- [x] Assignments & Deadlines Board (`/assignments`) and Weighted Grade / Final Score / GPA Predictor (`/grades`, 4.0 & 10.0 scales).
- [x] Schedule block creation, deletion, and **Adaptive Reschedule Missed** forward planning alongside FullCalendar + `.ics` export (including linked tasks).
- [x] 1-click isolated Demo Student Workspace (`/api/auth/demo`), notebook-linked Pomodoro focus timer, per-subject streak breakdown, and CSV/JSON backup export.
- [x] Settings support for both shared server `GEMINI_API_KEY` (with daily per-user usage quota) and per-account BYOK Gemini keys + live connection verification.

## Storage and Deployment
- [x] Unified persistence in `src/lib/db.ts` (`LocalDB` atomic `.tmp` writes locally; `MongoCollection` via `MONGODB_URI` in hosted/Vercel environments; `settings` migrated out of legacy `data/users.json`).
- [x] Require `MONGODB_URI` on Vercel (`VERCEL=1`) with actionable configuration errors instead of writing to ephemeral serverless filesystems.
- [ ] Configure live MongoDB Atlas cluster and Vercel environment secrets (`MONGODB_URI`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, optional `GEMINI_API_KEY`); requires external credentials.
- [ ] Smoke-test real Gemini API generation & MongoDB Atlas persistence on deployed Vercel instance.

## Verification
- [x] `npm test` — 19 unit tests across 5 suites (`db`, `materials-quiz-grades`, `planner`, `sm2`, `topics`) pass.
- [x] `npm run lint` — 0 ESLint errors.
- [x] `npm run build` — compiles cleanly across all 31 App Router pages/API routes.
- [x] Headless Chromium E2E UI walk across all 16 routes + interactive flows passes with 0 console/runtime/network errors.
