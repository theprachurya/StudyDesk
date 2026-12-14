"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Panel } from "@/components/comic/Panel";
import type { FlashcardRecord, Sm2Quality } from "@/lib/sm2";

export default function FlashcardsPage() {
  const params = useParams();
  const questId = params.id as string;

  const [cards, setCards] = useState<FlashcardRecord[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<"due" | "all">("due");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [showListView, setShowListView] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [frontInput, setFrontInput] = useState("");
  const [backInput, setBackInput] = useState("");
  const [subjectInput, setSubjectInput] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let ignore = false;
    async function loadDeck() {
      try {
        const res = await fetch(`/api/notebooks/${questId}/flashcards`);
        if (res.ok && !ignore) {
          const data = (await res.json()) as {
            cards?: FlashcardRecord[];
            subjects?: string[];
          };
          setCards(data.cards || []);
          setSubjects(data.subjects || []);
          setNowMs(Date.now());
          if (data.subjects && data.subjects.length > 0) {
            setSubjectInput((prev) => prev || data.subjects![0]);
          }
        }
      } catch {
        if (!ignore) setErrorMsg("Unable to load spaced-repetition deck right now.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void loadDeck();
    return () => {
      ignore = true;
    };
  }, [questId]);

  const deckCards = useMemo(() => {
    const byMode =
      filterMode === "all"
        ? cards
        : cards.filter((c) => {
            const t = new Date(c.dueAt).getTime();
            return !Number.isFinite(t) || t <= nowMs;
          });
    if (subjectFilter === "all") return byMode;
    return byMode.filter((c) => c.subject === subjectFilter);
  }, [cards, filterMode, subjectFilter, nowMs]);

  const safeIndex = deckCards.length > 0 ? currentIndex % deckCards.length : 0;
  const activeCard = deckCards[safeIndex] || null;

  const handleRate = useCallback(
    async (quality: Sm2Quality) => {
      if (!activeCard || submitting) return;
      setSubmitting(true);
      setErrorMsg("");
      try {
        const res = await fetch(`/api/notebooks/${questId}/flashcards`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "review", cardId: activeCard.id, quality }),
        });
        if (!res.ok) throw new Error("Failed to save review");
        const data = (await res.json()) as { card?: FlashcardRecord };
        if (data.card) {
          setCards((prev) => prev.map((c) => (c.id === data.card!.id ? data.card! : c)));
        }
        setNowMs(Date.now());
        setIsFlipped(false);
        if (filterMode === "all") {
          setCurrentIndex((prev) => (deckCards.length > 1 ? (prev + 1) % deckCards.length : 0));
        } else {
          setCurrentIndex((prev) => (prev >= Math.max(0, deckCards.length - 1) ? 0 : prev));
        }
      } catch {
        setErrorMsg("Could not record SM-2 interval update.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeCard, submitting, questId, deckCards.length, filterMode],
  );

  async function handleDeleteCard(cardId: string) {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
    setIsFlipped(false);
    await fetch(
      `/api/notebooks/${questId}/flashcards?cardId=${encodeURIComponent(cardId)}`,
      { method: "DELETE" },
    );
  }

  // Space to flip, 1-4 to grade recall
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

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    if (!frontInput.trim() || !backInput.trim()) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/flashcards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          front: frontInput.trim(),
          back: backInput.trim(),
          subject: subjectInput || subjects[0] || "General",
        }),
      });
      if (!res.ok) throw new Error("Failed to add card");
      const data = (await res.json()) as { card?: FlashcardRecord };
      if (data.card) {
        setCards((prev) => [...prev, data.card!]);
      }
      setFrontInput("");
      setBackInput("");
      setShowAddForm(false);
    } catch {
      setErrorMsg("Could not create custom flashcard.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSyncFromNotes() {
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/notebooks/${questId}/flashcards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "synthesize_from_notes" }),
      });
      if (!res.ok) throw new Error("Failed to sync flashcards");
      const data = (await res.json()) as { cards?: FlashcardRecord[] };
      if (data.cards) {
        setCards(data.cards);
        setNowMs(Date.now());
      }
    } catch {
      setErrorMsg("Could not synthesize flashcards from notes.");
    } finally {
      setSubmitting(false);
    }
  }

  const dueCount = cards.filter((c) => {
    const t = new Date(c.dueAt).getTime();
    return !Number.isFinite(t) || t <= nowMs;
  }).length;

  return (
    <div className="flex-1 flex flex-col gap-5 overflow-y-auto pb-8 pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFilterMode("due");
              setCurrentIndex(0);
              setIsFlipped(false);
            }}
            className={`px-4 py-1.5 border-4 border-black-border font-label-mono text-xs uppercase font-bold ${
              filterMode === "due" ? "bg-zap text-[#141414] brutal-shadow" : "bg-surface text-on-surface"
            }`}
          >
            Due Now ({dueCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterMode("all");
              setCurrentIndex(0);
              setIsFlipped(false);
            }}
            className={`px-4 py-1.5 border-4 border-black-border font-label-mono text-xs uppercase font-bold ${
              filterMode === "all" ? "bg-zap text-[#141414] brutal-shadow" : "bg-surface text-on-surface"
            }`}
          >
            All Cards ({cards.length})
          </button>
          {subjects.length > 0 && (
            <select
              aria-label="Filter flashcards by subject"
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setCurrentIndex(0);
                setIsFlipped(false);
              }}
              className="border-4 border-black-border bg-surface px-2.5 py-1 font-label-mono text-xs uppercase font-bold"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowListView((p) => !p)}
            className={`px-3 py-1.5 border-4 border-black-border font-label-mono text-xs uppercase font-bold ${
              showListView ? "bg-secondary text-white" : "bg-surface text-on-surface"
            }`}
          >
            {showListView ? "Study View" : "Deck List"}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSyncFromNotes()}
            className="px-3 py-1.5 bg-zap text-[#141414] border-4 border-black-border font-label-mono text-xs uppercase font-bold brutal-shadow"
          >
            ⚡ Sync from Notes
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="px-3 py-1.5 bg-secondary text-white border-4 border-black-border font-label-mono text-xs uppercase font-bold brutal-shadow"
          >
            {showAddForm ? "Close Form" : "+ Add Card"}
          </button>
          <a
            href={`/api/notebooks/${questId}/flashcards?format=anki`}
            className="px-3 py-1.5 bg-surface text-on-surface border-4 border-black-border font-label-mono text-xs uppercase font-bold brutal-shadow hover:bg-surface-variant"
          >
            Export Anki (.tsv)
          </a>
        </div>
      </div>

      {errorMsg && (
        <div className="border-4 border-black-border bg-pow text-white p-3 font-label-mono text-xs uppercase font-bold">
          {errorMsg}
        </div>
      )}

      {showAddForm && (
        <Panel color="var(--paper)" className="border-4 border-black-border">
          <form onSubmit={handleAddCard} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Front Question / Prompt</label>
                <input
                  value={frontInput}
                  onChange={(e) => setFrontInput(e.target.value)}
                  required
                  placeholder="e.g. State Bayes' Theorem and the prior assumption"
                  className="w-full border-4 border-black-border p-2 font-body-md font-bold bg-surface"
                />
              </div>
              <div>
                <label className="block font-label-mono text-xs uppercase font-bold mb-1">Subject Tag</label>
                <input
                  value={subjectInput}
                  onChange={(e) => setSubjectInput(e.target.value)}
                  placeholder="Topic tag"
                  className="w-full border-4 border-black-border p-2 font-body-md font-bold bg-surface"
                />
              </div>
            </div>
            <div>
              <label className="block font-label-mono text-xs uppercase font-bold mb-1">Back Answer / Recall Cue</label>
              <textarea
                rows={2}
                value={backInput}
                onChange={(e) => setBackInput(e.target.value)}
                required
                placeholder="Write a crisp, self-testable answer..."
                className="w-full border-4 border-black-border p-2 font-body-md font-bold bg-surface"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="bg-pow text-white font-headline-md px-5 py-2 border-4 border-black-border brutal-shadow uppercase"
              >
                Save to Deck
              </button>
            </div>
          </form>
        </Panel>
      )}

      {loading ? (
        <Panel color="var(--paper)" className="py-16 text-center">
          <p className="font-headline-lg text-2xl uppercase animate-pulse">Preparing SM-2 Active Recall Deck...</p>
        </Panel>
      ) : showListView ? (
        <div className="space-y-3">
          {deckCards.length === 0 ? (
            <Panel color="var(--paper)" className="p-8 text-center">
              <p className="font-body-md font-bold">No cards match this filter.</p>
            </Panel>
          ) : (
            deckCards.map((c) => (
              <Panel key={c.id} color="var(--paper)" className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap gap-2 font-label-mono text-[11px]">
                    <span className="bg-zap text-[#141414] border border-black-border px-2 py-0.5 font-bold uppercase">
                      {c.subject}
                    </span>
                    <span className="text-on-surface-variant">
                      Interval {c.intervalDays}d · Ease {c.easeFactor.toFixed(2)} · Rep {c.repetitions}
                    </span>
                  </div>
                  <div className="font-headline-md text-base">{c.front}</div>
                  <div className="font-body-md text-sm text-on-surface-variant">{c.back}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteCard(c.id)}
                  className="border-2 border-black-border bg-error text-white px-3 py-1.5 font-label-mono text-xs uppercase font-bold shrink-0"
                >
                  Delete
                </button>
              </Panel>
            ))
          )}
        </div>
      ) : !activeCard ? (
        <Panel color="var(--paper)" className="py-12 text-center border-4 border-black-border">
          <h2 className="font-display-xl text-3xl uppercase text-primary mb-2">Deck Caught Up!</h2>
          <p className="font-body-md text-on-surface-variant mb-4">
            Zero cards due right now. Switch to &ldquo;All Cards&rdquo; to cram or add custom recall prompts.
          </p>
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className="bg-zap text-[#141414] border-4 border-black-border px-5 py-2 font-headline-md uppercase brutal-shadow"
          >
            Browse All {cards.length} Cards
          </button>
        </Panel>
      ) : (
        <div className="flex flex-col gap-4">
          <div
            onClick={() => setIsFlipped((prev) => !prev)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") setIsFlipped((prev) => !prev);
            }}
            className="cursor-pointer border-4 border-black-border bg-surface p-8 min-h-[240px] flex flex-col justify-between brutal-shadow transition-transform active:translate-y-0.5"
          >
            <div className="flex justify-between items-center font-label-mono text-xs uppercase text-on-surface-variant">
              <span className="bg-zap text-[#141414] border-2 border-black-border px-2 py-0.5 font-bold">
                {activeCard.subject}
              </span>
              <span>
                Card {safeIndex + 1} / {deckCards.length} · Ease {activeCard.easeFactor.toFixed(2)} · Rep {activeCard.repetitions}
              </span>
            </div>

            <div className="py-6 text-center">
              <span className="font-label-mono text-xs uppercase text-primary font-bold block mb-2">
                {isFlipped ? "Answer" : "Recall Prompt (Click or Press Space to Reveal)"}
              </span>
              <p className="font-headline-lg text-2xl md:text-3xl leading-snug">
                {isFlipped ? activeCard.back : activeCard.front}
              </p>
            </div>

            <div className="flex items-center justify-between font-label-mono text-xs uppercase text-on-surface-variant">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsFlipped(false);
                  setCurrentIndex((prev) => (prev - 1 + deckCards.length) % deckCards.length);
                }}
                className="border-2 border-black-border bg-surface-container px-2.5 py-1 font-bold hover:bg-zap hover:text-[#141414]"
              >
                ← Prev
              </button>
              <span>{isFlipped ? "Rate recall speed with keys 1 – 4 below" : "Tap card to reveal answer"}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteCard(activeCard.id);
                  }}
                  className="border-2 border-black-border bg-error text-white px-2 py-1 font-bold"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsFlipped(false);
                    setCurrentIndex((prev) => (prev + 1) % deckCards.length);
                  }}
                  className="border-2 border-black-border bg-surface-container px-2.5 py-1 font-bold hover:bg-zap hover:text-[#141414]"
                >
                  Next →
                </button>
              </div>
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
