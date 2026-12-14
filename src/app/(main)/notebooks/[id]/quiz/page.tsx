"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Panel } from "@/components/comic/Panel";
import type { QuizAttemptRecord, QuizQuestion } from "@/lib/quiz";

export default function QuizPage() {
  const params = useParams();
  const questId = params.id as string;

  const [subjects, setSubjects] = useState<string[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [count, setCount] = useState(5);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [quizSource, setQuizSource] = useState("");
  const [submittedAttempt, setSubmittedAttempt] = useState<QuizAttemptRecord | null>(null);

  const [loadingHistory, setLoadingHistory] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sentMissedMsg, setSentMissedMsg] = useState("");
  const [sentMissedDone, setSentMissedDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [timedMode, setTimedMode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  const loadQuizData = useCallback(async () => {
    try {
      const res = await fetch(`/api/notebooks/${questId}/quiz`);
      if (res.ok) {
        const data = (await res.json()) as {
          subjects?: string[];
          attempts?: QuizAttemptRecord[];
        };
        setSubjects(data.subjects || []);
        setAttempts(data.attempts || []);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, [questId]);

  useEffect(() => {
    void loadQuizData();
  }, [loadQuizData]);

  useEffect(() => {
    if (!timedMode || questions.length === 0 || submittedAttempt || secondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [timedMode, questions.length, submittedAttempt, secondsLeft]);

  async function handleGenerateQuiz() {
    setGenerating(true);
    setSubmittedAttempt(null);
    setSentMissedMsg("");
    setSentMissedDone(false);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          subject: subjectFilter,
          difficulty,
          count,
        }),
      });
      const data = (await res.json()) as { questions?: QuizQuestion[]; source?: string; error?: string };
      if (res.ok && data.questions) {
        setQuestions(data.questions);
        setSelectedAnswers(new Array(data.questions.length).fill(-1));
        setQuizSource(data.source || "");
        if (timedMode) {
          setSecondsLeft(data.questions.length * 60);
        }
      } else {
        setErrorMsg(data.error || "Could not generate quiz questions.");
      }
    } catch {
      setErrorMsg("Network error generating practice quiz.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (questions.length === 0) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          subject: subjectFilter,
          difficulty,
          questions,
          selectedAnswers,
        }),
      });
      const data = (await res.json()) as { attempt?: QuizAttemptRecord; error?: string };
      if (res.ok && data.attempt) {
        setSubmittedAttempt(data.attempt);
        setAttempts((prev) => [data.attempt!, ...prev]);
      } else {
        setErrorMsg(data.error || "Could not grade quiz.");
      }
    } catch {
      setErrorMsg("Network error grading quiz.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendMissedToFlashcards() {
    if (sentMissedDone) return;
    setErrorMsg("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_missed_to_flashcards",
          questions,
          selectedAnswers,
        }),
      });
      const data = (await res.json()) as { addedCount?: number; error?: string };
      if (res.ok) {
        setSentMissedDone(true);
        setSentMissedMsg(
          data.addedCount
            ? `Added ${data.addedCount} missed question${data.addedCount === 1 ? "" : "s"} to your SM-2 Flashcard deck!`
            : "Missed items are already present in your SM-2 deck.",
        );
      } else {
        setErrorMsg(data.error || "Could not export missed questions.");
      }
    } catch {
      setErrorMsg("Network error adding missed flashcards.");
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Generator Controls */}
      <Panel color="var(--paper)" className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-black-border pb-3">
          <div>
            <h2 className="font-headline-lg text-2xl uppercase">Practice Quiz &amp; Exam Simulator</h2>
            <p className="font-body-md text-sm text-on-surface-variant">
              Test active recall on your subjects, syllabus notes, and uploaded materials. Send missed items straight into SM-2 spaced repetition.
            </p>
          </div>
          {quizSource && (
            <span className="bg-zap text-[#141414] border-2 border-black-border px-2.5 py-1 font-label-mono text-xs uppercase font-bold">
              Mode: {quizSource}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block font-label-mono text-xs uppercase font-bold mb-1">Subject</label>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-label-mono text-xs uppercase font-bold mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
              className="w-full border-4 border-black-border p-2.5 bg-surface font-bold uppercase"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div>
            <label className="block font-label-mono text-xs uppercase font-bold mb-1">Questions</label>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
            >
              <option value={4}>4 Questions</option>
              <option value={6}>6 Questions</option>
              <option value={10}>10 Questions</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerateQuiz()}
            disabled={generating}
            className="bg-pow text-white font-headline-md py-3 px-4 border-4 border-black-border brutal-shadow uppercase -skew-x-2 disabled:opacity-50"
          >
            {generating ? "Generating..." : "⚡ Start Practice Quiz"}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="flex items-center gap-2 font-label-mono text-xs font-bold uppercase cursor-pointer">
            <input
              type="checkbox"
              checked={timedMode}
              onChange={(e) => setTimedMode(e.target.checked)}
              className="w-4 h-4 accent-primary"
            />
            Timed Exam Mode (1 min / question)
          </label>
          {timedMode && questions.length > 0 && !submittedAttempt && (
            <span className={`font-label-mono text-sm font-bold px-3 py-1 border-2 border-black-border ${secondsLeft <= 30 ? "bg-pow text-white" : "bg-zap text-[#141414]"}`}>
              ⏱ {Math.floor(secondsLeft / 60).toString().padStart(2, "0")}:{(secondsLeft % 60).toString().padStart(2, "0")}
            </span>
          )}
        </div>
        {errorMsg && (
          <div className="border-2 border-black-border bg-pow text-white p-2.5 font-label-mono text-xs font-bold uppercase">
            {errorMsg}
          </div>
        )}
      </Panel>

      {/* Active Quiz Runner */}
      {questions.length > 0 && (
        <div className="space-y-4">
          {submittedAttempt && (
            <Panel color="var(--zap)" className="p-5 text-[#141414] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-label-mono text-xs uppercase font-bold">Attempt Graded</div>
                  <div className="font-display-xl text-4xl">
                    {submittedAttempt.score} / {submittedAttempt.total} ({submittedAttempt.accuracyPct}%)
                  </div>
                </div>
                {submittedAttempt.score < submittedAttempt.total && (
                  <button
                    type="button"
                    disabled={sentMissedDone}
                    onClick={() => void handleSendMissedToFlashcards()}
                    className="bg-[#141414] text-white font-label-mono text-xs uppercase font-bold px-4 py-2.5 border-2 border-black-border disabled:opacity-50"
                  >
                    {sentMissedDone ? "✓ Missed Cards Synced" : "+ Add Missed Questions to Flashcards"}
                  </button>
                )}
              </div>
              {submittedAttempt.weakSubjects.length > 0 && (
                <div className="font-label-mono text-xs font-bold uppercase">
                  Focus areas to review: {submittedAttempt.weakSubjects.join(", ")}
                </div>
              )}
              {sentMissedMsg && (
                <div className="bg-surface text-on-surface border-2 border-black-border p-2 font-label-mono text-xs font-bold">
                  {sentMissedMsg}
                </div>
              )}
            </Panel>
          )}

          {questions.map((q, qIdx) => {
            const picked = selectedAnswers[qIdx];
            const isGraded = Boolean(submittedAttempt);
            return (
              <Panel key={q.id} color="var(--paper)" className="p-5 space-y-3">
                <div className="flex justify-between items-center font-label-mono text-xs uppercase">
                  <span className="bg-secondary text-white px-2 py-0.5 border border-black-border font-bold">
                    Q{qIdx + 1} · {q.subject}
                  </span>
                  <span className="text-on-surface-variant">{q.type === "true_false" ? "True / False" : "Multiple Choice"}</span>
                </div>
                <h3 className="font-headline-md text-lg">{q.prompt}</h3>

                <div className="space-y-2">
                  {q.options.map((opt, oIdx) => {
                    const isPicked = picked === oIdx;
                    const isCorrect = oIdx === q.correctIndex;
                    let cls = "bg-surface text-on-surface hover:bg-surface-container";
                    if (isGraded) {
                      if (isCorrect) cls = "bg-streak text-[#141414] font-bold";
                      else if (isPicked && !isCorrect) cls = "bg-pow text-white";
                    } else if (isPicked) {
                      cls = "bg-zap text-[#141414] font-bold";
                    }

                    return (
                      <button
                        key={oIdx}
                        type="button"
                        disabled={isGraded}
                        onClick={() => {
                          setSelectedAnswers((prev) => {
                            const next = [...prev];
                            next[qIdx] = oIdx;
                            return next;
                          });
                        }}
                        className={`w-full text-left p-3 border-4 border-black-border transition-colors ${cls}`}
                      >
                        <span className="font-label-mono text-xs mr-2 font-bold">
                          {String.fromCharCode(65 + oIdx)}.
                        </span>
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {isGraded && (
                  <div className="border-2 border-black-border bg-surface-container p-3 font-body-md text-sm">
                    <strong>Rationale:</strong> {q.explanation}
                  </div>
                )}
              </Panel>
            );
          })}

          {!submittedAttempt && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSubmitQuiz()}
                disabled={submitting || selectedAnswers.some((a) => a === -1)}
                className="bg-secondary text-white font-headline-md text-lg px-8 py-3 border-4 border-black-border brutal-shadow uppercase disabled:opacity-50"
              >
                {submitting ? "Grading..." : "Submit & Grade Quiz"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Attempt History */}
      <Panel color="var(--paper)" className="p-6 space-y-3">
        <h3 className="font-headline-lg text-xl uppercase border-b-4 border-black-border pb-2">
          Past Quiz Attempts ({attempts.length})
        </h3>
        {loadingHistory ? (
          <p className="font-label-mono text-xs uppercase animate-pulse">Loading history...</p>
        ) : attempts.length === 0 ? (
          <p className="font-body-md text-sm text-on-surface-variant">
            No attempts recorded yet. Generate a quiz above to benchmark mastery!
          </p>
        ) : (
          <div className="space-y-2">
            {attempts.map((a) => {
              const isOpen = expandedAttemptId === a.id;
              return (
                <div key={a.id} className="border-2 border-black-border bg-surface">
                  <button
                    type="button"
                    onClick={() => setExpandedAttemptId(isOpen ? null : a.id)}
                    className="w-full p-3 flex flex-wrap items-center justify-between gap-2 font-label-mono text-xs text-left hover:bg-surface-container"
                  >
                    <div>
                      <strong className="uppercase">{a.subjectFilter === "all" ? "All Subjects" : a.subjectFilter}</strong>{" "}
                      · {a.difficulty.toUpperCase()} · {new Date(a.createdAt).toLocaleDateString()}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 border border-black-border font-bold ${
                          a.accuracyPct >= 75 ? "bg-streak text-[#141414]" : "bg-zap text-[#141414]"
                        }`}
                      >
                        {a.score}/{a.total} ({a.accuracyPct}%)
                      </span>
                      <span className="font-bold">{isOpen ? "▲" : "▼"}</span>
                    </div>
                  </button>
                  {isOpen && Array.isArray(a.questions) && (
                    <div className="border-t-2 border-black-border p-3 space-y-2 bg-surface-container">
                      {a.questions.map((q, qIdx) => {
                        const picked = a.selectedAnswers?.[qIdx];
                        const ok = picked === q.correctIndex;
                        return (
                          <div key={q.id || qIdx} className="text-xs border border-black-border bg-surface p-2 space-y-1">
                            <div className="flex justify-between gap-2 font-bold">
                              <span>Q{qIdx + 1}. {q.prompt}</span>
                              <span className={ok ? "text-streak" : "text-error"}>{ok ? "✓ Correct" : "✕ Missed"}</span>
                            </div>
                            <div className="font-label-mono text-[11px] text-on-surface-variant">
                              Answer: {q.options[q.correctIndex]} — {q.explanation}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
