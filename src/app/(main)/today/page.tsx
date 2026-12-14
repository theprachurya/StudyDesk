"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/comic/Panel";
import type { AssignmentRecord } from "@/lib/assignments";
import type { ScheduleBlock } from "@/lib/planner";
import { daysUntilDate } from "@/lib/dates";

interface TodayPayload {
  today: string;
  notebookCount: number;
  todayBlocks: Array<{
    notebookId: string;
    notebookTitle: string;
    blockKey: string;
    completed: boolean;
    block: ScheduleBlock;
  }>;
  missedBlocksCount: number;
  upcomingExams: Array<{
    notebookId: string;
    notebookTitle: string;
    subject: string;
    examDate: string;
    daysRemaining: number;
  }>;
  totalDueFlashcards: number;
  flashcardDecks: Array<{
    notebookId: string;
    notebookTitle: string;
    dueCount: number;
  }>;
  openAssignments: AssignmentRecord[];
  streakDays: number;
  todayMinutes: number;
  dailyGoalMinutes?: number;
  semesterGpa?: {
    gpa4: number;
    cgpa10: number;
    totalCredits: number;
    gradedCredits: number;
  } | null;
}

export default function TodayCommandCenterPage() {
  const [data, setData] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const loadToday = useCallback(async () => {
    try {
      const res = await fetch("/api/today");
      if (res.ok) {
        const json = (await res.json()) as TodayPayload;
        setData(json);
      }
    } catch (err) {
      console.error("Failed to load Today command center:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetch("/api/today");
        if (!ignore && res.ok) {
          const json = (await res.json()) as TodayPayload;
          setData(json);
        }
      } catch (err) {
        console.error("Failed to load Today command center:", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void init();
    return () => {
      ignore = true;
    };
  }, []);

  async function toggleBlock(notebookId: string, blockKey: string) {
    if (!data) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            todayBlocks: prev.todayBlocks.map((b) =>
              b.notebookId === notebookId && b.blockKey === blockKey
                ? { ...b, completed: !b.completed }
                : b,
            ),
          }
        : prev,
    );
    try {
      await fetch(`/api/notebooks/${notebookId}/toggle-block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockKey }),
      });
    } catch {
      void loadToday();
    }
  }

  async function handleSeedSample() {
    setSeeding(true);
    try {
      const res = await fetch("/api/today", { method: "POST" });
      if (res.ok) {
        await loadToday();
      }
    } finally {
      setSeeding(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto py-16 text-center">
        <Panel color="var(--paper)" className="p-10">
          <h2 className="font-headline-lg text-2xl uppercase animate-pulse">
            Loading Today&apos;s Command Center...
          </h2>
        </Panel>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-4xl mx-auto py-12">
        <Panel color="var(--paper)" className="p-8 text-center">
          <p className="font-body-md font-bold">Unable to load your daily workspace.</p>
        </Panel>
      </div>
    );
  }

  const completedToday = data.todayBlocks.filter((b) => b.completed).length;

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      {/* Header + Quick Metrics */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 bg-zap text-[#141414] font-label-mono text-xs font-bold uppercase border-2 border-black-border -skew-x-2 mb-2">
            {data.today} · Student Command Center
          </span>
          <h1 className="font-display-xl text-4xl md:text-5xl text-primary -skew-x-2 uppercase tracking-tight">
            TODAY&apos;S MISSION
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          {data.totalDueFlashcards > 0 && (
            <Link
              href="/review"
              className="bg-zap text-[#141414] font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
            >
              ⚡ Review All Due ({data.totalDueFlashcards})
            </Link>
          )}
          <Link
            href="/notebooks/new"
            className="bg-pow text-white font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
          >
            + New Study Plan
          </Link>
          <Link
            href="/pomodoro"
            className="bg-secondary text-white font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
          >
            Launch Focus Timer
          </Link>
        </div>
      </div>

      {/* Empty Workspace Onboarding */}
      {data.notebookCount === 0 && (
        <Panel color="var(--paper)" className="border-4 border-black-border p-8 text-center space-y-4">
          <h2 className="font-display-xl text-3xl uppercase text-primary">Welcome to InkQuest!</h2>
          <p className="font-body-md text-on-surface-variant max-w-2xl mx-auto">
            Create your first exam study plan from a syllabus PDF or lecture notes, or load a ready-made sample semester (CS301 &amp; MATH204) to explore every tool immediately.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <button
              type="button"
              onClick={() => void handleSeedSample()}
              disabled={seeding}
              className="bg-zap text-[#141414] font-headline-md px-6 py-3 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2 disabled:opacity-50"
            >
              {seeding ? "Loading Sample Courses..." : "⚡ Load Sample Student Workspace"}
            </button>
            <Link
              href="/notebooks/new"
              className="bg-primary text-white font-headline-md px-6 py-3 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
            >
              Create Custom Plan
            </Link>
          </div>
        </Panel>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Panel color="var(--paper)" className="p-4">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">Today&apos;s Blocks</div>
          <div className="font-display-xl text-3xl text-primary mt-1">
            {completedToday}/{data.todayBlocks.length}
          </div>
          <div className="font-label-mono text-xs text-on-surface-variant mt-1">Sessions checked off</div>
        </Panel>

        <Panel color="var(--paper)" className="p-4">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">Due Flashcards</div>
          <div className="font-display-xl text-3xl text-secondary mt-1">{data.totalDueFlashcards}</div>
          <div className="font-label-mono text-xs text-on-surface-variant mt-1">
            <Link href="/review" className="underline text-primary font-bold">
              Drill All Due →
            </Link>
          </div>
        </Panel>

        <Panel color="var(--paper)" className="p-4">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">Open Tasks</div>
          <div className="font-display-xl text-3xl text-on-surface mt-1">{data.openAssignments.length}</div>
          <div className="font-label-mono text-xs text-on-surface-variant mt-1">
            <Link href="/assignments" className="underline text-primary">Manage Board →</Link>
          </div>
        </Panel>

        <Panel color="var(--paper)" className="p-4">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">
            Daily Goal ({data.todayMinutes}/{data.dailyGoalMinutes ?? 90}m)
          </div>
          <div className="font-display-xl text-3xl text-streak mt-1">{data.streakDays}d</div>
          <div className="h-2.5 w-full bg-background border-2 border-black-border mt-1.5">
            <div
              className="h-full bg-streak transition-all"
              style={{
                width: `${Math.min(100, Math.round((data.todayMinutes / Math.max(15, data.dailyGoalMinutes ?? 90)) * 100))}%`,
              }}
            />
          </div>
          {data.semesterGpa && data.semesterGpa.gradedCredits > 0 && (
            <div className="font-label-mono text-[11px] text-on-surface-variant mt-1">
              <Link href="/grades" className="underline">
                GPA {data.semesterGpa.gpa4.toFixed(2)} · CGPA {data.semesterGpa.cgpa10.toFixed(2)}
              </Link>
            </div>
          )}
        </Panel>
      </div>

      {/* Missed blocks alert */}
      {data.missedBlocksCount > 0 && (
        <div className="border-4 border-black-border bg-zap text-[#141414] p-4 brutal-shadow flex flex-wrap items-center justify-between gap-3">
          <div className="font-body-md font-bold">
            You have <strong>{data.missedBlocksCount}</strong> incomplete study block{data.missedBlocksCount === 1 ? "" : "s"} from earlier days. Open a plan to auto-reschedule them into upcoming days!
          </div>
          <Link
            href="/notebooks"
            className="bg-[#141414] text-white font-label-mono text-xs uppercase font-bold px-4 py-2 border-2 border-black-border"
          >
            Open Plans →
          </Link>
        </div>
      )}

      {/* Main 2-column Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Today's Schedule */}
        <div className="lg:col-span-7 space-y-4">
          <Panel color="var(--paper)" className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b-4 border-black-border pb-3">
              <h2 className="font-headline-lg text-2xl uppercase -skew-x-2">Today&apos;s Study Queue</h2>
              <Link href="/notebooks" className="font-label-mono text-xs uppercase font-bold text-primary hover:underline">
                All Plans →
              </Link>
            </div>

            {data.todayBlocks.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="font-body-md font-bold text-on-surface-variant">
                  No study blocks scheduled for today ({data.today}).
                </p>
                <Link
                  href="/notebooks/new"
                  className="inline-block bg-primary text-white font-label-mono text-xs uppercase font-bold px-4 py-2 border-2 border-black-border"
                >
                  Schedule Study Plan
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {data.todayBlocks.map((item, idx) => (
                  <div
                    key={`${item.notebookId}-${item.blockKey}-${idx}`}
                    className={`border-4 border-black-border p-3 flex flex-wrap items-center gap-3 transition-colors ${
                      item.completed ? "bg-streak/20 opacity-80" : "bg-surface"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void toggleBlock(item.notebookId, item.blockKey)}
                      aria-label={`Mark ${item.block.task} complete`}
                      className={`w-8 h-8 shrink-0 border-4 border-black-border flex items-center justify-center ${
                        item.completed ? "bg-streak text-[#141414]" : "bg-background"
                      }`}
                    >
                      {item.completed && <span className="material-symbols-outlined font-black text-lg">check</span>}
                    </button>

                    <div className="flex-1 min-w-[200px]">
                      <div className={`font-headline-md text-base uppercase ${item.completed ? "line-through" : ""}`}>
                        {item.block.task}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1 font-label-mono text-xs">
                        <span className="bg-zap text-[#141414] border border-black-border px-1.5 py-0.5 font-bold">
                          {item.block.start_time}–{item.block.end_time}
                        </span>
                        <span className="bg-secondary text-white border border-black-border px-1.5 py-0.5 font-bold">
                          {item.block.subject}
                        </span>
                        <Link href={`/notebooks/${item.notebookId}`} className="text-on-surface-variant underline">
                          {item.notebookTitle}
                        </Link>
                      </div>
                    </div>

                    <Link
                      href={`/pomodoro?notebookId=${encodeURIComponent(item.notebookId)}&subject=${encodeURIComponent(item.block.subject)}&task=${encodeURIComponent(item.block.task)}`}
                      className="bg-pow text-white font-label-mono text-xs uppercase font-bold px-3 py-1.5 border-2 border-black-border hover:brightness-110 shrink-0"
                    >
                      Focus →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Upcoming Exams */}
          <Panel color="var(--paper)" className="p-6 space-y-4">
            <h2 className="font-headline-lg text-2xl uppercase -skew-x-2 border-b-4 border-black-border pb-3">
              Upcoming Exam Countdowns
            </h2>
            {data.upcomingExams.length === 0 ? (
              <p className="font-body-md text-sm text-on-surface-variant">
                No exam dates set within the next 45 days. Add exam dates when creating or editing a plan!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.upcomingExams.map((ex, idx) => (
                  <Link
                    key={`${ex.notebookId}-${ex.subject}-${idx}`}
                    href={`/notebooks/${ex.notebookId}`}
                    className="border-4 border-black-border p-3 bg-surface hover:bg-surface-container flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-headline-md text-base uppercase">{ex.subject}</div>
                      <div className="font-label-mono text-xs text-on-surface-variant">
                        {ex.notebookTitle} · {ex.examDate}
                      </div>
                    </div>
                    <span
                      className={`font-label-mono text-xs font-bold px-2.5 py-1 border-2 border-black-border shrink-0 ${
                        ex.daysRemaining <= 3
                          ? "bg-pow text-white"
                          : ex.daysRemaining <= 7
                          ? "bg-zap text-[#141414]"
                          : "bg-secondary text-white"
                      }`}
                    >
                      {ex.daysRemaining === 0 ? "TODAY" : `${ex.daysRemaining}D`}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Right: Due SM-2 Decks + Open Assignments */}
        <div className="lg:col-span-5 space-y-4">
          <Panel color="var(--paper)" className="p-6 space-y-4">
            <h2 className="font-headline-lg text-2xl uppercase -skew-x-2 border-b-4 border-black-border pb-3">
              SM-2 Active Recall Due
            </h2>
            {data.flashcardDecks.length === 0 ? (
              <p className="font-body-md text-sm text-on-surface-variant">
                All caught up on due spaced-repetition cards!
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.flashcardDecks.map((deck) => (
                  <div
                    key={deck.notebookId}
                    className="border-4 border-black-border p-3 bg-surface flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-headline-md text-sm uppercase">{deck.notebookTitle}</div>
                      <div className="font-label-mono text-xs text-primary font-bold">
                        {deck.dueCount} cards due now
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href={`/notebooks/${deck.notebookId}/flashcards`}
                        className="bg-secondary text-white font-label-mono text-xs uppercase font-bold px-3 py-1.5 border-2 border-black-border"
                      >
                        Drill
                      </Link>
                      <Link
                        href={`/notebooks/${deck.notebookId}/quiz`}
                        className="bg-zap text-[#141414] font-label-mono text-xs uppercase font-bold px-3 py-1.5 border-2 border-black-border"
                      >
                        Quiz
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel color="var(--paper)" className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b-4 border-black-border pb-3">
              <h2 className="font-headline-lg text-2xl uppercase -skew-x-2">Deadlines &amp; Tasks</h2>
              <Link href="/assignments" className="font-label-mono text-xs uppercase font-bold text-primary hover:underline">
                Board →
              </Link>
            </div>
            {data.openAssignments.length === 0 ? (
              <p className="font-body-md text-sm text-on-surface-variant">
                Zero pending assignments. Add labs, essays, or problem sets in the Tasks board.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.openAssignments.slice(0, 5).map((asgn) => {
                  const days = daysUntilDate(asgn.dueDate);
                  const overdue = days !== null && days < 0;
                  return (
                    <Link
                      key={asgn.id}
                      href="/assignments"
                      className="block border-4 border-black-border p-3 bg-surface hover:bg-surface-container"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="font-headline-md text-sm uppercase">{asgn.title}</div>
                        <span
                          className={`font-label-mono text-[11px] font-bold px-2 py-0.5 border border-black-border shrink-0 ${
                            overdue
                              ? "bg-pow text-white"
                              : days !== null && days <= 2
                              ? "bg-zap text-[#141414]"
                              : "bg-surface-container text-on-surface"
                          }`}
                        >
                          {overdue ? `${Math.abs(days!)}d late` : days === 0 ? "Due Today" : asgn.dueDate}
                        </span>
                      </div>
                      <div className="font-label-mono text-xs text-on-surface-variant mt-1">
                        {asgn.course} {asgn.weightPct ? `· ${asgn.weightPct}% grade weight` : ""}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
