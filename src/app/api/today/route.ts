import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import { daysUntilDate, toLocalYyyyMmDd } from "@/lib/dates";
import { seedDemoWorkspace } from "@/lib/demo-seed";
import type { AssignmentRecord } from "@/lib/assignments";
import { computeSemesterGpa, type GradeCourseRecord } from "@/lib/grades";
import { blockCompletionKey, type NotebookRecord, type ScheduleBlock } from "@/lib/planner";
import { isFlashcardDue, type FlashcardRecord } from "@/lib/sm2";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  const today = toLocalYyyyMmDd(new Date());

  try {
    const client = await clientPromise;
    const db = client.db();

    const [notebooks, flashcards, assignments, studyEvents, userDoc, gradeCourses] = await Promise.all([
      db.collection<NotebookRecord>("notebooks").find({ userId }).sort({ createdAt: -1 }).toArray(),
      db.collection<FlashcardRecord>("flashcards").find({ userId }).toArray(),
      db.collection<AssignmentRecord>("assignments").find({ userId }).sort({ dueDate: 1 }).toArray(),
      db.collection<{ userId: string; date: string; durationMinutes?: number; type?: string }>("studyEvents").find({ userId, type: "focus" }).toArray(),
      db.collection<{ _id?: string; preferences?: { dailyGoalMinutes?: number } }>("users").findOne({ _id: userId }),
      db.collection<GradeCourseRecord>("gradeCourses").find({ userId }).toArray(),
    ]);

    const todayBlocks: Array<{
      notebookId: string;
      notebookTitle: string;
      blockKey: string;
      completed: boolean;
      block: ScheduleBlock;
    }> = [];

    const upcomingExams: Array<{
      notebookId: string;
      notebookTitle: string;
      subject: string;
      examDate: string;
      daysRemaining: number;
    }> = [];

    let missedBlocksCount = 0;

    for (const nb of notebooks) {
      const nbId = String(nb._id);
      const completedSet = new Set(Array.isArray(nb.completedBlocks) ? nb.completedBlocks : []);
      const sched =
        nb.generatedSchedule && typeof nb.generatedSchedule === "object" && !Array.isArray(nb.generatedSchedule)
          ? nb.generatedSchedule
          : {};

      const blocksForToday = Array.isArray(sched[today]) ? sched[today] : [];
      for (const blk of blocksForToday) {
        const key = blockCompletionKey(today, blk.start_time, blk.subject);
        todayBlocks.push({
          notebookId: nbId,
          notebookTitle: nb.title,
          blockKey: key,
          completed: completedSet.has(key),
          block: blk,
        });
      }

      for (const [d, list] of Object.entries(sched)) {
        if (d < today && Array.isArray(list)) {
          for (const b of list) {
            if (!completedSet.has(blockCompletionKey(d, b.start_time, b.subject))) {
              missedBlocksCount += 1;
            }
          }
        }
      }

      for (const [subject, examDate] of Object.entries(nb.subjectExamDates || {})) {
        const days = daysUntilDate(examDate);
        if (days !== null && days >= 0 && days <= 45) {
          upcomingExams.push({
            notebookId: nbId,
            notebookTitle: nb.title,
            subject,
            examDate,
            daysRemaining: days,
          });
        }
      }
    }

    todayBlocks.sort((a, b) => a.block.start_time.localeCompare(b.block.start_time));
    upcomingExams.sort((a, b) => a.daysRemaining - b.daysRemaining);

    // Due flashcards grouped by notebook
    const dueByNotebook = new Map<string, number>();
    let totalDueFlashcards = 0;
    for (const card of flashcards) {
      if (isFlashcardDue(card)) {
        totalDueFlashcards += 1;
        dueByNotebook.set(card.notebookId, (dueByNotebook.get(card.notebookId) || 0) + 1);
      }
    }
    const flashcardDecks = notebooks
      .map((nb) => ({
        notebookId: String(nb._id),
        notebookTitle: nb.title,
        dueCount: dueByNotebook.get(String(nb._id)) || 0,
      }))
      .filter((d) => d.dueCount > 0);

    // Open assignments sorted by urgency
    const openAssignments = assignments.filter((a) => a.status !== "done");

    // Weekly focus minutes + consecutive day streak
    const minutesByDay = new Map<string, number>();
    for (const ev of studyEvents) {
      minutesByDay.set(ev.date, (minutesByDay.get(ev.date) || 0) + (ev.durationMinutes || 0));
    }
    let streakDays = 0;
    const cursor = new Date();
    // If today has 0 minutes yet, check if yesterday started an active streak
    if ((minutesByDay.get(toLocalYyyyMmDd(cursor)) || 0) === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while ((minutesByDay.get(toLocalYyyyMmDd(cursor)) || 0) > 0 && streakDays < 365) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    const todayMinutes = minutesByDay.get(today) || 0;
    const dailyGoalMinutes = userDoc?.preferences?.dailyGoalMinutes ?? 90;
    const semesterGpa = gradeCourses.length > 0 ? computeSemesterGpa(gradeCourses) : null;

    return NextResponse.json({
      today,
      notebookCount: notebooks.length,
      todayBlocks,
      missedBlocksCount,
      upcomingExams,
      totalDueFlashcards,
      flashcardDecks,
      openAssignments,
      streakDays,
      todayMinutes,
      dailyGoalMinutes,
      semesterGpa,
    });
  } catch (err) {
    console.error("Today GET error:", err);
    return NextResponse.json({ error: "Failed to load daily command center" }, { status: 500 });
  }
}

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const result = await seedDemoWorkspace(userId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("Seed sample workspace error:", err);
    return NextResponse.json({ error: "Failed to seed sample workspace" }, { status: 500 });
  }
}
