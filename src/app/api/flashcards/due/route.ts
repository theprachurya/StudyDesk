import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import type { NotebookRecord } from "@/lib/planner";
import { isFlashcardDue, reviewFlashcardSM2, type FlashcardRecord, type Sm2Quality } from "@/lib/sm2";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const client = await clientPromise;
    const db = client.db();

    const [notebooks, cards] = await Promise.all([
      db.collection<NotebookRecord>("notebooks").find({ userId }).toArray(),
      db.collection<FlashcardRecord>("flashcards").find({ userId }).sort({ dueAt: 1 }).toArray(),
    ]);

    const nbTitleById = new Map<string, string>();
    for (const nb of notebooks) {
      nbTitleById.set(String(nb._id), nb.title);
    }

    const dueCards = cards
      .filter((c) => isFlashcardDue(c))
      .map((c) => ({
        ...c,
        notebookTitle: nbTitleById.get(c.notebookId) || "Study Plan",
      }));

    return NextResponse.json({
      totalCards: cards.length,
      dueCount: dueCards.length,
      cards: dueCards,
    });
  } catch (err) {
    console.error("Global due flashcards GET error:", err);
    return NextResponse.json({ error: "Failed to load global review queue" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const body = (await req.json()) as { cardId?: string; quality?: number };
    const cardId = String(body.cardId || "").trim();
    const quality = Number(body.quality) as Sm2Quality;

    if (!cardId || ![1, 3, 4, 5].includes(quality)) {
      return NextResponse.json({ error: "Valid cardId and quality (1, 3, 4, 5) required" }, { status: 400 });
    }

    const client = await clientPromise;
    const col = client.db().collection<FlashcardRecord>("flashcards");
    const existing = await col.findOne({ userId, id: cardId });
    if (!existing) {
      return NextResponse.json({ error: "Flashcard not found" }, { status: 404 });
    }

    const updated = reviewFlashcardSM2(existing, quality);
    await col.updateOne(
      { userId, id: cardId },
      {
        $set: {
          easeFactor: updated.easeFactor,
          intervalDays: updated.intervalDays,
          repetitions: updated.repetitions,
          dueAt: updated.dueAt,
          lastReviewedAt: updated.lastReviewedAt,
        },
      },
    );

    return NextResponse.json({ ok: true, card: updated });
  } catch (err) {
    console.error("Global due flashcards POST error:", err);
    return NextResponse.json({ error: "Failed to record review" }, { status: 500 });
  }
}
