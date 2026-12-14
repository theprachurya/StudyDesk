import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { DemoSignInButton } from "@/components/DemoSignInButton";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const isSignedIn = Boolean(session?.user);

  const pillars = [
    {
      icon: "today",
      badge: "Command Center",
      title: "Today & Adaptive Planner",
      desc: "See today's study blocks, exam countdowns, and due flashcards in one place. Missed a day? Auto-reschedule remaining blocks cleanly across your week.",
      bg: "bg-secondary-container text-on-secondary-container",
    },
    {
      icon: "upload_file",
      badge: "PDF & DOCX Ingestion",
      title: "Materials & RAG Tutor",
      desc: "Upload PDF syllabi, Word lecture notes, or Markdown outlines. InkQuest chunks them for cited Q&A tutoring — with or without a Gemini key.",
      bg: "bg-tertiary-container text-on-tertiary-container",
    },
    {
      icon: "quiz",
      badge: "Active Recall",
      title: "SM-2 Decks & Practice Quizzes",
      desc: "Synthesize spaced-repetition decks (Anki .tsv export) and timed practice quizzes. Send any missed question straight into your SM-2 review queue.",
      bg: "bg-surface-bright text-on-surface",
    },
    {
      icon: "checklist",
      badge: "Course Deadlines",
      title: "Assignments Board",
      desc: "Track labs, essays, and problem sets across courses with priority tags, grade weights, overdue alerts, and .ics calendar syncing.",
      bg: "bg-surface-bright text-on-surface",
    },
    {
      icon: "calculate",
      badge: "GPA & Finals Target",
      title: "Grade Predictor & GPA Lab",
      desc: "Model weighted assessments and see the exact score needed on your final exam to hit your target grade across 4.0 GPA or 10.0 CGPA scales.",
      bg: "bg-secondary-container text-on-secondary-container",
    },
    {
      icon: "timer",
      badge: "Deep Focus",
      title: "Pomodoro + Soundscapes",
      desc: "Drift-free study timer linked directly to your subjects, ambient rain/café/brown-noise synthesis, mood journaling, and 28-day streak heatmaps.",
      bg: "bg-tertiary-container text-on-tertiary-container",
    },
  ];

  return (
    <>
      <header className="w-full border-b-4 border-on-surface shadow-[6px_6px_0px_0px_var(--ink)] bg-surface z-50 relative">
        <div className="flex justify-between items-center px-6 md:px-8 py-4">
          <Link
            href="/"
            className="font-headline-lg text-headline-lg italic uppercase text-primary -rotate-2 hover:-rotate-1 hover:scale-105 transition-transform"
          >
            INKQUEST
          </Link>
          <nav className="hidden md:flex gap-6 items-center">
            <Link
              href={isSignedIn ? "/today" : "/auth"}
              className="font-label-mono text-label-mono text-on-surface hover:text-primary font-bold"
            >
              Command Center
            </Link>
            <Link
              href={isSignedIn ? "/notebooks" : "/auth"}
              className="font-label-mono text-label-mono text-on-surface hover:text-primary font-bold"
            >
              Study Plans
            </Link>
            <Link
              href={isSignedIn ? "/assignments" : "/auth"}
              className="font-label-mono text-label-mono text-on-surface hover:text-primary font-bold"
            >
              Assignments
            </Link>
            <Link
              href={isSignedIn ? "/grades" : "/auth"}
              className="font-label-mono text-label-mono text-on-surface hover:text-primary font-bold"
            >
              Grades &amp; GPA
            </Link>
          </nav>
          <div className="flex items-center gap-3">
            {isSignedIn ? (
              <Link
                href="/today"
                className="bg-primary text-white font-label-mono text-xs uppercase font-bold px-4 py-2 border-2 border-black-border brutal-shadow"
              >
                Open Workspace →
              </Link>
            ) : (
              <Link
                href="/auth"
                className="bg-primary text-white font-label-mono text-xs uppercase font-bold px-4 py-2 border-2 border-black-border brutal-shadow"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-grow flex flex-col items-center justify-center p-4 md:p-8 gap-14 mt-6 overflow-hidden">
        <section className="w-full max-w-6xl mx-auto flex flex-col items-center text-center gap-8 relative z-10 my-10">
          <div className="bg-surface-bright border-4 border-black-border brutal-shadow p-8 md:p-14 transform -rotate-1 relative group w-full max-w-4xl">
            <div className="absolute -top-6 -left-6 w-20 h-20 bg-tertiary-fixed rounded-full border-4 border-black-border -z-10" />
            <div className="absolute -bottom-6 -right-6 w-28 h-28 bg-primary-fixed border-4 border-black-border transform rotate-12 -z-10" />

            <span className="inline-block bg-zap text-[#141414] font-label-mono text-xs font-bold uppercase px-3 py-1 border-2 border-black-border mb-4">
              All-In-One Student Operating System
            </span>

            <h1 className="font-display-xl text-4xl sm:text-5xl md:text-7xl uppercase text-on-surface mb-6 font-black leading-none">
              <span className="text-primary">MASTER EVERY</span>
              <br />
              SEMESTER &amp; EXAM
            </h1>

            <p className="font-body-lg text-body-lg text-on-surface-variant max-w-2xl mx-auto mb-8">
              Upload your syllabus PDFs, auto-build exam-aware schedules, drill SM-2 flashcards and practice quizzes, track assignments, and forecast your GPA — ready out of the box with optional Gemini AI.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4">
              {isSignedIn ? (
                <>
                  <Link
                    href="/today"
                    className="bg-primary-container text-on-primary-container border-4 border-black-border brutal-shadow font-headline-md text-headline-md px-8 py-4 uppercase tracking-wider hover:rotate-1 hover:scale-105 transition-transform"
                  >
                    OPEN TODAY&apos;S PLAN →
                  </Link>
                  <Link
                    href="/notebooks/new"
                    className="bg-zap text-[#141414] border-4 border-black-border brutal-shadow font-headline-md text-headline-md px-8 py-4 uppercase tracking-wider hover:-rotate-1 hover:scale-105 transition-transform"
                  >
                    + NEW STUDY PLAN
                  </Link>
                </>
              ) : (
                <>
                  <DemoSignInButton label="⚡ TRY LIVE STUDENT DEMO" />
                  <Link
                    href="/auth"
                    className="bg-primary-container text-on-primary-container border-4 border-black-border brutal-shadow font-headline-md text-headline-md px-8 py-4 uppercase tracking-wider hover:rotate-1 hover:scale-105 transition-transform"
                  >
                    SIGN IN / CREATE ACCOUNT
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="w-full max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 z-10 pb-12">
          {pillars.map((p) => (
            <div
              key={p.title}
              className={`${p.bg} border-4 border-black-border brutal-shadow p-6 flex flex-col gap-3 transition-transform hover:-translate-y-1`}
            >
              <div className="flex items-center justify-between">
                <span className="material-symbols-outlined text-3xl">{p.icon}</span>
                <span className="bg-surface text-on-surface font-label-mono text-xs border-2 border-black-border px-2.5 py-0.5 uppercase font-bold">
                  {p.badge}
                </span>
              </div>
              <h3 className="font-headline-md text-xl uppercase border-b-2 border-black-border pb-2">
                {p.title}
              </h3>
              <p className="font-body-md text-sm leading-relaxed flex-grow">{p.desc}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="w-full border-t-4 border-on-surface mt-auto halftone-bg bg-surface-container-highest z-50">
        <div className="w-full py-8 px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="font-headline-md text-headline-md text-primary">INKQUEST</div>
          <div className="flex flex-wrap gap-6 items-center">
            <Link href={isSignedIn ? "/today" : "/auth"} className="font-label-mono text-label-mono text-on-surface-variant hover:text-primary">
              Today
            </Link>
            <Link href={isSignedIn ? "/notebooks" : "/auth"} className="font-label-mono text-label-mono text-on-surface-variant hover:text-primary">
              Study Plans
            </Link>
            <Link href={isSignedIn ? "/assignments" : "/auth"} className="font-label-mono text-label-mono text-on-surface-variant hover:text-primary">
              Assignments
            </Link>
            <Link href={isSignedIn ? "/grades" : "/auth"} className="font-label-mono text-label-mono text-on-surface-variant hover:text-primary">
              Grades
            </Link>
            <Link href={isSignedIn ? "/pomodoro" : "/auth"} className="font-label-mono text-label-mono text-on-surface-variant hover:text-primary">
              Focus Lab
            </Link>
          </div>
          <div className="font-label-mono text-label-mono text-on-surface">
            © 2026 INKQUEST — STUDENT STUDY OS
          </div>
        </div>
      </footer>
    </>
  );
}
