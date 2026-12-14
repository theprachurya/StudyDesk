"use client";

import { useState, useEffect } from "react";
import { Panel } from "@/components/comic/Panel";
import { getLocalPastDays } from "@/lib/dates";

interface StreaksStats {
  wellnessScore: number;
  focusSessions: number;
  focusMinutes: number;
  breakCount: number;
  currentStreakDays: number;
  total28DayMinutes: number;
  avgQuizAccuracy: number | null;
  quizCount: number;
  dailyGoalMinutes?: number;
}

interface SubjectBreakdownItem {
  subject: string;
  minutes: number;
}

export default function StreaksPage() {
  const [stats, setStats] = useState<StreaksStats | null>(null);
  const [heatmap, setHeatmap] = useState<Record<string, number>>({});
  const [subjectBreakdown, setSubjectBreakdown] = useState<SubjectBreakdownItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoreMsg, setRestoreMsg] = useState("");

  const fetchStats = async () => {
    try {
      const res = await fetch("/api/streaks");
      if (res.ok) {
        const data = (await res.json()) as {
          stats?: StreaksStats;
          heatmap?: Record<string, number>;
          subjectBreakdown?: SubjectBreakdownItem[];
        };
        if (data.stats) setStats(data.stats);
        if (data.heatmap) setHeatmap(data.heatmap);
        if (data.subjectBreakdown) setSubjectBreakdown(data.subjectBreakdown);
      }
    } catch (err) {
      console.error("Failed to fetch streaks", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetch("/api/streaks");
        if (res.ok && !ignore) {
          const data = (await res.json()) as {
            stats?: StreaksStats;
            heatmap?: Record<string, number>;
            subjectBreakdown?: SubjectBreakdownItem[];
          };
          if (data.stats) setStats(data.stats);
          if (data.heatmap) setHeatmap(data.heatmap);
          if (data.subjectBreakdown) setSubjectBreakdown(data.subjectBreakdown);
        }
      } catch (err) {
        console.error("Failed to fetch streaks", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void init();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreMsg("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as {
        imported?: { notebooks: number; flashcards: number; assignments: number; gradeCourses: number };
        error?: string;
      };
      if (res.ok && data.imported) {
        setRestoreMsg(
          `Restored ${data.imported.notebooks} plans, ${data.imported.flashcards} flashcards, ${data.imported.assignments} tasks, and ${data.imported.gradeCourses} courses!`,
        );
        await fetchStats();
      } else {
        setRestoreMsg(data.error || "Invalid backup file.");
      }
    } catch {
      setRestoreMsg("Failed to parse JSON backup file.");
    } finally {
      e.target.value = "";
    }
  }

  const pastDays = getLocalPastDays(28);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 flex flex-col gap-8">
      <header className="flex flex-col md:flex-row justify-between md:items-end gap-4">
        <h1 className="font-display-xl text-4xl md:text-5xl text-primary -skew-x-2 uppercase border-b-4 border-black-border pb-3 inline-block">
          Study Analytics
        </h1>
        <div className="flex flex-wrap gap-3">
          <a
            href="/api/export"
            download="inkquest_export.csv"
            className="font-label-mono text-xs uppercase font-bold border-4 border-black-border bg-tertiary text-on-tertiary px-4 py-2 brutal-shadow sticker-hover flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">download</span>
            Export CSV
          </a>
          <a
            href="/api/export?format=json"
            download="inkquest_workspace_backup.json"
            className="font-label-mono text-xs uppercase font-bold border-4 border-black-border bg-secondary text-white px-4 py-2 brutal-shadow sticker-hover flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">data_object</span>
            Backup JSON
          </a>
          <label className="cursor-pointer font-label-mono text-xs uppercase font-bold border-4 border-black-border bg-zap text-[#141414] px-4 py-2 brutal-shadow sticker-hover flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base">upload</span>
            Restore JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleRestoreBackup(e)}
              className="hidden"
            />
          </label>
        </div>
      </header>

      {restoreMsg && (
        <div className="border-4 border-black-border bg-streak/25 p-3 font-label-mono text-xs font-bold uppercase">
          {restoreMsg}
        </div>
      )}

      {loading ? (
        <Panel color="var(--paper)" className="text-center py-12">
          <h2 className="font-headline-lg text-2xl uppercase animate-pulse">Calculating Analytics...</h2>
        </Panel>
      ) : (
        <div className="space-y-8">
          {/* Top KPI Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Panel color="var(--primary)" className="text-white p-6 flex flex-col items-center justify-center">
              <h2 className="font-headline-md text-xl uppercase mb-2">Wellness Score</h2>
              <div className="font-display-xl text-7xl leading-none">{stats?.wellnessScore || 0}</div>
              <div className="font-label-mono text-xs font-bold mt-3 uppercase bg-[#141414] text-white px-3 py-1">
                {stats?.currentStreakDays || 0}-Day Active Streak
              </div>
            </Panel>

            <Panel color="var(--paper)" className="text-on-surface p-6">
              <h2 className="font-headline-md text-xl uppercase mb-4 border-b-4 border-black-border pb-2">
                Today&apos;s Focus
              </h2>
              <div className="flex flex-col gap-3 font-body-md font-bold">
                <div className="flex justify-between border-b-2 border-dashed border-black-border pb-1.5">
                  <span className="uppercase">Focus Sessions</span>
                  <span className="bg-zap text-[#141414] border border-black-border px-2 py-0.5 font-label-mono text-xs">
                    {stats?.focusSessions || 0}
                  </span>
                </div>
                <div className="flex justify-between border-b-2 border-dashed border-black-border pb-1.5">
                  <span className="uppercase">Focus Minutes</span>
                  <span className="bg-zap text-[#141414] border border-black-border px-2 py-0.5 font-label-mono text-xs">
                    {stats?.focusMinutes || 0} / {stats?.dailyGoalMinutes || 90}m
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="uppercase">28-Day Total</span>
                  <span className="bg-secondary text-white border border-black-border px-2 py-0.5 font-label-mono text-xs">
                    {Math.round(((stats?.total28DayMinutes || 0) / 60) * 10) / 10}h
                  </span>
                </div>
              </div>
            </Panel>

            <Panel color="var(--paper)" className="text-on-surface p-6">
              <h2 className="font-headline-md text-xl uppercase mb-4 border-b-4 border-black-border pb-2">
                Quiz Mastery
              </h2>
              <div className="flex flex-col gap-3 font-body-md font-bold">
                <div className="flex justify-between border-b-2 border-dashed border-black-border pb-1.5">
                  <span className="uppercase">Avg Quiz Accuracy</span>
                  <span className="bg-streak text-[#141414] border border-black-border px-2 py-0.5 font-label-mono text-xs">
                    {stats?.avgQuizAccuracy !== null && stats?.avgQuizAccuracy !== undefined
                      ? `${stats.avgQuizAccuracy}%`
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between border-b-2 border-dashed border-black-border pb-1.5">
                  <span className="uppercase">Quizzes Graded</span>
                  <span className="font-label-mono text-sm">{stats?.quizCount || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="uppercase">Breaks Logged</span>
                  <span className="font-label-mono text-sm">{stats?.breakCount || 0}</span>
                </div>
              </div>
            </Panel>
          </div>

          {/* Per-Subject Focus Hours */}
          {subjectBreakdown.length > 0 && (
            <Panel color="var(--paper)" className="p-6 space-y-4">
              <h2 className="font-headline-md text-2xl uppercase border-b-4 border-black-border pb-2">
                Focus Time by Subject (Last 28 Days)
              </h2>
              <div className="space-y-3">
                {subjectBreakdown.map((item) => {
                  const maxMins = Math.max(...subjectBreakdown.map((x) => x.minutes), 1);
                  const pct = Math.round((item.minutes / maxMins) * 100);
                  return (
                    <div key={item.subject} className="space-y-1">
                      <div className="flex justify-between font-label-mono text-xs font-bold uppercase">
                        <span>{item.subject}</span>
                        <span>{item.minutes} mins</span>
                      </div>
                      <div className="h-4 w-full bg-surface border-2 border-black-border">
                        <div className="h-full bg-secondary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}

          {/* Streak Heatmap Panel */}
          <Panel color="var(--paper)" className="p-6">
            <h2 className="font-headline-md text-2xl uppercase mb-6 border-b-4 border-black-border pb-2 inline-block -skew-x-2 bg-zap text-[#141414] px-4 py-1">
              28-Day Consistency Heatmap
            </h2>
            <div className="grid grid-cols-7 gap-2.5 md:gap-3">
              {pastDays.map((day) => {
                const minutes = heatmap[day] || 0;
                let bg = "bg-surface-container text-on-surface";
                if (minutes > 0 && minutes <= 25) bg = "bg-[#B0E57C] text-[#141414]";
                else if (minutes > 25 && minutes <= 60) bg = "bg-[#79D62F] text-[#141414]";
                else if (minutes > 60) bg = "bg-[#39FF14] text-[#141414]";

                return (
                  <div
                    key={day}
                    title={`${day}: ${minutes} minutes`}
                    className={`aspect-square border-4 border-black-border ${bg} flex flex-col items-center justify-center font-bold text-xs shadow-[2px_2px_0px_0px_var(--ink)]`}
                  >
                    <span className="font-label-mono text-[10px] sm:text-xs">
                      {minutes > 0 ? `${minutes}m` : day.slice(8)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between mt-4 font-label-mono text-xs uppercase font-bold text-on-surface-variant px-1">
              <span>4 Weeks Ago</span>
              <span>Today</span>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
