import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import type { AssignmentPriority, AssignmentRecord, AssignmentStatus } from "@/lib/assignments";
import { z } from "zod";

const CreateAssignmentSchema = z.object({
  title: z.string().min(1, "Assignment title is required").max(160),
  course: z.string().min(1, "Course name is required").max(80),
  notebookId: z.string().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format for due date"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  weightPct: z.number().min(0).max(100).optional(),
  status: z.enum(["todo", "in_progress", "done"]).default("todo"),
  notes: z.string().max(1000).optional(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const client = await clientPromise;
    const assignments = await client
      .db()
      .collection<AssignmentRecord>("assignments")
      .find({ userId })
      .sort({ dueDate: 1 })
      .toArray();

    return NextResponse.json({ assignments });
  } catch (err) {
    console.error("Assignments GET error:", err);
    return NextResponse.json({ error: "Failed to load assignments" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const body = await req.json();
    const parsed = CreateAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid assignment details" },
        { status: 400 },
      );
    }

    const nowIso = new Date().toISOString();
    const doc: Omit<AssignmentRecord, "_id"> = {
      id: `asgn_${crypto.randomUUID().slice(0, 10)}`,
      userId,
      notebookId: parsed.data.notebookId || undefined,
      course: parsed.data.course.trim(),
      title: parsed.data.title.trim(),
      dueDate: parsed.data.dueDate,
      priority: parsed.data.priority,
      weightPct: parsed.data.weightPct,
      status: parsed.data.status,
      notes: parsed.data.notes?.trim() || "",
      createdAt: nowIso,
    };

    const client = await clientPromise;
    await client.db().collection<AssignmentRecord>("assignments").insertOne(doc);

    return NextResponse.json({ ok: true, assignment: doc }, { status: 201 });
  } catch (err) {
    console.error("Assignments POST error:", err);
    return NextResponse.json({ error: "Failed to create assignment" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const body = (await req.json()) as {
      id?: string;
      status?: AssignmentStatus;
      priority?: AssignmentPriority;
      dueDate?: string;
      title?: string;
      notes?: string;
    };

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Assignment id is required" }, { status: 400 });
    }

    const updates: Partial<AssignmentRecord> = { updatedAt: new Date().toISOString() };
    if (body.status && ["todo", "in_progress", "done"].includes(body.status)) {
      updates.status = body.status;
    }
    if (body.priority && ["low", "medium", "high"].includes(body.priority)) {
      updates.priority = body.priority;
    }
    if (body.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)) {
      updates.dueDate = body.dueDate;
    }
    if (typeof body.title === "string" && body.title.trim()) {
      updates.title = body.title.trim().slice(0, 160);
    }
    if (typeof body.notes === "string") {
      updates.notes = body.notes.trim().slice(0, 1000);
    }

    const client = await clientPromise;
    const col = client.db().collection<AssignmentRecord>("assignments");
    const res = await col.updateOne({ userId, id }, { $set: updates });
    if (res.matchedCount === 0) {
      return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    }

    const updated = await col.findOne({ userId, id });
    return NextResponse.json({ ok: true, assignment: updated });
  } catch (err) {
    console.error("Assignments PATCH error:", err);
    return NextResponse.json({ error: "Failed to update assignment" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "id query parameter is required" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    await client.db().collection<AssignmentRecord>("assignments").deleteOne({ userId, id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Assignments DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete assignment" }, { status: 500 });
  }
}
