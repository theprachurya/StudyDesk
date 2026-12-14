"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/comic/Panel";
import type { FlashcardRecord, Sm2Quality } from "@/lib/sm2";

interface CrossCourseCard extends FlashcardRecord {
  notebookTitle: string;
}

export default function GlobalReviewPage() {
  const [cards, setCards] = useState<CrossCourseCard[]>([]);
  const [totalCards, setTotalCards] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const res = await fetch("/api/flashcards/due");
        if (res.ok && !ignore) {
          const data = (await res.json()) as {
            totalCards?: number;
            cards?: CrossCourseCard[];
          };
          setCards(data.cards || []);
          setTotalCards(data.totalCards || 0);
        }
      } catch {
        if (!ignore) setErrorMsg("Failed to load daily SM-2 review queue.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void init();
    return () => {
      ignore = true;
    };
  }, []);

  const activeCard = cards[0] || null;

  const handleRate = useCallback(
    async (quality: Sm2Quality) => {
      if (!activeCard || submitting) return;
      setSubmitting(true);
      setErrorMsg("");
      try {
        const res = await fetch("/api/flashcards/due", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId: activeCard.id, quality }),
        });
        if (!res.ok) throw new Error("Review failed");
        setReviewedCount((c) => c + 1);
        setIsFlipped(false);
        setCards((prev) => prev.slice(1));
      } catch {
        setErrorMsg("Unable to record review rating.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeCard, submitting],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")
      ) {
        return;
      }
      if (!activeCard) return;
      if (e.code === "Space") {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (isFlipped) {
        if (e.key === "1") void handleRate(1);
        else if (e.key === "2") void handleRate(3);
        else if (e.key === "3") void handleRate(4);
        else if (e.key === "4") void handleRate(5);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCard, isFlipped, handleRate]);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <span className="inline-block px-2 py-0.5 bg-zap text-[#141414] font-label-mono text-xs uppercase font-bold border-2 border-black-border -skew-x-2 mb-2">
            Cross-Course SM-2 Queue
          </span>
          <h1 className="font-display-xl text-4xl md:text-5xl text-primary -skew-x-2 uppercase">
            DAILY RECALL SESSION
          </h1>
        </div>
        <div className="font-label-mono text-xs font-bold uppercase bg-surface border-4 border-black-border px-4 py-2">
          {cards.length} Due · {reviewedCount} Reviewed Today · {totalCards} Total Cards
        </div>
      </div>

      {errorMsg && (
        <div className="border-4 border-black-border bg-pow text-white p-3 font-label-mono text-xs uppercase font-bold">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <Panel color="var(--paper)" className="p-16 text-center">
          <p className="font-headline-lg text-2xl uppercase animate-pulse">Gathering Due Cards Across All Courses...</p>
        </Panel>
      ) : !activeCard ? (
        <Panel color="var(--paper)" className="p-12 text-center space-y-4">
          <h2 className="font-display-xl text-3xl uppercase text-primary">
            All Caught Up Across Every Course!
          </h2>
          <p className="font-body-md text-on-surface-variant max-w-lg mx-auto">
            {reviewedCount > 0
              ? `Awesome work — you completed ${reviewedCount} spaced-repetition review${reviewedCount === 1 ? "" : "s"} in this session.`
              : "Zero flashcards are due right now. Open any Study Plan to browse all cards or synthesize new ones from notes."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/today"
              className="bg-primary text-white font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow uppercase"
            >
              Back to Today
            </Link>
            <Link
              href="/notebooks"
              className="bg-zap text-[#141414] font-headline-md px-5 py-2.5 border-4 border-black-border brutal-shadow uppercase"
            >
              Browse Study Plans
            </Link>
          </div>
        </Panel>
      ) : (
        <div className="space-y-4">
          <div
            onClick={() => setIsFlipped((prev) => !prev)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") setIsFlipped((prev) => !prev);
            }}
            className="cursor-pointer border-4 border-black-border bg-surface p-8 min-h-[260px] flex flex-col justify-between brutal-shadow"
          >
            <div className="flex flex-wrap justify-between items-center gap-2 font-label-mono text-xs uppercase">
              <div className="flex flex-wrap gap-2">
                <span className="bg-secondary text-white border-2 border-black-border px-2 py-0.5 font-bold">
                  {activeCard.notebookTitle}
                </span>
                <span className="bg-zap text-[#141414] border-2 border-black-border px-2 py-0.5 font-bold">
                  {activeCard.subject}
                </span>
              </div>
              <span className="text-on-surface-variant">
                {cards.length} remaining · Ease {activeCard.easeFactor.toFixed(2)} · Rep {activeCard.repetitions}
              </span>
            </div>

            <div className="py-8 text-center">
              <span className="font-label-mono text-xs uppercase text-primary font-bold block mb-2">
                {isFlipped ? "Answer" : "Recall Prompt (Click or Press Space to Reveal)"}
              </span>
              <p className="font-headline-lg text-2xl md:text-3xl leading-snug">
                {isFlipped ? activeCard.back : activeCard.front}
              </p>
            </div>

            <div className="flex justify-between items-center font-label-mono text-xs uppercase text-on-surface-variant">
              <Link
                href={`/notebooks/${activeCard.notebookId}/flashcards`}
                onClick={(e) => e.stopPropagation()}
                className="underline hover:text-primary"
              >
                Open Course Deck →
              </Link>
              <span>{isFlipped ? "Rate recall with keys 1 – 4 below" : "Tap card to reveal"}</span>
            </div>
          </div>

          {isFlipped && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRate(1)}
                className="bg-pow text-white border-4 border-black-border p-3 font-headline-md uppercase brutal-shadow"
              >
                1 · Again (1d)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRate(3)}
                className="bg-zap text-[#141414] border-4 border-black-border p-3 font-headline-md uppercase brutal-shadow"
              >
                2 · Hard
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRate(4)}
                className="bg-secondary text-white border-4 border-black-border p-3 font-headline-md uppercase brutal-shadow"
              >
                3 · Good
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRate(5)}
                className="bg-streak text-[#141414] border-4 border-black-border p-3 font-headline-md uppercase brutal-shadow"
              >
                4 · Easy
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
