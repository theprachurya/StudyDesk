import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import { toLocalYyyyMmDd } from "@/lib/dates";
import type { QuizAttemptRecord } from "@/lib/quiz";

interface PomodoroDoc {
  _id?: string;
  userId: string;
  mode?: string;
  subject?: string;
  durationMinutes?: number;
  startedAt?: string | Date;
}

interface StudyEventDoc {
  _id?: string;
  userId: string;
  date: string;
  subject?: string;
  durationMinutes?: number;
  type: string;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";

  try {
    const client = await clientPromise;
    const db = client.db();

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const startOf28DaysAgo = new Date();
    startOf28DaysAgo.setDate(startOf28DaysAgo.getDate() - 28);
    const startStr = toLocalYyyyMmDd(startOf28DaysAgo);

    const [todayPomodoros, pastEvents, quizAttempts, userDoc] = await Promise.all([
      db
        .collection<PomodoroDoc>("pomodoroSessions")
        .find({
          userId,
          startedAt: { $gte: startOfToday },
        })
        .toArray(),
      db
        .collection<StudyEventDoc>("studyEvents")
        .find({
          userId,
          date: { $gte: startStr },
          type: "focus",
        })
        .toArray(),
      db
        .collection<QuizAttemptRecord>("quizAttempts")
        .find({ userId })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
      db
        .collection<{ _id?: string; preferences?: { dailyGoalMinutes?: number } }>("users")
        .findOne({ _id: userId }),
    ]);

    const focusSessions = todayPomodoros.filter((p) => p.mode === "focus").length;
    const focusMinutes = todayPomodoros
      .filter((p) => p.mode === "focus")
      .reduce((acc, curr) => acc + (curr.durationMinutes || 0), 0);
    const breakCount = todayPomodoros.filter((p) => p.mode === "break").length;

    const wellnessScore = Math.min(100, Math.round((focusMinutes / 120) * 80 + breakCount * 5));

    const heatmap: Record<string, number> = {};
    const subjectMinutesMap = new Map<string, number>();

    pastEvents.forEach((p) => {
      const mins = p.durationMinutes || 0;
      heatmap[p.date] = (heatmap[p.date] || 0) + mins;
      const subj = p.subject?.trim() || "General Focus";
      subjectMinutesMap.set(subj, (subjectMinutesMap.get(subj) || 0) + mins);
    });

    // Compute consecutive day streak ending today or yesterday
    let currentStreakDays = 0;
    const cursor = new Date();
    if ((heatmap[toLocalYyyyMmDd(cursor)] || 0) === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while ((heatmap[toLocalYyyyMmDd(cursor)] || 0) > 0 && currentStreakDays < 365) {
      currentStreakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const subjectBreakdown = Array.from(subjectMinutesMap.entries())
      .map(([subject, minutes]) => ({ subject, minutes }))
      .sort((a, b) => b.minutes - a.minutes);

    const avgQuizAccuracy =
      quizAttempts.length > 0
        ? Math.round(
            quizAttempts.reduce((acc, a) => acc + (a.accuracyPct || 0), 0) / quizAttempts.length,
          )
        : null;

    const dailyGoalMinutes = userDoc?.preferences?.dailyGoalMinutes ?? 90;

    return NextResponse.json({
      stats: {
        wellnessScore,
        focusSessions,
        focusMinutes,
        breakCount,
        currentStreakDays,
        total28DayMinutes: Object.values(heatmap).reduce((a, b) => a + b, 0),
        avgQuizAccuracy,
        quizCount: quizAttempts.length,
        dailyGoalMinutes,
      },
      heatmap,
      subjectBreakdown,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load streaks";
    console.error("Streaks GET Error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
