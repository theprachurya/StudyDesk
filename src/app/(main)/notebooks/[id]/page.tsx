"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Panel } from "@/components/comic/Panel";
import { toLocalYyyyMmDd } from "@/lib/dates";
import {
  blockCompletionKey,
  computePlanAnalytics,
  type NotebookRecord,
  type ScheduleBlock,
} from "@/lib/planner";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";

const FullCalendar = dynamic(
  () => import("@fullcalendar/react").then((mod) => mod.default),
  { ssr: false, loading: () => <div className="p-8 text-center font-headline-md">Loading Calendar...</div> },
);

interface VideoItem {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
}

interface CuratedVideoSearch {
  label: string;
  url: string;
}

export default function PlanPage() {
  const params = useParams();
  const questId = params.id as string;

  const [notebook, setNotebook] = useState<NotebookRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "calendar" | "raw">("list");
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [curatedSearches, setCuratedSearches] = useState<CuratedVideoSearch[]>([]);
  const [videoNotice, setVideoNotice] = useState("");
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [activeVideoSubject, setActiveVideoSubject] = useState<string>("");
  const [repairing, setRepairing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [statusBanner, setStatusBanner] = useState("");
  const [completedBlocks, setCompletedBlocks] = useState<string[]>([]);
  const [movingBlock, setMovingBlock] = useState<{ date: string; index: number } | null>(null);
  const [moveTargetDate, setMoveTargetDate] = useState("");

  // Add study block form
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [newDate, setNewDate] = useState(() => toLocalYyyyMmDd(new Date()));
  const [newStart, setNewStart] = useState("18:00");
  const [newEnd, setNewEnd] = useState("19:00");
  const [newSubject, setNewSubject] = useState("");
  const [newTask, setNewTask] = useState("");

  useEffect(() => {
    async function loadNotebook() {
      try {
        const res = await fetch(`/api/notebooks/${questId}`);
        if (res.ok) {
          const data = (await res.json()) as { notebook?: NotebookRecord };
          if (data.notebook) {
            setNotebook(data.notebook);
            setCompletedBlocks(
              Array.isArray(data.notebook.completedBlocks) ? data.notebook.completedBlocks : [],
            );
            if (data.notebook.subjects?.length > 0) {
              setActiveVideoSubject(data.notebook.subjects[0]);
              setNewSubject(data.notebook.subjects[0]);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load notebook:", err);
      } finally {
        setLoading(false);
      }
    }
    void loadNotebook();
  }, [questId]);

  async function fetchVideos(topic: string) {
    setLoadingVideos(true);
    setVideoNotice("");
    setCuratedSearches([]);
    try {
      const res = await fetch(`/api/videos?topic=${encodeURIComponent(topic)}`);
      const data = (await res.json()) as {
        videos?: VideoItem[];
        curatedSearches?: CuratedVideoSearch[];
        message?: string;
        error?: string;
      };
      if (res.ok) {
        setVideos(data.videos || []);
        setCuratedSearches(data.curatedSearches || []);
        if (data.message) setVideoNotice(data.message);
      } else {
        setVideoNotice(data.error || "Unable to query YouTube right now.");
      }
    } catch (err) {
      console.error("Failed to fetch videos:", err);
      setVideoNotice("Network error querying video search.");
    } finally {
      setLoadingVideos(false);
    }
  }

  async function handleRepairPlan() {
    setRepairing(true);
    setStatusBanner("");
    try {
      const res = await fetch("/api/plan/repair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notebookId: questId }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          schedule?: NotebookRecord["generatedSchedule"];
          guide?: string;
        };
        setNotebook((prev) =>
          prev
            ? {
                ...prev,
                generatedSchedule: data.schedule ?? prev.generatedSchedule,
                generatedGuide: data.guide || prev.generatedGuide,
              }
            : prev,
        );
        setStatusBanner("Schedule repaired & normalized across your date range.");
      } else {
        setStatusBanner("Failed to repair schedule.");
      }
    } catch (err) {
      console.error(err);
      setStatusBanner("Error repairing schedule.");
    } finally {
      setRepairing(false);
    }
  }

  async function handleAdaptiveReschedule() {
    setRescheduling(true);
    setStatusBanner("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reschedule_missed" }),
      });
      const data = (await res.json()) as {
        schedule?: NotebookRecord["generatedSchedule"];
        movedCount?: number;
        error?: string;
      };
      if (res.ok && data.schedule) {
        setNotebook((prev) => (prev ? { ...prev, generatedSchedule: data.schedule } : prev));
        setStatusBanner(
          data.movedCount
            ? `Adaptively rescheduled ${data.movedCount} incomplete past block${data.movedCount === 1 ? "" : "s"} into upcoming days.`
            : "No missed past blocks found — you are right on track!",
        );
      } else {
        setStatusBanner(data.error || "Unable to reschedule missed blocks.");
      }
    } finally {
      setRescheduling(false);
    }
  }

  async function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!newTask.trim()) return;
    const res = await fetch(`/api/notebooks/${questId}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add",
        date: newDate,
        block: {
          start_time: newStart,
          end_time: newEnd,
          subject: newSubject || notebook?.subjects?.[0] || "Study",
          task: newTask.trim(),
        },
      }),
    });
    const data = (await res.json()) as { schedule?: NotebookRecord["generatedSchedule"] };
    if (res.ok && data.schedule) {
      setNotebook((prev) => (prev ? { ...prev, generatedSchedule: data.schedule } : prev));
      setNewTask("");
      setShowAddBlock(false);
      setStatusBanner(`Added study block on ${newDate}.`);
    }
  }

  async function handleDeleteBlock(dateStr: string, index: number) {
    const res = await fetch(`/api/notebooks/${questId}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", date: dateStr, index }),
    });
    const data = (await res.json()) as {
      schedule?: NotebookRecord["generatedSchedule"];
      completedBlocks?: string[];
    };
    if (res.ok && data.schedule) {
      setNotebook((prev) => (prev ? { ...prev, generatedSchedule: data.schedule } : prev));
      if (Array.isArray(data.completedBlocks)) setCompletedBlocks(data.completedBlocks);
    }
  }

  async function handleMoveBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!movingBlock || !moveTargetDate) return;
    const res = await fetch(`/api/notebooks/${questId}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "move",
        date: movingBlock.date,
        index: movingBlock.index,
        targetDate: moveTargetDate,
      }),
    });
    const data = (await res.json()) as {
      schedule?: NotebookRecord["generatedSchedule"];
      completedBlocks?: string[];
    };
    if (res.ok && data.schedule) {
      setNotebook((prev) => (prev ? { ...prev, generatedSchedule: data.schedule } : prev));
      if (Array.isArray(data.completedBlocks)) setCompletedBlocks(data.completedBlocks);
      setStatusBanner(`Moved study block from ${movingBlock.date} to ${moveTargetDate}.`);
      setMovingBlock(null);
      setMoveTargetDate("");
    }
  }

  async function toggleTaskCompleted(key: string) {
    const previous = completedBlocks;
    const exists = previous.includes(key);
    const optimistic = exists ? previous.filter((k) => k !== key) : [...previous, key];
    setCompletedBlocks(optimistic);

    try {
      const res = await fetch(`/api/notebooks/${questId}/toggle-block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockKey: key }),
      });
      if (res.ok) {
        const data = (await res.json()) as { completedBlocks?: string[] };
        if (Array.isArray(data.completedBlocks)) {
          setCompletedBlocks(data.completedBlocks);
        }
      } else {
        setCompletedBlocks(previous);
      }
    } catch {
      setCompletedBlocks(previous);
    }
  }

  const scheduleObj = useMemo(() => {
    if (
      notebook &&
      typeof notebook.generatedSchedule === "object" &&
      notebook.generatedSchedule !== null &&
      !Array.isArray(notebook.generatedSchedule)
    ) {
      return notebook.generatedSchedule;
    }
    return {};
  }, [notebook]);

  const analytics = useMemo(
    () => computePlanAnalytics(scheduleObj, completedBlocks),
    [scheduleObj, completedBlocks],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Panel color="var(--paper)">
          <h2 className="font-headline-lg text-2xl uppercase animate-pulse">Loading Study Plan...</h2>
        </Panel>
      </div>
    );
  }

  if (!notebook) {
    return (
      <Panel color="var(--paper)" className="text-center py-12">
        <h2 className="font-display-xl text-3xl text-primary -skew-x-2 uppercase mb-4">Plan Not Found</h2>
        <p className="font-body-md">This study plan could not be retrieved from the database.</p>
      </Panel>
    );
  }

  const dates = Object.keys(scheduleObj).sort();
  const todayStr = toLocalYyyyMmDd(new Date());

  const calendarEvents = dates.flatMap((dateStr) => {
    const blocks: ScheduleBlock[] = scheduleObj[dateStr] || [];
    return blocks.map((b) => ({
      title: `${b.subject}: ${b.task}`,
      start: `${dateStr}T${b.start_time || "09:00"}:00`,
      end: `${dateStr}T${b.end_time || "10:00"}:00`,
      backgroundColor: "var(--bam)",
      borderColor: "var(--ink)",
      textColor: "#FFFFFF",
    }));
  });

  return (
    <div className="flex flex-col gap-6 pb-16">
      {notebook.generatedGuide && (
        <Panel color="var(--paper)" className="border-4 border-black-border brutal-shadow">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-3 border-b-4 border-black-border pb-2">
            <h2 className="font-headline-md text-2xl uppercase text-primary -skew-x-2">
              {notebook.title} — Study Guide
            </h2>
            <span className="font-label-mono text-xs uppercase font-bold text-on-surface-variant">
              {notebook.startDate} → {notebook.endDate}
            </span>
          </div>
          <p className="font-body-md text-base leading-relaxed whitespace-pre-wrap font-bold text-on-surface">
            {notebook.generatedGuide}
          </p>
        </Panel>
      )}

      {/* Progress & Subject Hours Breakdown */}
      <Panel color="var(--paper)" className="border-4 border-black-border brutal-shadow p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline-md text-xl uppercase text-on-surface">Plan Progress</h2>
            <p className="font-label-mono text-xs text-on-surface-variant">
              {analytics.completedSessions} of {analytics.totalSessions} sessions completed ·{" "}
              {analytics.totalHours}h total across {analytics.activeDays} study days
            </p>
          </div>
          <div className="font-display-xl text-3xl text-primary -skew-x-2">{analytics.progressPct}%</div>
        </div>

        <div className="h-5 w-full bg-background border-4 border-black-border">
          <div
            className="h-full bg-streak border-r-2 border-black-border transition-all"
            style={{ width: `${analytics.progressPct}%` }}
          />
        </div>

        {analytics.subjectBreakdown.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {analytics.subjectBreakdown.map((item) => (
              <span
                key={item.subject}
                className="font-label-mono text-xs uppercase bg-surface border-2 border-black-border px-2.5 py-1 font-bold"
              >
                {item.subject}: {item.hours}h
              </span>
            ))}
          </div>
        )}
      </Panel>

      {/* View Switcher & Schedule Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(["list", "calendar", "raw"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`px-4 py-2 font-headline-md uppercase border-4 border-black-border -skew-x-2 transition-transform ${
                viewMode === mode
                  ? "bg-zap text-[#141414] brutal-shadow scale-105"
                  : "bg-surface text-on-surface hover:bg-surface-variant"
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddBlock((p) => !p)}
            className="font-label-mono text-xs uppercase font-bold px-3 py-2 border-2 border-black-border bg-pow text-white"
          >
            {showAddBlock ? "Close Block Form" : "+ Add Session"}
          </button>
          <button
            type="button"
            onClick={() => void handleAdaptiveReschedule()}
            disabled={rescheduling}
            className="font-label-mono text-xs uppercase font-bold px-3 py-2 border-2 border-black-border bg-zap text-[#141414]"
          >
            {rescheduling ? "Rescheduling..." : "⚡ Reschedule Missed"}
          </button>
          <a
            href={`/api/notebooks/${questId}/export.ics`}
            className="font-label-mono text-xs uppercase px-3 py-2 border-2 border-black-border bg-secondary text-white font-bold"
          >
            Export .ICS
          </a>
          <a
            href={`/api/notebooks/${questId}/cheatsheet`}
            className="font-label-mono text-xs uppercase px-3 py-2 border-2 border-black-border bg-tertiary text-on-tertiary font-bold"
          >
            Cheat Sheet (.MD)
          </a>
          <button
            onClick={handleRepairPlan}
            disabled={repairing}
            className="font-label-mono text-xs uppercase px-3 py-2 border-2 border-black-border bg-surface text-on-surface font-bold"
          >
            {repairing ? "Repairing..." : "Repair Plan"}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="border-4 border-black-border bg-streak/25 p-3 font-label-mono text-xs font-bold uppercase">
          {statusBanner}
        </div>
      )}

      {showAddBlock && (
        <Panel color="var(--paper)" className="p-4">
          <form onSubmit={handleAddBlock} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Date</label>
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Start</label>
              <input
                type="time"
                required
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">End</label>
              <input
                type="time"
                required
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Subject</label>
              <select
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              >
                {(notebook.subjects || ["General"]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3 flex gap-2">
              <input
                required
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="Study task..."
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              />
              <button
                type="submit"
                className="bg-secondary text-white font-label-mono text-xs uppercase font-bold px-3 border-2 border-black-border shrink-0"
              >
                Add
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Schedule Panel */}
      <section>
        {viewMode === "list" && (
          <div className="bg-surface border-4 border-black-border brutal-shadow p-5 flex flex-col gap-6">
            {dates.length === 0 ? (
              <div className="text-center py-8">
                <p className="font-body-md text-lg font-bold mb-4">No scheduled time blocks found.</p>
                <button
                  onClick={handleRepairPlan}
                  className="bg-pow text-white px-6 py-2 border-4 border-black-border brutal-shadow font-headline-md uppercase -skew-x-2"
                >
                  Generate Fallback Schedule
                </button>
              </div>
            ) : (
              dates.map((dateStr) => {
                const blocks: ScheduleBlock[] = scheduleObj[dateStr] || [];
                const isToday = dateStr === todayStr;
                return (
                  <div key={dateStr} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline-md text-lg uppercase bg-primary text-on-primary px-3 py-1 border-2 border-black-border inline-block -skew-x-2">
                        {dateStr}
                      </h3>
                      {isToday && (
                        <span className="bg-zap text-[#141414] font-label-mono text-xs font-bold px-2 py-0.5 border-2 border-black-border">
                          TODAY
                        </span>
                      )}
                    </div>
                    {blocks.length === 0 ? (
                      <p className="font-label-mono text-xs uppercase text-on-surface-variant pl-2">
                        Rest / Off Day
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5 pl-1">
                        {blocks.map((item, idx) => {
                          const itemKey = blockCompletionKey(dateStr, item.start_time, item.subject);
                          const isDone = completedBlocks.includes(itemKey);

                          return (
                            <div
                              key={`${itemKey}-${idx}`}
                              className={`flex flex-wrap items-center gap-3 border-4 border-black-border p-3 transition-colors ${
                                isDone ? "bg-streak/20 opacity-80" : "bg-background hover:bg-surface-container"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => void toggleTaskCompleted(itemKey)}
                                aria-label={`Toggle ${item.task}`}
                                className={`w-8 h-8 shrink-0 border-4 border-black-border flex items-center justify-center -skew-x-2 ${
                                  isDone ? "bg-streak text-[#141414]" : "bg-surface"
                                }`}
                              >
                                {isDone && (
                                  <span className="material-symbols-outlined font-black text-xl">check</span>
                                )}
                              </button>

                              <div
                                onClick={() => void toggleTaskCompleted(itemKey)}
                                className="flex-1 min-w-[200px] cursor-pointer"
                              >
                                <div className={`font-headline-md text-base uppercase ${isDone ? "line-through opacity-70" : ""}`}>
                                  {item.task}
                                </div>
                                <div className="font-label-mono text-xs text-on-surface-variant flex flex-wrap gap-2 mt-1">
                                  <span className="bg-zap text-[#141414] px-1.5 py-0.5 border border-black-border font-bold">
                                    {item.start_time} - {item.end_time}
                                  </span>
                                  <span className="bg-secondary text-white px-1.5 py-0.5 border border-black-border font-bold">
                                    {item.subject}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                {movingBlock?.date === dateStr && movingBlock.index === idx ? (
                                  <form onSubmit={handleMoveBlock} className="flex items-center gap-1">
                                    <input
                                      type="date"
                                      required
                                      aria-label="Target reschedule date"
                                      value={moveTargetDate}
                                      onChange={(e) => setMoveTargetDate(e.target.value)}
                                      className="border-2 border-black-border px-1.5 py-0.5 text-xs bg-surface font-mono"
                                    />
                                    <button
                                      type="submit"
                                      className="bg-secondary text-white font-label-mono text-[11px] px-2 py-1 border-2 border-black-border uppercase font-bold"
                                    >
                                      Move
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMovingBlock(null)}
                                      className="bg-surface border-2 border-black-border px-1.5 py-1 text-[11px] font-bold"
                                    >
                                      ✕
                                    </button>
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMovingBlock({ date: dateStr, index: idx });
                                      setMoveTargetDate(dateStr);
                                    }}
                                    title="Move block to another date"
                                    className="border-2 border-black-border bg-surface text-on-surface px-2 py-1 font-label-mono text-xs font-bold hover:bg-zap hover:text-[#141414]"
                                  >
                                    Move
                                  </button>
                                )}
                                <Link
                                  href={`/pomodoro?notebookId=${encodeURIComponent(questId)}&subject=${encodeURIComponent(item.subject)}&task=${encodeURIComponent(item.task)}`}
                                  className="bg-pow text-white font-label-mono text-xs uppercase font-bold px-2.5 py-1 border-2 border-black-border"
                                >
                                  Focus →
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBlock(dateStr, idx)}
                                  title="Remove session"
                                  className="border-2 border-black-border bg-surface text-error px-2 py-1 font-label-mono text-xs font-bold hover:bg-error hover:text-white"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {viewMode === "calendar" && (
          <div className="bg-surface border-4 border-black-border brutal-shadow p-6">
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin]}
              initialView="dayGridMonth"
              headerToolbar={{
                left: "prev,next today",
                center: "title",
                right: "dayGridMonth,timeGridWeek",
              }}
              events={calendarEvents}
              height="auto"
            />
          </div>
        )}

        {viewMode === "raw" && (
          <div className="bg-surface border-4 border-black-border brutal-shadow p-6">
            <pre className="font-label-mono text-sm bg-[#141414] text-[#4ade80] p-4 overflow-x-auto border-2 border-black-border">
              {JSON.stringify(scheduleObj, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* Recommended Videos Panel */}
      <section>
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display-xl text-2xl md:text-3xl uppercase text-primary -skew-x-2">
            Recommended Videos
          </h2>
        </div>

        {notebook.subjects?.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-6 border-b-4 border-black-border pb-4">
            {notebook.subjects.map((sub) => (
              <button
                key={sub}
                onClick={() => {
                  setActiveVideoSubject(sub);
                  setVideos([]);
                }}
                className={`font-label-mono text-sm uppercase px-4 py-2 border-4 border-black-border font-bold transition-transform -skew-x-2 ${
                  activeVideoSubject === sub
                    ? "bg-primary text-white scale-105 brutal-shadow"
                    : "bg-surface text-on-surface hover:bg-surface-variant"
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {loadingVideos ? (
          <div className="p-8 text-center font-headline-md animate-pulse">
            Scanning YouTube for {activeVideoSubject} videos...
          </div>
        ) : videos.length === 0 ? (
          <Panel color="var(--paper)" className="text-center py-8 flex flex-col items-center gap-4">
            <p className="font-body-md font-bold max-w-xl">
              {videoNotice ||
                `Find curated tutorials for ${activeVideoSubject} via YouTube API or open direct study search links:`}
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => fetchVideos(activeVideoSubject)}
                className="bg-zap text-[#141414] font-headline-md text-base py-2.5 px-5 border-4 border-black-border brutal-shadow uppercase -skew-x-2"
              >
                Load Video Recs
              </button>
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(activeVideoSubject + " lecture tutorial")}`}
                target="_blank"
                rel="noreferrer"
                className="bg-surface text-on-surface font-headline-md text-base py-2.5 px-5 border-4 border-black-border brutal-shadow uppercase -skew-x-2"
              >
                Open YouTube Search ↗
              </a>
            </div>
            {curatedSearches.length > 0 && (
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                {curatedSearches.map((cs) => (
                  <a
                    key={cs.url}
                    href={cs.url}
                    target="_blank"
                    rel="noreferrer"
                    className="border-2 border-black-border bg-surface p-3 text-left font-label-mono text-xs font-bold hover:bg-zap hover:text-[#141414] transition-colors"
                  >
                    {cs.label} ↗
                  </a>
                ))}
              </div>
            )}
          </Panel>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {videos.map((vid) => (
              <Panel
                key={vid.videoId}
                hover
                className="p-0 flex flex-col bg-surface overflow-hidden border-4 border-black-border brutal-shadow"
              >
                <div
                  className="h-36 bg-cover bg-center border-b-4 border-black-border"
                  style={{ backgroundImage: `url(${vid.thumbnail})` }}
                />
                <div className="p-4 flex flex-col gap-2 flex-1">
                  <h3 className="font-headline-md text-base leading-tight uppercase line-clamp-2">
                    {vid.title}
                  </h3>
                  <div className="font-label-mono text-xs text-on-surface-variant uppercase flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs">smart_display</span>
                    {vid.channel}
                  </div>
                  <a
                    href={`https://www.youtube.com/watch?v=${vid.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-auto block text-center w-full border-4 border-black-border bg-pow text-white font-headline-md py-2 uppercase -skew-x-2 hover:brightness-110"
                  >
                    Watch Video
                  </a>
                </div>
              </Panel>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
