import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise, { buildNotebookIdQuery } from "@/lib/db";
import { toLocalYyyyMmDd } from "@/lib/dates";
import {
  addOrUpdateScheduleBlock,
  blockCompletionKey,
  computePlanAnalytics,
  deleteScheduleBlock,
  isValidDate,
  rescheduleMissedBlocks,
  type NotebookRecord,
  type ScheduleBlock,
  type ScheduleMap,
} from "@/lib/planner";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  const { id } = await params;

  try {
    const body = (await req.json()) as {
      action?: "add" | "move" | "delete" | "reschedule_missed";
      date?: string;
      index?: number;
      targetDate?: string;
      block?: ScheduleBlock;
    };

    const client = await clientPromise;
    const notebooks = client.db().collection<NotebookRecord>("notebooks");
    const notebook = await notebooks.findOne(buildNotebookIdQuery(userId, id));

    if (!notebook) {
      return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
    }

    const currentSchedule: ScheduleMap =
      notebook.generatedSchedule &&
      typeof notebook.generatedSchedule === "object" &&
      !Array.isArray(notebook.generatedSchedule)
        ? notebook.generatedSchedule
        : {};

    let nextSchedule = currentSchedule;
    let nextCompleted = Array.isArray(notebook.completedBlocks) ? [...notebook.completedBlocks] : [];
    let movedCount = 0;

    if (body.action === "reschedule_missed") {
      const todayStr = toLocalYyyyMmDd(new Date());
      const res = rescheduleMissedBlocks(
        currentSchedule,
        nextCompleted,
        { endDate: notebook.endDate, offDays: notebook.offDays || [] },
        todayStr,
      );
      nextSchedule = res.schedule;
      movedCount = res.movedCount;
    } else if (body.action === "add") {
      if (!body.date || !isValidDate(body.date) || !body.block) {
        return NextResponse.json({ error: "Valid date and block details required." }, { status: 400 });
      }
      nextSchedule = addOrUpdateScheduleBlock(currentSchedule, body.date, body.block);
    } else if (body.action === "move") {
      if (
        !body.date ||
        !body.targetDate ||
        !isValidDate(body.targetDate) ||
        typeof body.index !== "number"
      ) {
        return NextResponse.json({ error: "Source date, index, and targetDate required." }, { status: 400 });
      }
      const existing = currentSchedule[body.date]?.[body.index];
      if (!existing) {
        return NextResponse.json({ error: "Study block not found" }, { status: 404 });
      }
      const oldKey = blockCompletionKey(body.date, existing.start_time, existing.subject);
      const mergedBlock = body.block ? { ...existing, ...body.block } : existing;
      nextSchedule = addOrUpdateScheduleBlock(
        currentSchedule,
        body.targetDate,
        mergedBlock,
        { date: body.date, index: body.index },
      );
      nextCompleted = nextCompleted.filter((k) => k !== oldKey);
    } else if (body.action === "delete") {
      if (!body.date || typeof body.index !== "number") {
        return NextResponse.json({ error: "date and index required." }, { status: 400 });
      }
      const target = currentSchedule[body.date]?.[body.index];
      nextSchedule = deleteScheduleBlock(currentSchedule, body.date, body.index);
      if (target) {
        const deletedKey = blockCompletionKey(body.date, target.start_time, target.subject);
        const stillHasKey = (nextSchedule[body.date] || []).some(
          (b) => blockCompletionKey(body.date!, b.start_time, b.subject) === deletedKey,
        );
        if (!stillHasKey) {
          nextCompleted = nextCompleted.filter((k) => k !== deletedKey);
        }
      }
    } else {
      return NextResponse.json({ error: "Invalid schedule action" }, { status: 400 });
    }

    await notebooks.updateOne(buildNotebookIdQuery(userId, id), {
      $set: { generatedSchedule: nextSchedule, completedBlocks: nextCompleted },
    });

    const analytics = computePlanAnalytics(nextSchedule, nextCompleted);

    return NextResponse.json({
      ok: true,
      movedCount,
      schedule: nextSchedule,
      completedBlocks: nextCompleted,
      analytics,
    });
  } catch (err) {
    console.error("Schedule mutation error:", err);
    return NextResponse.json({ error: "Failed to update study schedule" }, { status: 500 });
  }
}
