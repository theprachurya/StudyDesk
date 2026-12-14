import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise, { buildNotebookIdQuery } from "@/lib/db";
import { generateContent, resolveGeminiConfig } from "@/lib/gemini";
import type { MaterialChunkRecord } from "@/lib/materials";
import { extractJsonFromText, type NotebookRecord } from "@/lib/planner";
import {
  generateFallbackQuiz,
  gradeQuiz,
  type QuizAttemptRecord,
  type QuizQuestion,
} from "@/lib/quiz";
import { createFlashcardFromMissedQuiz, type FlashcardRecord } from "@/lib/sm2";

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

    const attempts = await db
      .collection<QuizAttemptRecord>("quizAttempts")
      .find({ userId, notebookId: id })
      .sort({ createdAt: -1 })
      .limit(15)
      .toArray();

    return NextResponse.json({
      notebookTitle: notebook.title,
      subjects: notebook.subjects || [],
      attempts,
    });
  } catch (err) {
    console.error("Quiz GET error:", err);
    return NextResponse.json({ error: "Failed to load quiz history" }, { status: 500 });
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
    const body = (await req.json()) as {
      action?: "generate" | "submit" | "send_missed_to_flashcards";
      subject?: string;
      difficulty?: "easy" | "medium" | "hard";
      count?: number;
      questions?: QuizQuestion[];
      selectedAnswers?: number[];
    };

    const client = await clientPromise;
    const db = client.db();
    const notebook = await db
      .collection<NotebookRecord>("notebooks")
      .findOne(buildNotebookIdQuery(userId, id));

    if (!notebook) {
      return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
    }

    if (body.action === "send_missed_to_flashcards") {
      const questions = Array.isArray(body.questions) ? body.questions : [];
      const selectedAnswers = Array.isArray(body.selectedAnswers) ? body.selectedAnswers : [];
      const { missedQuestions } = gradeQuiz(questions, selectedAnswers);
      if (missedQuestions.length === 0) {
        return NextResponse.json({ ok: true, addedCount: 0 });
      }
      const flashcardsCol = db.collection<FlashcardRecord>("flashcards");
      const existingCards = await flashcardsCol.find({ userId, notebookId: id }).toArray();
      const existingFronts = new Set(existingCards.map((c) => c.front.trim().toLowerCase()));
      const cards = missedQuestions
        .map((q) => createFlashcardFromMissedQuiz(q, id, userId))
        .filter((c) => {
          const norm = c.front.trim().toLowerCase();
          if (existingFronts.has(norm)) return false;
          existingFronts.add(norm);
          return true;
        });
      if (cards.length > 0) {
        await flashcardsCol.insertMany(cards);
      }
      return NextResponse.json({ ok: true, addedCount: cards.length });
    }

    if (body.action === "submit") {
      const questions = Array.isArray(body.questions) ? body.questions : [];
      const selectedAnswers = Array.isArray(body.selectedAnswers) ? body.selectedAnswers : [];
      if (questions.length === 0) {
        return NextResponse.json({ error: "No quiz questions submitted" }, { status: 400 });
      }

      const graded = gradeQuiz(questions, selectedAnswers);
      const attempt: Omit<QuizAttemptRecord, "_id"> = {
        id: `qa_${id}_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        notebookId: id,
        subjectFilter: body.subject || "all",
        difficulty: body.difficulty || "medium",
        score: graded.score,
        total: graded.total,
        accuracyPct: graded.accuracyPct,
        questions,
        selectedAnswers,
        weakSubjects: graded.weakSubjects,
        createdAt: new Date().toISOString(),
      };

      await db.collection<QuizAttemptRecord>("quizAttempts").insertOne(attempt);
      return NextResponse.json({ ok: true, attempt, missedCount: graded.missedQuestions.length });
    }

    // Default action: generate practice quiz
    const count = Math.max(3, Math.min(12, Number(body.count) || 5));
    const difficulty = body.difficulty || "medium";
    const subjectFilter = body.subject || "all";

    const [chunks, flashcards] = await Promise.all([
      db.collection<MaterialChunkRecord>("chunks").find({ userId, notebookId: id }).limit(12).toArray(),
      db.collection<FlashcardRecord>("flashcards").find({ userId, notebookId: id }).limit(20).toArray(),
    ]);

    let questions: QuizQuestion[] = [];
    const aiConfig = await resolveGeminiConfig(userId);

    if (aiConfig.apiKey) {
      try {
        const materialContext = [
          notebook.sourceNotes || "",
          ...chunks.map((c) => `[${c.filename}] ${c.content}`),
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 4500);

        const prompt = `Generate ${count} ${difficulty}-difficulty multiple-choice or true/false exam practice questions in STRICT JSON:
{
  "questions": [
    {
      "subject": "string",
      "type": "mcq" | "true_false",
      "prompt": "string",
      "options": ["string", ...],
      "correctIndex": 0,
      "explanation": "concise pedagogical explanation"
    }
  ]
}
Notebook: ${notebook.title}
Focus Subject: ${subjectFilter === "all" ? (notebook.subjects || []).join(", ") : subjectFilter}
Topics: ${JSON.stringify(notebook.topicsBySubject || {})}
Study Notes & Materials:
${materialContext || notebook.generatedGuide || "Core concepts"}`;

        const raw = await generateContent(
          prompt,
          "You are an academic exam-prep generator. Output ONLY valid JSON with key 'questions'. Ensure correctIndex is valid within options.",
          { userId, responseMimeType: "application/json" },
        );

        const parsed = extractJsonFromText(raw) as {
          questions?: Array<{
            subject?: string;
            type?: string;
            prompt?: string;
            options?: unknown[];
            correctIndex?: number;
            explanation?: string;
          }>;
        } | null;

        if (parsed && Array.isArray(parsed.questions)) {
          questions = parsed.questions
            .filter(
              (q) =>
                typeof q.prompt === "string" &&
                Array.isArray(q.options) &&
                q.options.length >= 2 &&
                typeof q.correctIndex === "number" &&
                q.correctIndex >= 0 &&
                q.correctIndex < q.options.length,
            )
            .slice(0, count)
            .map((q, idx) => ({
              id: `q_ai_${idx}_${crypto.randomUUID().slice(0, 6)}`,
              subject: String(q.subject || notebook.subjects?.[0] || "General"),
              type: q.type === "true_false" || q.options!.length === 2 ? "true_false" : "mcq",
              prompt: String(q.prompt),
              options: q.options!.map((o) => String(o)),
              correctIndex: Number(q.correctIndex),
              explanation: String(q.explanation || "Review the underlying principle in your notes."),
            }));
        }
      } catch (err) {
        console.error("Gemini quiz generation fallback:", err);
      }
    }

    if (questions.length === 0) {
      questions = generateFallbackQuiz(notebook, chunks, flashcards, {
        count,
        subject: subjectFilter,
        difficulty,
      });
    }

    return NextResponse.json({
      ok: true,
      source: aiConfig.apiKey && questions[0]?.id.startsWith("q_ai_") ? "gemini" : "grounded-offline",
      questions,
    });
  } catch (err) {
    console.error("Quiz POST error:", err);
    return NextResponse.json({ error: "Failed to process quiz" }, { status: 500 });
  }
}
