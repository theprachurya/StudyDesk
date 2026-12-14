import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import {
  computeCourseMetrics,
  computeSemesterGpa,
  type AssessmentItem,
  type GradeCourseRecord,
} from "@/lib/grades";
import { z } from "zod";

const AssessmentSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  weightPct: z.number().min(0).max(100),
  scorePct: z.number().min(0).max(100).nullable(),
});

const CreateCourseSchema = z.object({
  courseName: z.string().min(1, "Course name is required").max(100),
  courseCode: z.string().max(20).optional(),
  notebookId: z.string().optional(),
  credits: z.number().min(0.5).max(12).default(3),
  targetPct: z.number().min(1).max(100).default(90),
  assessments: z.array(AssessmentSchema).default([]),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const client = await clientPromise;
    const courses = await client
      .db()
      .collection<GradeCourseRecord>("gradeCourses")
      .find({ userId })
      .sort({ createdAt: -1 })
      .toArray();

    const enriched = courses.map((c) => ({
      ...c,
      metrics: computeCourseMetrics(c),
    }));
    const semester = computeSemesterGpa(courses);

    return NextResponse.json({ courses: enriched, semester });
  } catch (err) {
    console.error("Grades GET error:", err);
    return NextResponse.json({ error: "Failed to load grade predictor" }, { status: 500 });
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
    const parsed = CreateCourseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid course grade data" },
        { status: 400 },
      );
    }

    const assessments: AssessmentItem[] = parsed.data.assessments.map((a, idx) => ({
      id: a.id || `asm_${idx}_${crypto.randomUUID().slice(0, 6)}`,
      name: a.name.trim(),
      weightPct: a.weightPct,
      scorePct: a.scorePct,
    }));

    const doc: Omit<GradeCourseRecord, "_id"> = {
      id: `grd_${crypto.randomUUID().slice(0, 10)}`,
      userId,
      notebookId: parsed.data.notebookId || undefined,
      courseCode: parsed.data.courseCode?.trim().toUpperCase() || "",
      courseName: parsed.data.courseName.trim(),
      credits: parsed.data.credits,
      targetPct: parsed.data.targetPct,
      assessments,
      createdAt: new Date().toISOString(),
    };

    const client = await clientPromise;
    await client.db().collection<GradeCourseRecord>("gradeCourses").insertOne(doc);

    return NextResponse.json(
      { ok: true, course: { ...doc, metrics: computeCourseMetrics(doc) } },
      { status: 201 },
    );
  } catch (err) {
    console.error("Grades POST error:", err);
    return NextResponse.json({ error: "Failed to create course" }, { status: 500 });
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
      courseName?: string;
      courseCode?: string;
      notebookId?: string;
      targetPct?: number;
      credits?: number;
      assessments?: AssessmentItem[];
    };

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Course id is required" }, { status: 400 });
    }

    const updates: Partial<GradeCourseRecord> = { updatedAt: new Date().toISOString() };
    if (typeof body.courseName === "string" && body.courseName.trim()) {
      updates.courseName = body.courseName.trim().slice(0, 100);
    }
    if (typeof body.courseCode === "string") {
      updates.courseCode = body.courseCode.trim().toUpperCase().slice(0, 20);
    }
    if (typeof body.notebookId === "string") {
      updates.notebookId = body.notebookId || undefined;
    }
    if (typeof body.targetPct === "number" && body.targetPct >= 1 && body.targetPct <= 100) {
      updates.targetPct = body.targetPct;
    }
    if (typeof body.credits === "number" && body.credits >= 0.5 && body.credits <= 12) {
      updates.credits = body.credits;
    }
    if (Array.isArray(body.assessments)) {
      updates.assessments = body.assessments.map((a, idx) => ({
        id: a.id || `asm_${idx}_${crypto.randomUUID().slice(0, 6)}`,
        name: String(a.name || "Assessment").trim(),
        weightPct: Math.max(0, Math.min(100, Number(a.weightPct) || 0)),
        scorePct:
          a.scorePct === null || a.scorePct === undefined || String(a.scorePct) === ""
            ? null
            : Math.max(0, Math.min(100, Number(a.scorePct))),
      }));
    }

    const client = await clientPromise;
    const col = client.db().collection<GradeCourseRecord>("gradeCourses");
    const res = await col.updateOne({ userId, id }, { $set: updates });
    if (res.matchedCount === 0) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const updated = await col.findOne({ userId, id });
    return NextResponse.json({
      ok: true,
      course: updated ? { ...updated, metrics: computeCourseMetrics(updated) } : null,
    });
  } catch (err) {
    console.error("Grades PATCH error:", err);
    return NextResponse.json({ error: "Failed to update course grades" }, { status: 500 });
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
    await client.db().collection<GradeCourseRecord>("gradeCourses").deleteOne({ userId, id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Grades DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete course" }, { status: 500 });
  }
}
