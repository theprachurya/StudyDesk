import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import type { AssignmentRecord } from "@/lib/assignments";
import type { GradeCourseRecord } from "@/lib/grades";
import type { NotebookRecord } from "@/lib/planner";
import type { QuizAttemptRecord } from "@/lib/quiz";
import type { FlashcardRecord } from "@/lib/sm2";

interface PomodoroDoc {
  _id?: string;
  userId: string;
  mode?: string;
  subject?: string;
  durationMinutes?: number;
  completed?: boolean;
  startedAt?: string | Date;
}

interface JournalDoc {
  _id?: string;
  userId: string;
  moodRating?: number;
  content?: string;
  createdAt?: string | Date;
}

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.user.id || session.user.email || "";
    const client = await clientPromise;
    const db = client.db();

    const [pomodoros, journals, notebooks, assignments, quizAttempts, gradeCourses, flashcards] =
      await Promise.all([
        db.collection<PomodoroDoc>("pomodoroSessions").find({ userId }).toArray(),
        db.collection<JournalDoc>("journalEntries").find({ userId }).toArray(),
        db.collection<NotebookRecord>("notebooks").find({ userId }).toArray(),
        db.collection<AssignmentRecord>("assignments").find({ userId }).toArray(),
        db.collection<QuizAttemptRecord>("quizAttempts").find({ userId }).toArray(),
        db.collection<GradeCourseRecord>("gradeCourses").find({ userId }).toArray(),
        db.collection<FlashcardRecord>("flashcards").find({ userId }).toArray(),
      ]);

    if (req.nextUrl.searchParams.get("format") === "json") {
      return NextResponse.json(
        {
          exportedAt: new Date().toISOString(),
          app: "InkQuest",
          notebooks,
          flashcards,
          assignments,
          gradeCourses,
          quizAttempts,
          pomodoroSessions: pomodoros,
          journalEntries: journals,
        },
        {
          headers: {
            "Content-Disposition": 'attachment; filename="inkquest_workspace_backup.json"',
          },
        },
      );
    }

    let csv = "Category,Title_or_Type,Date,Metric,Details\n";

    pomodoros.forEach((p) => {
      const dateStr = p.startedAt ? new Date(p.startedAt).toISOString() : new Date().toISOString();
      csv += `Pomodoro,${p.mode || "focus"},${dateStr},${p.durationMinutes || 0},"Subject: ${(p.subject || "General").replace(/"/g, '""')} | Completed: ${p.completed ? "Yes" : "No"}"\n`;
    });

    journals.forEach((j) => {
      const dateStr = j.createdAt ? new Date(j.createdAt).toISOString() : new Date().toISOString();
      const contentEscaped = (j.content || "").replace(/"/g, '""');
      csv += `Journal,Entry,${dateStr},${j.moodRating || 3},"${contentEscaped}"\n`;
    });

    notebooks.forEach((n) => {
      const dateStr = n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString();
      const titleEscaped = (n.title || "").replace(/"/g, '""');
      const subjects = (n.subjects || []).join("; ");
      csv += `Notebook,"${titleEscaped}",${dateStr},,"Subjects: ${subjects} | Status: ${n.status || "active"}"\n`;
    });

    assignments.forEach((a) => {
      const titleEscaped = (a.title || "").replace(/"/g, '""');
      const courseEscaped = (a.course || "").replace(/"/g, '""');
      csv += `Assignment,"${titleEscaped}",${a.dueDate},${a.weightPct ?? ""},Course: ${courseEscaped} | Status: ${a.status} | Priority: ${a.priority}\n`;
    });

    quizAttempts.forEach((q) => {
      csv += `QuizAttempt,${q.subjectFilter},${q.createdAt},${q.accuracyPct}%,"Score: ${q.score}/${q.total}"\n`;
    });

    gradeCourses.forEach((g) => {
      csv += `CourseGrade,"${g.courseName.replace(/"/g, '""')}",${g.createdAt},${g.credits}cr,"Target: ${g.targetPct}%"\n`;
    });

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": 'attachment; filename="inkquest_export.csv"',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Export failed";
    console.error("Export GET Error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const payload = (await req.json()) as {
      notebooks?: NotebookRecord[];
      flashcards?: FlashcardRecord[];
      assignments?: AssignmentRecord[];
      gradeCourses?: GradeCourseRecord[];
    };

    if (!payload || typeof payload !== "object") {
      return NextResponse.json({ error: "Invalid backup JSON format" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db();

    const imported = { notebooks: 0, flashcards: 0, assignments: 0, gradeCourses: 0 };
    const notebookIdMap = new Map<string, string>();

    if (Array.isArray(payload.notebooks)) {
      const nbCol = db.collection<NotebookRecord>("notebooks");
      const existingNbs = await nbCol.find({ userId }).toArray();
      const existingTitles = new Set(existingNbs.map((n) => n.title.trim().toLowerCase()));

      for (const rawNb of payload.notebooks.slice(0, 30)) {
        if (!rawNb?.title || !Array.isArray(rawNb.subjects)) continue;
        const oldId = String(rawNb._id || "");
        const matchExisting = existingNbs.find((n) => n.title.trim().toLowerCase() === rawNb.title.trim().toLowerCase());
        if (matchExisting) {
          if (oldId) notebookIdMap.set(oldId, String(matchExisting._id));
          continue;
        }
        if (existingTitles.has(rawNb.title.trim().toLowerCase())) continue;
        existingTitles.add(rawNb.title.trim().toLowerCase());

        const { _id: _omit, ...rest } = rawNb;
        void _omit;
        const { insertedId } = await nbCol.insertOne({
          ...rest,
          userId,
          createdAt: rawNb.createdAt || new Date().toISOString(),
        });
        if (oldId) notebookIdMap.set(oldId, insertedId);
        imported.notebooks += 1;
      }
    }

    if (Array.isArray(payload.flashcards)) {
      const fcCol = db.collection<FlashcardRecord>("flashcards");
      const existingCards = await fcCol.find({ userId }).toArray();
      const existingFronts = new Set(existingCards.map((c) => c.front.trim().toLowerCase()));
      const toInsert: Omit<FlashcardRecord, "_id">[] = [];
      for (const c of payload.flashcards.slice(0, 500)) {
        if (!c?.front || !c?.back) continue;
        const norm = c.front.trim().toLowerCase();
        if (existingFronts.has(norm)) continue;
        existingFronts.add(norm);
        toInsert.push({
          id: `fc_imp_${crypto.randomUUID().slice(0, 8)}`,
          notebookId: notebookIdMap.get(String(c.notebookId)) || String(c.notebookId || ""),
          userId,
          subject: c.subject || "General",
          front: c.front,
          back: c.back,
          easeFactor: Number(c.easeFactor) || 2.5,
          intervalDays: Number(c.intervalDays) || 0,
          repetitions: Number(c.repetitions) || 0,
          dueAt: c.dueAt || new Date().toISOString(),
          createdAt: c.createdAt || new Date().toISOString(),
        });
      }
      if (toInsert.length > 0) {
        await fcCol.insertMany(toInsert);
        imported.flashcards = toInsert.length;
      }
    }

    if (Array.isArray(payload.assignments)) {
      const asgnCol = db.collection<AssignmentRecord>("assignments");
      const existingAsgn = await asgnCol.find({ userId }).toArray();
      const existingKeys = new Set(existingAsgn.map((a) => `${a.course}|${a.title}`.toLowerCase()));
      const toInsert: Omit<AssignmentRecord, "_id">[] = [];
      for (const a of payload.assignments.slice(0, 200)) {
        if (!a?.title || !a?.dueDate) continue;
        const k = `${a.course || ""}|${a.title}`.toLowerCase();
        if (existingKeys.has(k)) continue;
        existingKeys.add(k);
        toInsert.push({
          id: `asgn_imp_${crypto.randomUUID().slice(0, 8)}`,
          userId,
          notebookId: a.notebookId ? notebookIdMap.get(a.notebookId) || a.notebookId : undefined,
          course: a.course || "Course",
          title: a.title,
          dueDate: a.dueDate,
          priority: a.priority || "medium",
          weightPct: a.weightPct,
          status: a.status || "todo",
          notes: a.notes || "",
          createdAt: a.createdAt || new Date().toISOString(),
        });
      }
      if (toInsert.length > 0) {
        await asgnCol.insertMany(toInsert);
        imported.assignments = toInsert.length;
      }
    }

    if (Array.isArray(payload.gradeCourses)) {
      const grdCol = db.collection<GradeCourseRecord>("gradeCourses");
      const existingGrades = await grdCol.find({ userId }).toArray();
      const existingNames = new Set(existingGrades.map((g) => g.courseName.trim().toLowerCase()));
      const toInsert: Omit<GradeCourseRecord, "_id">[] = [];
      for (const g of payload.gradeCourses.slice(0, 50)) {
        if (!g?.courseName) continue;
        const norm = g.courseName.trim().toLowerCase();
        if (existingNames.has(norm)) continue;
        existingNames.add(norm);
        toInsert.push({
          id: `grd_imp_${crypto.randomUUID().slice(0, 8)}`,
          userId,
          notebookId: g.notebookId ? notebookIdMap.get(g.notebookId) || g.notebookId : undefined,
          courseCode: g.courseCode || "",
          courseName: g.courseName,
          credits: Number(g.credits) || 3,
          targetPct: Number(g.targetPct) || 90,
          assessments: Array.isArray(g.assessments) ? g.assessments : [],
          createdAt: g.createdAt || new Date().toISOString(),
        });
      }
      if (toInsert.length > 0) {
        await grdCol.insertMany(toInsert);
        imported.gradeCourses = toInsert.length;
      }
    }

    return NextResponse.json({ ok: true, imported });
  } catch (err) {
    console.error("Import backup error:", err);
    return NextResponse.json({ error: "Failed to import backup JSON" }, { status: 400 });
  }
}
