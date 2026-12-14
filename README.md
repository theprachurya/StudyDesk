# InkQuest

Course study planner, spaced-repetition trainer, and notes Q&A app built with Next.js 16 and TypeScript. Runs locally against atomic JSON storage (`data/studyquest_db.json`) with deterministic fallbacks, and scales to MongoDB Atlas and Google Gemini (`GEMINI_API_KEY` or per-user BYOK keys).

## Features

- **Demo workspace (`/`, `/today`)**: One-click seeded session (`POST /api/auth/demo`) preloaded with sample courses, due flashcards, assignments, GPA data, missed study blocks, and streak metrics.
- **Today queue (`/today`)**: Daily scheduled study blocks with completion toggles, focus progress, due SM-2 cards, semester GPA summary, upcoming assignments, and missed-block rescheduling prompts.
- **Cross-course recall (`/review`)**: Keyboard-driven SM-2 review queue (`Space` to flip, `1`-`4` to grade) pulling due cards across all notebooks (`/api/flashcards/due`).
- **Syllabus planner (`/notebooks/new`, `/notebooks/[id]`)**: Extracts courses, topics, and exam dates from uploaded PDF, `.docx`, `.md`, or `.txt` files; builds study schedules with Gemini or a deterministic exam/priority balancer respecting off-days; supports FullCalendar timetable editing, adaptive missed-block rescheduling (`/api/plan/repair`), revision cheat-sheet export (`/api/notebooks/[id]/cheatsheet`), and RFC 5545 `.ics` calendar export (`/api/notebooks/[id]/export.ics`).
- **Course materials & RAG Q&A (`/notebooks/[id]/materials`, `/notebooks/[id]/qa`)**: Chunks `.pdf` (`pdf-parse`), `.docx` (`mammoth`), `.md`, and `.txt` handouts into searchable passages and answers questions with `[filename §chunk]` citations, optional Tavily web lookup, and persistent conversation history.
- **Quiz studio (`/notebooks/[id]/quiz`)**: Builds multiple-choice, true/false, and cloze quizzes (including an optional timed mode), saves attempt breakdowns, and pushes missed questions into the notebook's SM-2 flashcard deck.
- **Flashcards (`/notebooks/[id]/flashcards`)**: Per-notebook SM-2 scheduling, note-to-card generation, keyboard shortcuts, and Anki `.tsv` export.
- **Assignments & GPA predictor (`/assignments`, `/grades`)**: Status board (`To Do`, `In Progress`, `Done`) linked to courses and focus timers; weighted course grade tracker that computes required scores on remaining coursework across 4.0 and 10.0 CGPA scales.
- **Mind maps, timer & analytics (`/mindmap`, `/pomodoro`, `/journal`, `/streaks`)**: Markmap outlines with persistent topic merging (`/api/notebooks/[id]/topics`), notebook-linked Pomodoro/stopwatch timer with Web Audio ambient loops, reflection logs, calendar streak breakdowns, and CSV/JSON workspace export/restore (`/api/export`).
- **AI configuration (`/settings`)**: Configurable server `GEMINI_API_KEY` (40 calls/day user quota) or personal BYOK Gemini key with live connection checks.

## Architecture and stack

- **Frontend**: Next.js 16.3 (App Router), React 19, TypeScript 5, Tailwind CSS v4 (light/dark themes), FullCalendar, Markmap
- **Persistence (`src/lib/db.ts`)**: Shared `CollectionLike` adapter backed by atomic `.tmp`-swap JSON writes locally and `MongoCollection` (`MONGODB_URI`) in production (`VERCEL=1` blocks local disk fallback)
- **Auth**: NextAuth (`next-auth`) with Credentials (`bcryptjs`) and optional Google OAuth
- **Parsing & AI**: `pdf-parse`, `mammoth`, `@google/genai`, `@langchain/*` splitters

## Local setup

```bash
git clone https://github.com/theprachurya/InkQuest.git
cd InkQuest
npm install
```

All environment variables in `.env.example` are optional for local evaluation (InkQuest falls back to local JSON persistence, a local auth secret, and deterministic planner/quiz/RAG engines). Copy `.env.example` to `.env.local` if you want MongoDB Atlas, Google OAuth, Gemini, YouTube, or Tavily integration:

```bash
cp .env.example .env.local
```

### Commands

```bash
npm run dev      # development server at http://localhost:3000
npm test         # unit tests across db, materials/quiz/grades, planner, sm2, and topics (19 tests)
npm run lint     # ESLint
npm run build    # production Next.js build
npm start        # serve production build at http://localhost:3000
```

## License

MIT — [Prachurya](https://github.com/theprachurya)
