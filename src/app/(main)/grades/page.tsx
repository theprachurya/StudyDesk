"use client";

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/comic/Panel";
import {
  computeCourseMetrics,
  computeSemesterGpa,
  type AssessmentItem,
  type CourseMetrics,
  type GradeCourseRecord,
} from "@/lib/grades";

interface EnrichedCourse extends GradeCourseRecord {
  metrics: CourseMetrics;
}

interface SemesterSummary {
  gpa4: number;
  cgpa10: number;
  totalCredits: number;
  gradedCredits: number;
}

interface NotebookOpt {
  _id: string;
  title: string;
}

function recalcCourse(course: EnrichedCourse): EnrichedCourse {
  return {
    ...course,
    metrics: computeCourseMetrics(course),
  };
}

export default function GradesPage() {
  const [courses, setCourses] = useState<EnrichedCourse[]>([]);
  const [notebooks, setNotebooks] = useState<NotebookOpt[]>([]);
  const [semester, setSemester] = useState<SemesterSummary>({
    gpa4: 0,
    cgpa10: 0,
    totalCredits: 0,
    gradedCredits: 0,
  });
  const [scale, setScale] = useState<"4.0" | "10.0">("10.0");
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");

  // New course form
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [notebookId, setNotebookId] = useState("");
  const [credits, setCredits] = useState("4");
  const [targetPct, setTargetPct] = useState("90");
  const [saving, setSaving] = useState(false);

  const loadGrades = useCallback(async () => {
    try {
      const [gRes, nRes] = await Promise.all([fetch("/api/grades"), fetch("/api/notebooks")]);
      if (gRes.ok) {
        const data = (await gRes.json()) as {
          courses?: EnrichedCourse[];
          semester?: SemesterSummary;
        };
        setCourses(data.courses || []);
        if (data.semester) setSemester(data.semester);
      }
      if (nRes.ok) {
        const nData = (await nRes.json()) as { notebooks?: NotebookOpt[] };
        setNotebooks(nData.notebooks || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGrades();
  }, [loadGrades]);

  const applyLocalCourseUpdate = (courseId: string, updater: (c: EnrichedCourse) => EnrichedCourse) => {
    setCourses((prev) => {
      const next = prev.map((c) => (c.id === courseId ? recalcCourse(updater(c)) : c));
      setSemester(computeSemesterGpa(next));
      return next;
    });
  };

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/grades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseCode,
          courseName,
          notebookId: notebookId || undefined,
          credits: Number(credits) || 3,
          targetPct: Number(targetPct) || 90,
          assessments: [
            { name: "Assignments / Labs", weightPct: 25, scorePct: null },
            { name: "Midterm Exam", weightPct: 30, scorePct: null },
            { name: "Final Exam", weightPct: 45, scorePct: null },
          ],
        }),
      });
      if (res.ok) {
        setCourseCode("");
        setCourseName("");
        setNotebookId("");
        setShowAdd(false);
        await loadGrades();
      }
    } finally {
      setSaving(false);
    }
  }

  async function persistCourse(course: EnrichedCourse, nextAssessments: AssessmentItem[]) {
    const res = await fetch("/api/grades", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: course.id,
        targetPct: course.targetPct,
        credits: course.credits,
        assessments: nextAssessments,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { course?: EnrichedCourse };
      if (data.course) {
        setCourses((prev) => {
          const next = prev.map((x) => (x.id === course.id ? data.course! : x));
          setSemester(computeSemesterGpa(next));
          return next;
        });
        setSaveNotice(`Saved ${course.courseName}.`);
      }
    }
  }

  async function deleteCourse(id: string) {
    setCourses((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSemester(computeSemesterGpa(next));
      return next;
    });
    await fetch(`/api/grades?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <span className="inline-block px-2 py-0.5 bg-zap text-[#141414] font-label-mono text-xs font-bold uppercase border-2 border-black-border -skew-x-2 mb-2">
            GPA &amp; Final Exam Target
          </span>
          <h1 className="font-display-xl text-4xl md:text-5xl text-primary -skew-x-2 uppercase">
            GRADE PREDICTOR
          </h1>
        </div>
        <div className="flex flex-wrap gap-3 items-center">
          <div className="flex border-4 border-black-border bg-surface">
            {(["10.0", "4.0"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`px-3 py-1.5 font-label-mono text-xs font-bold uppercase ${
                  scale === s ? "bg-secondary text-white" : "text-on-surface"
                }`}
              >
                {s} Scale
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((p) => !p)}
            className="bg-pow text-white font-headline-md px-5 py-2 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
          >
            {showAdd ? "Close" : "+ Add Course"}
          </button>
        </div>
      </div>

      {/* Semester Summary Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Panel color="var(--primary)" className="p-6 text-white">
          <div className="font-label-mono text-xs uppercase opacity-90">
            Projected Semester {scale === "10.0" ? "CGPA" : "GPA"}
          </div>
          <div className="font-display-xl text-5xl mt-1">
            {scale === "10.0" ? semester.cgpa10.toFixed(2) : semester.gpa4.toFixed(2)}
            <span className="text-xl opacity-80"> / {scale}</span>
          </div>
        </Panel>
        <Panel color="var(--paper)" className="p-6">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">Tracked Credits</div>
          <div className="font-display-xl text-4xl text-secondary mt-1">{semester.totalCredits}</div>
          <div className="font-label-mono text-xs text-on-surface-variant mt-1">
            Across {courses.length} course{courses.length === 1 ? "" : "s"}
          </div>
        </Panel>
        <Panel color="var(--paper)" className="p-6">
          <div className="font-label-mono text-xs uppercase text-on-surface-variant">What-If Calculator</div>
          <p className="font-body-md text-sm text-on-surface-variant mt-2">
            Leave upcoming exams blank (<code>Pending</code>) to see the exact score needed on remaining weight to hit your target!
          </p>
        </Panel>
      </div>

      {saveNotice && (
        <div className="border-2 border-black-border bg-streak/25 p-2.5 font-label-mono text-xs font-bold uppercase">
          {saveNotice}
        </div>
      )}

      {showAdd && (
        <Panel color="var(--paper)" className="p-6">
          <form onSubmit={handleCreateCourse} className="grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Code</label>
              <input
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="CS301"
                className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Course Name</label>
              <input
                required
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="e.g. Operating Systems"
                className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
              />
            </div>
            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Linked Plan</label>
              <select
                value={notebookId}
                onChange={(e) => setNotebookId(e.target.value)}
                className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
              >
                <option value="">Optional</option>
                {notebooks.map((nb) => (
                  <option key={nb._id} value={nb._id}>
                    {nb.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Credits</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="12"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
              />
            </div>
            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Target %</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={targetPct}
                  onChange={(e) => setTargetPct(e.target.value)}
                  className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-secondary text-white font-headline-md px-4 border-4 border-black-border uppercase shrink-0"
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        </Panel>
      )}

      {loading ? (
        <Panel color="var(--paper)" className="p-12 text-center">
          <p className="font-headline-lg uppercase animate-pulse">Calculating Grade Forecasts...</p>
        </Panel>
      ) : courses.length === 0 ? (
        <Panel color="var(--paper)" className="p-12 text-center">
          <p className="font-body-md font-bold text-on-surface-variant">
            No courses added yet. Click &ldquo;+ Add Course&rdquo; to model your semester GPA and final exam targets.
          </p>
        </Panel>
      ) : (
        <div className="space-y-6">
          {courses.map((c) => {
            const m = c.metrics;
            const weightWarn = Math.abs(m.totalDeclaredWeight - 100) > 0.01;
            return (
              <Panel key={c.id} color="var(--paper)" className="p-6 space-y-5">
                <div className="flex flex-wrap justify-between items-start gap-4 border-b-4 border-black-border pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {c.courseCode && (
                        <span className="bg-secondary text-white font-label-mono text-xs px-2 py-0.5 border border-black-border font-bold">
                          {c.courseCode}
                        </span>
                      )}
                      <label className="font-label-mono text-xs font-bold flex items-center gap-1">
                        Credits:
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          max="12"
                          aria-label={`Credits for ${c.courseName}`}
                          value={c.credits}
                          onChange={(e) =>
                            applyLocalCourseUpdate(c.id, (prev) => ({
                              ...prev,
                              credits: Math.max(0.5, Math.min(12, Number(e.target.value) || 1)),
                            }))
                          }
                          onBlur={() => void persistCourse(c, c.assessments)}
                          className="w-16 border-2 border-black-border px-1.5 py-0.5 bg-surface font-bold"
                        />
                      </label>
                      <label className="font-label-mono text-xs font-bold flex items-center gap-1">
                        Target%:
                        <input
                          type="number"
                          min="1"
                          max="100"
                          aria-label={`Target percentage for ${c.courseName}`}
                          value={c.targetPct}
                          onChange={(e) =>
                            applyLocalCourseUpdate(c.id, (prev) => ({
                              ...prev,
                              targetPct: Math.max(1, Math.min(100, Number(e.target.value) || 85)),
                            }))
                          }
                          onBlur={() => void persistCourse(c, c.assessments)}
                          className="w-16 border-2 border-black-border px-1.5 py-0.5 bg-surface font-bold"
                        />
                      </label>
                      {weightWarn && (
                        <span className="bg-zap text-[#141414] border border-black-border px-2 py-0.5 font-label-mono text-[11px] font-bold">
                          Declared weights: {m.totalDeclaredWeight}% (expected 100%)
                        </span>
                      )}
                    </div>
                    <h2 className="font-headline-lg text-2xl uppercase mt-1">{c.courseName}</h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="border-4 border-black-border bg-surface px-4 py-2 text-center">
                      <div className="font-label-mono text-[10px] uppercase text-on-surface-variant">Standing</div>
                      <div className="font-display-xl text-2xl text-primary">
                        {m.completedWeight > 0 ? `${m.currentStandingPct}% (${m.projectedLetterGrade})` : "—"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteCourse(c.id)}
                      className="border-2 border-black-border bg-error text-white px-2.5 py-1 font-label-mono text-xs font-bold"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Target Forecast Banner */}
                <div
                  className={`border-4 border-black-border p-3 font-label-mono text-xs font-bold uppercase ${
                    m.remainingWeight === 0
                      ? m.currentStandingPct >= c.targetPct
                        ? "bg-streak text-[#141414]"
                        : "bg-pow text-white"
                      : m.isTargetReachable
                      ? "bg-zap text-[#141414]"
                      : "bg-pow text-white"
                  }`}
                >
                  {m.remainingWeight === 0 ? (
                    <span>Finalized Grade: {m.currentStandingPct}% ({m.projectedLetterGrade})</span>
                  ) : m.isTargetReachable ? (
                    <span>
                      Target Forecast: You need{" "}
                      <strong>{Math.max(0, m.requiredOnRemainingPct ?? 0).toFixed(1)}%</strong> across your remaining{" "}
                      {m.remainingWeight}% weight to finish with {c.targetPct}% (Max possible: {m.maxPossiblePct}%)
                    </span>
                  ) : (
                    <span>
                      Target {c.targetPct}% requires {m.requiredOnRemainingPct?.toFixed(1)}% on remaining {m.remainingWeight}% — Max possible is {m.maxPossiblePct}%
                    </span>
                  )}
                </div>

                {/* Assessment Rows */}
                <div className="space-y-2">
                  {c.assessments.map((asm, idx) => (
                    <div
                      key={asm.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border-2 border-black-border p-2.5 bg-surface"
                    >
                      <input
                        value={asm.name}
                        onChange={(e) => {
                          const next = [...c.assessments];
                          next[idx] = { ...asm, name: e.target.value };
                          applyLocalCourseUpdate(c.id, (prev) => ({ ...prev, assessments: next }));
                        }}
                        onBlur={() => void persistCourse(c, c.assessments)}
                        className="sm:col-span-5 border-2 border-black-border px-2 py-1 font-bold bg-background"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1">
                        <span className="font-label-mono text-xs">Wt%:</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={asm.weightPct}
                          onChange={(e) => {
                            const next = [...c.assessments];
                            next[idx] = { ...asm, weightPct: Number(e.target.value) || 0 };
                            applyLocalCourseUpdate(c.id, (prev) => ({ ...prev, assessments: next }));
                          }}
                          onBlur={() => void persistCourse(c, c.assessments)}
                          className="w-full border-2 border-black-border px-2 py-1 font-bold bg-background"
                        />
                      </div>
                      <div className="sm:col-span-3 flex items-center gap-1">
                        <span className="font-label-mono text-xs">Score%:</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="Pending"
                          value={asm.scorePct ?? ""}
                          onChange={(e) => {
                            const next = [...c.assessments];
                            next[idx] = {
                              ...asm,
                              scorePct: e.target.value === "" ? null : Number(e.target.value),
                            };
                            applyLocalCourseUpdate(c.id, (prev) => ({ ...prev, assessments: next }));
                          }}
                          onBlur={() => void persistCourse(c, c.assessments)}
                          className="w-full border-2 border-black-border px-2 py-1 font-bold bg-background"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = c.assessments.filter((_, i) => i !== idx);
                          applyLocalCourseUpdate(c.id, (prev) => ({ ...prev, assessments: next }));
                          void persistCourse(c, next);
                        }}
                        className="sm:col-span-1 text-error font-bold border-2 border-black-border py-1 bg-background hover:bg-error hover:text-white"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <div className="flex justify-between items-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const next = [
                          ...c.assessments,
                          {
                            id: `asm_${Date.now()}`,
                            name: "New Assessment",
                            weightPct: Math.max(0, 100 - m.totalDeclaredWeight),
                            scorePct: null,
                          },
                        ];
                        applyLocalCourseUpdate(c.id, (prev) => ({ ...prev, assessments: next }));
                        void persistCourse(c, next);
                      }}
                      className="font-label-mono text-xs uppercase font-bold text-primary hover:underline"
                    >
                      + Add Assessment Component
                    </button>
                    <button
                      type="button"
                      onClick={() => void persistCourse(c, c.assessments)}
                      className="bg-secondary text-white font-label-mono text-xs uppercase font-bold px-3 py-1.5 border-2 border-black-border"
                    >
                      Recalculate &amp; Save
                    </button>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
