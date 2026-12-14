"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SpeechBubble } from "@/components/comic/SpeechBubble";
import { Panel } from "@/components/comic/Panel";
import { useTimer } from "@/components/TimerProvider";
import { AMBIENT_TRACKS } from "@/lib/ambient";

interface FocusNotebookOption {
  _id: string;
  title: string;
  subjects?: string[];
}

function DeepFocusContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<"pomodoro" | "stopwatch">("pomodoro");
  const [notebooks, setNotebooks] = useState<FocusNotebookOption[]>([]);
  const [loggedFeedback, setLoggedFeedback] = useState("");
  const sessionTaskLabel = searchParams.get("task") || "";

  const {
    isActive,
    timeLeft,
    initialTime,
    sessionType,
    ambientTrack,
    ambientVolume,
    isMuted,
    spokenAlert,
    linkedNotebookId,
    linkedSubject,
    setLinkedFocusTarget,
    toggleTimer,
    switchPreset,
    selectAmbientTrack,
    setAmbientVolume,
    toggleMuted,
    setSpokenAlert,
  } = useTimer();

  const [stopwatchTime, setStopwatchTime] = useState(0);
  const [stopwatchActive, setStopwatchActive] = useState(false);
  const stopwatchRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const nbParam = searchParams.get("notebookId") || "";
    const subParam = searchParams.get("subject") || "";
    if (nbParam || subParam) {
      setLinkedFocusTarget(nbParam, subParam || "General Focus");
    }
  }, [searchParams, setLinkedFocusTarget]);

  useEffect(() => {
    fetch("/api/notebooks")
      .then((r) => (r.ok ? r.json() : { notebooks: [] }))
      .then((d: { notebooks?: FocusNotebookOption[] }) => setNotebooks(d.notebooks || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (stopwatchRef.current) clearInterval(stopwatchRef.current);
    };
  }, []);

  const toggleStopwatch = () => {
    if (stopwatchActive) {
      if (stopwatchRef.current) clearInterval(stopwatchRef.current);
      setStopwatchActive(false);
    } else {
      setLoggedFeedback("");
      setStopwatchActive(true);
      stopwatchRef.current = setInterval(() => {
        setStopwatchTime((t) => t + 1);
      }, 1000);
    }
  };

  const resetStopwatch = () => {
    if (stopwatchRef.current) clearInterval(stopwatchRef.current);
    setStopwatchActive(false);
    setStopwatchTime(0);
  };

  const logStopwatchSession = async () => {
    const mins = Math.max(1, Math.round(stopwatchTime / 60));
    try {
      const res = await fetch("/api/pomodoro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notebookId: linkedNotebookId || undefined,
          subject: linkedSubject || "General Focus",
          durationMinutes: mins,
          mode: "focus",
          completed: true,
        }),
      });
      if (res.ok) {
        setLoggedFeedback(`Logged ${mins}m focus session for ${linkedSubject}!`);
        resetStopwatch();
      } else {
        setLoggedFeedback("Could not log session. Please check your login.");
      }
    } catch {
      setLoggedFeedback("Network error logging focus session.");
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const formatStopwatchTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
  };

  const radius = 120;
  const circumference = 2 * Math.PI * radius;
  const progress = initialTime > 0 ? ((initialTime - timeLeft) / initialTime) * 100 : 0;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const selectedNotebook = notebooks.find((n) => n._id === linkedNotebookId);

  return (
    <div className="flex flex-col items-center justify-center p-4 md:p-6 gap-8 max-w-4xl mx-auto">
      <div className="text-center">
        <SpeechBubble tailPosition="bottom-left" color="var(--zap)">
          <h1 className="text-3xl md:text-4xl font-black uppercase text-[#141414]">Deep Focus</h1>
        </SpeechBubble>
        {sessionTaskLabel && (
          <p className="font-label-mono text-xs uppercase font-bold text-primary mt-4">
            Focused on: {sessionTaskLabel}
          </p>
        )}
      </div>

      {/* Notebook & Subject Target Selector */}
      <Panel color="var(--paper)" className="w-full p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block font-label-mono text-xs uppercase font-bold mb-1">
              Study Plan (Optional)
            </label>
            <select
              value={linkedNotebookId}
              onChange={(e) => {
                const nb = notebooks.find((n) => n._id === e.target.value);
                setLinkedFocusTarget(e.target.value, nb?.subjects?.[0] || "General Focus");
              }}
              className="w-full border-2 border-black-border p-2 bg-surface font-bold"
            >
              <option value="">General Study Session</option>
              {notebooks.map((nb) => (
                <option key={nb._id} value={nb._id}>
                  {nb.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-label-mono text-xs uppercase font-bold mb-1">
              Focus Subject Tag (Logs to Analytics)
            </label>
            {selectedNotebook?.subjects?.length ? (
              <select
                value={linkedSubject}
                onChange={(e) => setLinkedFocusTarget(linkedNotebookId, e.target.value)}
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              >
                {selectedNotebook.subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={linkedSubject}
                onChange={(e) => setLinkedFocusTarget(linkedNotebookId, e.target.value)}
                placeholder="e.g. Algorithms"
                className="w-full border-2 border-black-border p-2 bg-surface font-bold"
              />
            )}
          </div>
        </div>
      </Panel>

      <div className="flex gap-4">
        <button
          onClick={() => setActiveTab("pomodoro")}
          className={`font-headline-md text-lg uppercase px-6 py-2 border-4 border-black-border -skew-x-2 transition-transform ${
            activeTab === "pomodoro"
              ? "bg-primary text-white brutal-shadow scale-105"
              : "bg-surface hover:bg-surface-variant text-on-surface"
          }`}
        >
          Pomodoro
        </button>
        <button
          onClick={() => setActiveTab("stopwatch")}
          className={`font-headline-md text-lg uppercase px-6 py-2 border-4 border-black-border -skew-x-2 transition-transform ${
            activeTab === "stopwatch"
              ? "bg-primary text-white brutal-shadow scale-105"
              : "bg-surface hover:bg-surface-variant text-on-surface"
          }`}
        >
          Stopwatch
        </button>
      </div>

      {activeTab === "pomodoro" ? (
        <div className="flex flex-col items-center gap-6 w-full max-w-lg">
          <div className="flex flex-wrap justify-center gap-3">
            {[
              { mins: 90, type: "focus" as const, label: "90m Deep" },
              { mins: 50, type: "focus" as const, label: "50m Focus" },
              { mins: 25, type: "focus" as const, label: "25m Focus" },
              { mins: 5, type: "break" as const, label: "5m Break" },
              { mins: 15, type: "break" as const, label: "15m Break" },
            ].map((p) => {
              const active = sessionType === p.type && initialTime === p.mins * 60;
              return (
                <button
                  key={p.label}
                  onClick={() => switchPreset(p.mins, p.type)}
                  className={`px-4 py-2 font-headline-md uppercase text-sm border-4 border-black-border -skew-x-2 transition-all ${
                    active
                      ? p.type === "focus"
                        ? "bg-pow text-white brutal-shadow"
                        : "bg-secondary text-white brutal-shadow"
                      : "bg-surface text-on-surface hover:bg-surface-variant"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <Panel
            color="var(--paper)"
            className="relative flex items-center justify-center p-8 brutal-shadow-card"
          >
            <svg className="w-64 h-64 md:w-72 md:h-72 transform -rotate-90">
              <circle
                cx="50%"
                cy="50%"
                r={radius}
                className="stroke-surface-variant fill-none"
                strokeWidth="16"
              />
              <circle
                cx="50%"
                cy="50%"
                r={radius}
                className={`fill-none transition-all duration-1000 ease-linear ${
                  sessionType === "focus" ? "stroke-primary" : "stroke-secondary"
                }`}
                strokeWidth="16"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="font-display-xl text-6xl font-black text-on-surface tracking-tighter -skew-x-2">
                {formatTime(timeLeft)}
              </span>
              <span className="font-label-mono text-xs uppercase text-on-surface-variant font-bold mt-2">
                {sessionType} · {linkedSubject}
              </span>
            </div>
          </Panel>

          <button
            onClick={toggleTimer}
            className={`font-headline-md text-2xl uppercase px-12 py-4 border-4 border-black-border brutal-shadow sticker-hover transition-all -skew-x-2 flex items-center gap-2 ${
              isActive ? "bg-surface-variant text-on-surface" : "bg-primary text-white"
            }`}
          >
            <span className="material-symbols-outlined text-3xl">
              {isActive ? "pause" : "play_arrow"}
            </span>
            {isActive ? "Pause" : "Start"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-6 w-full max-w-lg">
          <Panel
            color="var(--paper)"
            className="w-full relative flex items-center justify-center py-16 brutal-shadow-card"
          >
            <div className="flex flex-col items-center justify-center">
              <span className="font-display-xl text-7xl font-black text-on-surface tracking-tighter -skew-x-2">
                {formatStopwatchTime(stopwatchTime)}
              </span>
              <span className="font-label-mono text-sm uppercase text-on-surface-variant font-bold mt-4">
                Elapsed Time · {linkedSubject}
              </span>
            </div>
          </Panel>

          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={toggleStopwatch}
              className={`font-headline-md text-xl uppercase px-8 py-3 border-4 border-black-border brutal-shadow transition-all -skew-x-2 flex items-center gap-2 ${
                stopwatchActive ? "bg-surface-variant text-on-surface" : "bg-primary text-white"
              }`}
            >
              {stopwatchActive ? "Pause" : "Start"}
            </button>
            {stopwatchTime > 0 && (
              <button
                onClick={() => void logStopwatchSession()}
                className="font-headline-md text-xl uppercase px-6 py-3 border-4 border-black-border brutal-shadow -skew-x-2 bg-streak text-[#141414]"
              >
                Log Session
              </button>
            )}
            <button
              onClick={resetStopwatch}
              className="font-headline-md text-xl uppercase px-6 py-3 border-4 border-black-border brutal-shadow -skew-x-2 bg-error text-white"
            >
              Reset
            </button>
          </div>
          {loggedFeedback && (
            <div className="border-2 border-black-border bg-streak/25 p-2 font-label-mono text-xs font-bold">
              {loggedFeedback}
            </div>
          )}
        </div>
      )}

      {/* Ambient Soundscapes */}
      <Panel color="var(--paper)" className="w-full max-w-2xl border-4 border-black-border brutal-shadow p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-4 border-black-border pb-3">
          <div>
            <h2 className="font-headline-md text-xl uppercase text-primary -skew-x-2">
              Ambient Soundscapes
            </h2>
            <p className="font-label-mono text-xs text-on-surface-variant">
              Background audio persists while you review flashcards or notes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMuted}
              className={`px-3 py-1.5 border-2 border-black-border font-label-mono text-xs uppercase font-bold ${
                isMuted ? "bg-error text-white" : "bg-surface text-on-surface hover:bg-surface-variant"
              }`}
            >
              {isMuted ? "Muted" : "Sound On"}
            </button>
            <button
              type="button"
              onClick={() => setSpokenAlert(!spokenAlert)}
              className={`px-3 py-1.5 border-2 border-black-border font-label-mono text-xs uppercase font-bold ${
                spokenAlert ? "bg-zap text-[#141414]" : "bg-surface text-on-surface hover:bg-surface-variant"
              }`}
            >
              {spokenAlert ? "Voice Alert: On" : "Voice Alert: Off"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {AMBIENT_TRACKS.map((track) => {
            const active = ambientTrack === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => selectAmbientTrack(track.id)}
                className={`p-3 text-left border-4 border-black-border transition-all -skew-x-1 ${
                  active
                    ? "bg-secondary text-white brutal-shadow scale-[1.02]"
                    : "bg-surface text-on-surface hover:bg-surface-variant"
                }`}
              >
                <div className="font-headline-md text-sm uppercase">{track.label}</div>
                <div
                  className={`font-label-mono text-[11px] ${
                    active ? "text-white/90" : "text-on-surface-variant"
                  }`}
                >
                  {active ? "Playing (click to stop)" : track.subtitle}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 pt-1">
          <label
            htmlFor="ambient-volume"
            className="font-label-mono text-xs uppercase font-bold text-on-surface-variant shrink-0"
          >
            Volume ({Math.round(ambientVolume * 100)}%)
          </label>
          <input
            id="ambient-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={ambientVolume}
            onChange={(e) => setAmbientVolume(parseFloat(e.target.value))}
            className="w-full accent-primary cursor-pointer"
          />
        </div>
      </Panel>
    </div>
  );
}

export default function DeepFocusPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center font-headline-md">Loading Deep Focus...</div>}>
      <DeepFocusContent />
    </Suspense>
  );
}
