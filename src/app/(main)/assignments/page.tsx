"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/comic/Panel";
import type { AssignmentPriority, AssignmentRecord, AssignmentStatus } from "@/lib/assignments";
import { daysUntilDate, toLocalYyyyMmDd } from "@/lib/dates";

interface NotebookOpt {
  _id: string;
  title: string;
}

export default function AssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [notebooks, setNotebooks] = useState<NotebookOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | AssignmentStatus | "overdue">("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [notebookId, setNotebookId] = useState("");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return toLocalYyyyMmDd(d);
  });
  const [priority, setPriority] = useState<AssignmentPriority>("medium");
  const [weightPct, setWeightPct] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editPriority, setEditPriority] = useState<AssignmentPriority>("medium");
  const [editNotes, setEditNotes] = useState("");

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const [aRes, nRes] = await Promise.all([fetch("/api/assignments"), fetch("/api/notebooks")]);
        if (!ignore && aRes.ok) {
          const aData = (await aRes.json()) as { assignments?: AssignmentRecord[] };
          setAssignments(aData.assignments || []);
        }
        if (!ignore && nRes.ok) {
          const nData = (await nRes.json()) as { notebooks?: NotebookOpt[] };
          setNotebooks(nData.notebooks || []);
        }
      } catch (err) {
        console.error("Failed to load assignments:", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void init();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          course,
          notebookId: notebookId || undefined,
          dueDate,
          priority,
          weightPct: weightPct ? Number(weightPct) : undefined,
          notes,
        }),
      });
      const data = (await res.json()) as { assignment?: AssignmentRecord; error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to add assignment");
      } else if (data.assignment) {
        setAssignments((prev) =>
          [...prev, data.assignment!].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
        );
        setTitle("");
        setNotes("");
        setWeightPct("");
        setShowForm(false);
      }
    } catch {
      setErrorMsg("Network error saving assignment.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(id: string, status: AssignmentStatus) {
    setAssignments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
    await fetch("/api/assignments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
  }

  async function deleteAssignment(id: string) {
    setAssignments((prev) => prev.filter((a) => a.id !== id));
    await fetch(`/api/assignments?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  function startEdit(item: AssignmentRecord) {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDueDate(item.dueDate);
    setEditPriority(item.priority);
    setEditNotes(item.notes || "");
  }

  async function saveEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    const res = await fetch("/api/assignments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        title: editTitle,
        dueDate: editDueDate,
        priority: editPriority,
        notes: editNotes,
      }),
    });
    const data = (await res.json()) as { assignment?: AssignmentRecord };
    if (res.ok && data.assignment) {
      setAssignments((prev) =>
        prev
          .map((a) => (a.id === id ? data.assignment! : a))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      );
      setEditingId(null);
    }
  }

  const today = toLocalYyyyMmDd(new Date());
  const filtered = assignments.filter((a) => {
    const q = search.trim().toLowerCase();
    if (q && !a.title.toLowerCase().includes(q) && !a.course.toLowerCase().includes(q)) return false;
    if (filter === "overdue") return a.status !== "done" && a.dueDate < today;
    if (filter !== "all") return a.status === filter;
    return true;
  });

  const counts = {
    all: assignments.length,
    todo: assignments.filter((a) => a.status === "todo").length,
    in_progress: assignments.filter((a) => a.status === "in_progress").length,
    done: assignments.filter((a) => a.status === "done").length,
    overdue: assignments.filter((a) => a.status !== "done" && a.dueDate < today).length,
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <span className="inline-block px-2 py-0.5 bg-secondary text-white font-label-mono text-xs uppercase border-2 border-black-border -skew-x-2 mb-2">
            Course Deadlines
          </span>
          <h1 className="font-display-xl text-4xl md:text-5xl text-primary -skew-x-2 uppercase">
            ASSIGNMENTS BOARD
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((p) => !p)}
          className="bg-pow text-white font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2"
        >
          {showForm ? "Close Form" : "+ New Assignment"}
        </button>
      </div>

      {showForm && (
        <Panel color="var(--paper)" className="p-6">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Assignment Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Lab 4: Paxos Safety Proof"
                  className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
                />
              </div>
              <div>
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Course</label>
                <input
                  required
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  placeholder="e.g. CS301"
                  className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Due Date</label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
                />
              </div>
              <div>
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as AssignmentPriority)}
                  className="w-full border-4 border-black-border p-2.5 bg-surface font-bold uppercase"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Weight % (Optional)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={weightPct}
                  onChange={(e) => setWeightPct(e.target.value)}
                  placeholder="15"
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
                  <option value="">None</option>
                  {notebooks.map((nb) => (
                    <option key={nb._id} value={nb._id}>
                      {nb.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Notes / Rubric</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Submission details or grading criteria..."
                className="w-full border-4 border-black-border p-2.5 bg-surface font-bold"
              />
            </div>

            {errorMsg && (
              <div className="border-2 border-black-border bg-pow text-white p-2 font-label-mono text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="bg-secondary text-white font-headline-md px-6 py-2.5 border-4 border-black-border brutal-shadow uppercase"
              >
                {saving ? "Saving..." : "Save Assignment"}
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All"],
              ["todo", "Todo"],
              ["in_progress", "In Progress"],
              ["done", "Done"],
              ["overdue", "Overdue"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 border-4 border-black-border font-label-mono text-xs uppercase font-bold ${
                filter === key ? "bg-zap text-[#141414] brutal-shadow" : "bg-surface text-on-surface"
              }`}
            >
              {label} ({counts[key]})
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks or courses..."
          className="border-4 border-black-border px-3 py-1.5 bg-surface font-body-md font-bold min-w-[240px]"
        />
      </div>

      {loading ? (
        <Panel color="var(--paper)" className="p-12 text-center">
          <p className="font-headline-lg uppercase animate-pulse">Loading Deadlines...</p>
        </Panel>
      ) : filtered.length === 0 ? (
        <Panel color="var(--paper)" className="p-12 text-center">
          <p className="font-body-md font-bold text-on-surface-variant">
            No assignments match this filter. Click &ldquo;+ New Assignment&rdquo; to track upcoming labs, essays, or deliverables.
          </p>
        </Panel>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const days = daysUntilDate(item.dueDate);
            const isOverdue = item.status !== "done" && days !== null && days < 0;
            return (
              <Panel key={item.id} color="var(--paper)" className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-secondary text-white font-label-mono text-xs px-2 py-0.5 border border-black-border font-bold">
                      {item.course}
                    </span>
                    <span
                      className={`font-label-mono text-xs px-2 py-0.5 border border-black-border font-bold uppercase ${
                        item.priority === "high"
                          ? "bg-pow text-white"
                          : item.priority === "medium"
                          ? "bg-zap text-[#141414]"
                          : "bg-surface-container text-on-surface"
                      }`}
                    >
                      {item.priority}
                    </span>
                    <span
                      className={`font-label-mono text-xs px-2 py-0.5 border border-black-border font-bold ${
                        isOverdue ? "bg-error text-white" : "bg-surface text-on-surface"
                      }`}
                    >
                      {isOverdue
                        ? `OVERDUE (${Math.abs(days!)}d)`
                        : days === 0
                        ? "DUE TODAY"
                        : `Due ${item.dueDate}`}
                    </span>
                    {item.weightPct !== undefined && (
                      <span className="font-label-mono text-xs text-on-surface-variant font-bold">
                        {item.weightPct}% weight
                      </span>
                    )}
                  </div>
                  <h3 className={`font-headline-md text-xl uppercase ${item.status === "done" ? "line-through opacity-60" : ""}`}>
                    {item.title}
                  </h3>
                  {item.notes && (
                    <p className="font-body-md text-sm text-on-surface-variant">{item.notes}</p>
                  )}
                  {editingId === item.id && (
                    <form onSubmit={(e) => void saveEdit(e, item.id)} className="mt-3 pt-3 border-t-2 border-black-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="sm:col-span-5 border-2 border-black-border px-2 py-1 text-sm font-bold bg-surface"
                      />
                      <input
                        type="date"
                        required
                        value={editDueDate}
                        onChange={(e) => setEditDueDate(e.target.value)}
                        className="sm:col-span-3 border-2 border-black-border px-2 py-1 text-xs font-bold bg-surface"
                      />
                      <select
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value as AssignmentPriority)}
                        className="sm:col-span-2 border-2 border-black-border px-2 py-1 text-xs font-bold uppercase bg-surface"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                      <div className="sm:col-span-2 flex gap-1">
                        <button type="submit" className="bg-secondary text-white px-2.5 py-1 border-2 border-black-border font-label-mono text-xs font-bold uppercase">
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} className="bg-surface px-2 py-1 border-2 border-black-border font-label-mono text-xs font-bold">
                          ✕
                        </button>
                      </div>
                      <input
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Notes..."
                        className="sm:col-span-12 border-2 border-black-border px-2 py-1 text-xs bg-surface"
                      />
                    </form>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Link
                    href={`/pomodoro?notebookId=${encodeURIComponent(item.notebookId || "")}&subject=${encodeURIComponent(item.course)}&task=${encodeURIComponent(item.title)}`}
                    className="border-2 border-black-border bg-pow text-white px-2.5 py-1.5 font-label-mono text-xs uppercase font-bold"
                  >
                    Focus →
                  </Link>
                  <button
                    type="button"
                    onClick={() => (editingId === item.id ? setEditingId(null) : startEdit(item))}
                    className="border-2 border-black-border bg-surface text-on-surface px-2.5 py-1.5 font-label-mono text-xs uppercase font-bold hover:bg-zap hover:text-[#141414]"
                  >
                    Edit
                  </button>
                  <select
                    aria-label={`Status for ${item.title}`}
                    value={item.status}
                    onChange={(e) => void updateStatus(item.id, e.target.value as AssignmentStatus)}
                    className={`border-4 border-black-border px-3 py-1.5 font-label-mono text-xs uppercase font-bold ${
                      item.status === "done"
                        ? "bg-streak text-[#141414]"
                        : item.status === "in_progress"
                        ? "bg-zap text-[#141414]"
                        : "bg-surface text-on-surface"
                    }`}
                  >
                    <option value="todo">Todo</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void deleteAssignment(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="border-4 border-black-border bg-error text-white px-2.5 py-1.5 font-label-mono text-xs font-bold hover:brightness-110"
                  >
                    ✕
                  </button>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
