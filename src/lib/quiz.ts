import crypto from "crypto";
import { extractKeyTermsAndTopics, type MaterialChunkRecord } from "./materials.ts";
import type { NotebookRecord } from "./planner.ts";
import type { FlashcardRecord } from "./sm2.ts";

export interface QuizQuestion {
  id: string;
  subject: string;
  type: "mcq" | "true_false";
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizAttemptRecord {
  _id?: string;
  id: string;
  userId: string;
  notebookId: string;
  subjectFilter: string;
  difficulty: "easy" | "medium" | "hard";
  score: number;
  total: number;
  accuracyPct: number;
  questions: QuizQuestion[];
  selectedAnswers: number[];
  weakSubjects: string[];
  createdAt: string;
}

function rotateArray<T>(arr: T[], shift: number): T[] {
  if (arr.length === 0) return arr;
  const s = ((shift % arr.length) + arr.length) % arr.length;
  return [...arr.slice(s), ...arr.slice(0, s)];
}

export function generateFallbackQuiz(
  notebook: Pick<NotebookRecord, "_id" | "title" | "subjects" | "topicsBySubject" | "sourceNotes" | "generatedGuide">,
  chunks: Array<Pick<MaterialChunkRecord, "content" | "filename">> = [],
  flashcards: Array<Pick<FlashcardRecord, "front" | "back" | "subject">> = [],
  options: {
    count?: number;
    subject?: string;
    difficulty?: "easy" | "medium" | "hard";
  } = {},
): QuizQuestion[] {
  const count = Math.max(3, Math.min(12, options.count ?? 6));
  const subjects = Array.isArray(notebook.subjects) && notebook.subjects.length > 0
    ? notebook.subjects
    : [notebook.title || "General Study"];
  const targetSubject = options.subject && options.subject !== "all" ? options.subject : null;
  const activeSubjects = targetSubject ? [targetSubject] : subjects;

  const combinedText = [
    notebook.sourceNotes || "",
    ...chunks.map((c) => c.content),
  ]
    .filter(Boolean)
    .join("\n");

  const { termPairs } = extractKeyTermsAndTopics(combinedText);
  const questions: QuizQuestion[] = [];

  // 1. Build MCQs from extracted term-definition pairs
  const allDefs = termPairs.map((tp) => tp.definition);
  const defaultDistractors = [
    "A fixed constant used only to initialize user interface styling states.",
    "A deprecated legacy scheduling heuristic replaced in modern architectures.",
    "An external network protocol exclusively handling binary file compression.",
    "An unindexed temporary buffer discarded immediately after compilation.",
  ];

  termPairs.forEach((pair, idx) => {
    if (questions.length >= count) return;
    const subj = activeSubjects[idx % activeSubjects.length];
    const distractors = allDefs
      .filter((d) => d !== pair.definition)
      .slice(0, 3);
    while (distractors.length < 3) {
      distractors.push(defaultDistractors[(idx + distractors.length) % defaultDistractors.length]);
    }
    const rawOptions = [pair.definition, ...distractors];
    const rotated = rotateArray(rawOptions, idx + 1);
    const correctIndex = rotated.indexOf(pair.definition);

    questions.push({
      id: `q_term_${idx}_${crypto.randomUUID().slice(0, 6)}`,
      subject: subj,
      type: "mcq",
      prompt: `Which description accurately defines "${pair.term}"?`,
      options: rotated,
      correctIndex,
      explanation: `${pair.term}: ${pair.definition}`,
    });
  });

  // 2. Build cloze / key-sentence recall questions directly from prose in notes/chunks
  const sentences = combinedText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*•#\d.)]+\s*/, "").trim())
    .filter((s) => s.length >= 35 && s.length <= 220 && !s.includes("?") && !/^http/i.test(s));

  const seenCloze = new Set<string>();
  const sentenceKeywords: Array<{ sentence: string; keyword: string; masked: string }> = [];
  for (const sent of sentences) {
    const words = sent
      .replace(/[^A-Za-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 6 && !/^(because|through|between|during|before|within|without|however|therefore|example)$/i.test(w));
    if (words.length === 0) continue;
    // Prefer capitalized or technical longest word
    const keyword = [...words].sort((a, b) => {
      const aCap = /^[A-Z]/.test(a) ? 3 : 0;
      const bCap = /^[A-Z]/.test(b) ? 3 : 0;
      return b.length + bCap - (a.length + aCap);
    })[0];
    const key = keyword.toLowerCase();
    if (seenCloze.has(key) || termPairs.some((tp) => tp.term.toLowerCase() === key)) continue;
    seenCloze.add(key);
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const masked = sent.replace(new RegExp(`\\b${escaped}\\b`), "________");
    if (masked !== sent) {
      sentenceKeywords.push({ sentence: sent, keyword, masked });
    }
  }

  const clozePool = sentenceKeywords.map((item) => item.keyword);
  const fallbackTerms = [
    ...termPairs.map((tp) => tp.term),
    ...Object.values(notebook.topicsBySubject || {}).flat(),
    "Concurrency",
    "Convergence",
    "Invariant",
    "Normalization",
  ];

  sentenceKeywords.forEach((item, idx) => {
    if (questions.length >= count) return;
    const subj = activeSubjects[idx % activeSubjects.length];
    const distractors = [...clozePool, ...fallbackTerms]
      .filter((w) => w.toLowerCase() !== item.keyword.toLowerCase())
      .filter((w, i, arr) => arr.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i)
      .slice(0, 3);
    while (distractors.length < 3) {
      distractors.push(`Concept ${distractors.length + 1}`);
    }
    const rawOptions = [item.keyword, ...distractors];
    const rotated = rotateArray(rawOptions, idx + 1);
    questions.push({
      id: `q_cloze_${idx}_${crypto.randomUUID().slice(0, 6)}`,
      subject: subj,
      type: "mcq",
      prompt: `Fill in the missing term from your notes: "${item.masked}"`,
      options: rotated,
      correctIndex: rotated.indexOf(item.keyword),
      explanation: `From your course material: "${item.sentence}"`,
    });
  });

  // 3. Build questions from existing flashcards if needed
  const relevantCards = flashcards.filter(
    (c) => !targetSubject || c.subject.toLowerCase() === targetSubject.toLowerCase(),
  );
  relevantCards.forEach((card, idx) => {
    if (questions.length >= count) return;
    const distractors = flashcards
      .filter((other) => other.back !== card.back)
      .map((other) => other.back)
      .slice(0, 3);
    while (distractors.length < 3) {
      distractors.push(defaultDistractors[(idx + distractors.length) % defaultDistractors.length]);
    }
    const rawOptions = [card.back, ...distractors];
    const rotated = rotateArray(rawOptions, idx + 2);
    questions.push({
      id: `q_fc_${idx}_${crypto.randomUUID().slice(0, 6)}`,
      subject: card.subject || activeSubjects[0],
      type: "mcq",
      prompt: card.front,
      options: rotated,
      correctIndex: rotated.indexOf(card.back),
      explanation: `Correct answer: ${card.back}`,
    });
  });

  // 4. Build topic-based self-check questions from topicsBySubject
  let topicCounter = 0;
  for (const subj of activeSubjects) {
    const topics = notebook.topicsBySubject?.[subj] || [];
    for (const topic of topics) {
      if (questions.length >= count) break;
      const otherTopics = topics.filter((t) => t !== topic);
      const promptOptions = [
        `State the core definition, key invariants, and work through one example for ${topic}`,
        `Skip ${topic} entirely during spaced review`,
        `Memorize only the chapter title without practicing ${otherTopics[0] || "worked examples"}`,
        `Defer all review of ${topic} until after the final assessment`,
      ];
      const rotated = rotateArray(promptOptions, topicCounter + 1);
      questions.push({
        id: `q_top_${topicCounter}_${crypto.randomUUID().slice(0, 6)}`,
        subject: subj,
        type: "mcq",
        prompt: `How should you verify mastery of "${topic}" in ${subj} before an exam?`,
        options: rotated,
        correctIndex: rotated.indexOf(promptOptions[0]),
        explanation: `Mastery of ${topic} requires recalling first principles, verifying edge cases, and solving problems without notes.`,
      });
      topicCounter += 1;
    }
  }

  // 5. Guarantee at least `Math.min(count, 4)` clean subject questions even on brand-new minimal notebooks
  let padIdx = 0;
  while (questions.length < Math.min(count, 4)) {
    const subj = activeSubjects[padIdx % activeSubjects.length];
    const opts = [
      `Break ${subj} into timed active-recall blocks paired with practice problems`,
      `Read notes once without testing comprehension`,
      `Cram all ${subj} chapters in a single late-night session`,
      `Ignore weak topics identified in past reviews`,
    ];
    const rotated = rotateArray(opts, padIdx + 1);
    questions.push({
      id: `q_core_${padIdx}_${crypto.randomUUID().slice(0, 6)}`,
      subject: subj,
      type: "mcq",
      prompt: `For ${subj} (${notebook.title}), which study approach best prevents the forgetting curve?`,
      options: rotated,
      correctIndex: rotated.indexOf(opts[0]),
      explanation: `Spaced active recall in focused blocks outperforms single-pass cramming for ${subj}.`,
    });
    padIdx += 1;
  }

  return questions.slice(0, count);
}

export function gradeQuiz(
  questions: QuizQuestion[],
  selectedAnswers: number[],
): {
  score: number;
  total: number;
  accuracyPct: number;
  weakSubjects: string[];
  missedQuestions: QuizQuestion[];
} {
  let score = 0;
  const missedBySubject = new Map<string, number>();
  const missedQuestions: QuizQuestion[] = [];

  questions.forEach((q, idx) => {
    const picked = selectedAnswers[idx];
    if (picked === q.correctIndex) {
      score += 1;
    } else {
      missedQuestions.push(q);
      missedBySubject.set(q.subject, (missedBySubject.get(q.subject) || 0) + 1);
    }
  });

  const total = questions.length;
  const accuracyPct = total > 0 ? Math.round((score / total) * 100) : 0;
  const weakSubjects = Array.from(missedBySubject.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([s]) => s);

  return {
    score,
    total,
    accuracyPct,
    weakSubjects,
    missedQuestions,
  };
}
