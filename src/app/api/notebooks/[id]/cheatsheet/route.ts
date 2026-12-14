import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise, { buildNotebookIdQuery } from "@/lib/db";
import { generateContent, resolveGeminiConfig } from "@/lib/gemini";
import { extractKeyTermsAndTopics, type MaterialChunkRecord } from "@/lib/materials";
import type { NotebookRecord } from "@/lib/planner";
import type { FlashcardRecord } from "@/lib/sm2";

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

    const [chunks, flashcards] = await Promise.all([
      db.collection<MaterialChunkRecord>("chunks").find({ userId, notebookId: id }).limit(15).toArray(),
      db.collection<FlashcardRecord>("flashcards").find({ userId, notebookId: id }).limit(20).toArray(),
    ]);

    const combinedText = [notebook.sourceNotes || "", ...chunks.map((c) => c.content)]
      .filter(Boolean)
      .join("\n\n");

    let markdown = "";
    const aiConfig = await resolveGeminiConfig(userId);
    if (aiConfig.apiKey) {
      try {
        const prompt = `Create a crisp, high-yield exam revision cheat sheet in Markdown for "${notebook.title}".
Include:
1. Core Concepts & Definitions
2. Key Formulas / Invariants / Rules of Thumb
3. Common Exam Pitfalls to Avoid
4. Rapid Self-Check Checklist

Subjects: ${(notebook.subjects || []).join(", ")}
Topics: ${JSON.stringify(notebook.topicsBySubject || {})}
Materials & Notes:
${combinedText.slice(0, 5000) || notebook.generatedGuide || ""}`;

        markdown = await generateContent(
          prompt,
          "You are an academic teaching assistant producing a concise, high-signal Markdown revision cheat sheet.",
          { userId },
        );
      } catch (err) {
        console.error("Gemini cheat sheet fallback:", err);
      }
    }

    if (!markdown.trim()) {
      const { termPairs } = extractKeyTermsAndTopics(combinedText);
      const lines: string[] = [
        `# ${notebook.title} — Revision Cheat Sheet`,
        "",
        `**Study Window:** ${notebook.startDate} → ${notebook.endDate} (${notebook.hoursPerDay}h/day)`,
      ];
      if (notebook.learningGoal) {
        lines.push(`**Goal:** ${notebook.learningGoal}`);
      }
      if (notebook.generatedGuide) {
        lines.push("", "## Strategy Summary", notebook.generatedGuide);
      }
      lines.push("", "## Subject & Topic Map");
      for (const subj of notebook.subjects || []) {
        const topics = notebook.topicsBySubject?.[subj] || [];
        const exam = notebook.subjectExamDates?.[subj];
        lines.push(`### ${subj}${exam ? ` (Exam: ${exam})` : ""}`);
        if (topics.length > 0) {
          topics.forEach((t) => lines.push(`- [ ] ${t}`));
        } else {
          lines.push("- [ ] Core definitions & edge cases", "- [ ] Timed problem sets");
        }
      }
      if (termPairs.length > 0) {
        lines.push("", "## Key Definitions & Invariants");
        termPairs.slice(0, 15).forEach((tp) => lines.push(`- **${tp.term}:** ${tp.definition}`));
      }
      if (flashcards.length > 0) {
        lines.push("", "## High-Yield Recall Prompts");
        flashcards.slice(0, 10).forEach((c) => lines.push(`- **Q:** ${c.front}\n  - **A:** ${c.back}`));
      }
      markdown = lines.join("\n");
    }

    const safeSlug =
      (notebook.title || "study-guide")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "study-guide";

    return new NextResponse(markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-cheatsheet.md"`,
      },
    });
  } catch (err) {
    console.error("Cheat sheet GET error:", err);
    return NextResponse.json({ error: "Failed to build cheat sheet" }, { status: 500 });
  }
}
