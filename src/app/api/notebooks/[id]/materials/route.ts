import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise, { buildNotebookIdQuery } from "@/lib/db";
import {
  extractKeyTermsAndTopics,
  extractTextFromBuffer,
  MAX_MATERIAL_BYTES,
  splitTextIntoChunks,
  type MaterialChunkRecord,
  type MaterialRecord,
} from "@/lib/materials";
import type { NotebookRecord } from "@/lib/planner";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  const { id } = await params;

  try {
    const client = await clientPromise;
    const db = client.db();
    const notebook = await db
      .collection<NotebookRecord>("notebooks")
      .findOne(buildNotebookIdQuery(userId, id));

    if (!notebook) {
      return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
    }

    const materials = await db
      .collection<MaterialRecord>("studyMaterials")
      .find({ userId, notebookId: id })
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json({
      materials,
      sourceNotes: notebook.sourceNotes || "",
      topicsBySubject: notebook.topicsBySubject || {},
    });
  } catch (err) {
    console.error("Materials GET error:", err);
    return NextResponse.json({ error: "Failed to load course materials" }, { status: 500 });
  }
}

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
    const client = await clientPromise;
    const db = client.db();
    const notebooksCol = db.collection<NotebookRecord>("notebooks");
    const notebook = await notebooksCol.findOne(buildNotebookIdQuery(userId, id));

    if (!notebook) {
      return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
    }

    const contentType = req.headers.get("content-type") || "";
    let filename = "lecture_notes.md";
    let mimeType = "text/markdown";
    let extractedText = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const rawText = formData.get("rawText");
      const titleInput = formData.get("title");

      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_MATERIAL_BYTES) {
          return NextResponse.json({ error: "File exceeds 8 MB limit." }, { status: 400 });
        }
        filename = file.name;
        mimeType = file.type || "application/octet-stream";
        const buf = Buffer.from(await file.arrayBuffer());
        extractedText = await extractTextFromBuffer(buf, file.name);
      } else if (typeof rawText === "string" && rawText.trim()) {
        filename =
          (typeof titleInput === "string" && titleInput.trim() ? titleInput.trim() : "Pasted Notes") +
          ".md";
        extractedText = rawText.trim();
      } else {
        return NextResponse.json(
          { error: "Provide a PDF/DOCX/TXT/MD file or paste study notes." },
          { status: 400 },
        );
      }
    } else {
      const body = (await req.json()) as { title?: string; content?: string };
      if (!body.content || !body.content.trim()) {
        return NextResponse.json({ error: "Note content is required." }, { status: 400 });
      }
      filename = `${(body.title || "Lecture Notes").trim()}.md`;
      extractedText = body.content.trim();
    }

    const chunks = splitTextIntoChunks(extractedText, 900, 120);
    const { topics } = extractKeyTermsAndTopics(extractedText);
    const nowIso = new Date().toISOString();
    const materialId = `mat_${id}_${crypto.randomUUID().slice(0, 8)}`;

    const materialDoc: Omit<MaterialRecord, "_id"> = {
      id: materialId,
      userId,
      notebookId: id,
      filename,
      mimeType,
      charCount: extractedText.length,
      chunkCount: chunks.length,
      extractedTopics: topics,
      preview: extractedText.slice(0, 260),
      createdAt: nowIso,
    };

    await db.collection<MaterialRecord>("studyMaterials").insertOne(materialDoc);

    if (chunks.length > 0) {
      await db.collection<MaterialChunkRecord>("chunks").insertMany(
        chunks.map((content, chunkIndex) => ({
          id: `chk_${materialId}_${chunkIndex}`,
          materialId,
          userId,
          notebookId: id,
          filename,
          chunkIndex,
          content,
          createdAt: nowIso,
        })),
      );
    }

    // Append concise excerpt to notebook sourceNotes & merge discovered topics into first subject
    const prevNotes = notebook.sourceNotes ? `${notebook.sourceNotes}\n\n` : "";
    const nextNotes = `${prevNotes}[${filename}]\n${extractedText}`.slice(0, 18000);
    const nextTopicsBySubject = { ...(notebook.topicsBySubject || {}) };
    const firstSubj = notebook.subjects?.[0];
    if (firstSubj && topics.length > 0) {
      const existing = nextTopicsBySubject[firstSubj] || [];
      nextTopicsBySubject[firstSubj] = Array.from(new Set([...existing, ...topics])).slice(0, 20);
    }

    await notebooksCol.updateOne(buildNotebookIdQuery(userId, id), {
      $set: {
        sourceNotes: nextNotes,
        topicsBySubject: nextTopicsBySubject,
      },
    });

    return NextResponse.json({
      ok: true,
      material: materialDoc,
      extractedTopics: topics,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to ingest course material";
    console.error("Materials POST error:", err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  const { id } = await params;
  const materialId = req.nextUrl.searchParams.get("materialId") || "";

  if (!materialId) {
    return NextResponse.json({ error: "materialId is required" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db();
    const matCol = db.collection<MaterialRecord>("studyMaterials");
    const target = await matCol.findOne({ userId, notebookId: id, id: materialId });
    await matCol.deleteOne({
      userId,
      notebookId: id,
      id: materialId,
    });
    await db.collection<MaterialChunkRecord>("chunks").deleteMany({
      userId,
      notebookId: id,
      materialId,
    });

    if (target?.filename) {
      const nbCol = db.collection<NotebookRecord>("notebooks");
      const notebook = await nbCol.findOne(buildNotebookIdQuery(userId, id));
      if (notebook?.sourceNotes) {
        const marker = `[${target.filename}]`;
        const sections = notebook.sourceNotes.split(/\n\n(?=\[[^\]]+\]\n)/);
        const remaining = sections.filter((s) => !s.startsWith(`${marker}\n`)).join("\n\n").trim();
        if (remaining !== notebook.sourceNotes) {
          await nbCol.updateOne(buildNotebookIdQuery(userId, id), {
            $set: { sourceNotes: remaining },
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Materials DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete material" }, { status: 500 });
  }
}
