import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export const MAX_MATERIAL_BYTES = 8 * 1024 * 1024; // 8 MB
export const ALLOWED_MATERIAL_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"] as const;

export interface MaterialRecord {
  _id?: string;
  id: string;
  userId: string;
  notebookId: string;
  filename: string;
  mimeType: string;
  charCount: number;
  chunkCount: number;
  extractedTopics: string[];
  preview: string;
  createdAt: string;
}

export interface MaterialChunkRecord {
  _id?: string;
  id: string;
  materialId: string;
  userId: string;
  notebookId: string;
  filename: string;
  chunkIndex: number;
  content: string;
  createdAt: string;
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  filename: string,
): Promise<string> {
  const ext = getExtension(filename);
  if (!ALLOWED_MATERIAL_EXTENSIONS.includes(ext as (typeof ALLOWED_MATERIAL_EXTENSIONS)[number])) {
    throw new Error(`Unsupported file type "${ext || "unknown"}". Upload PDF, DOCX, MD, or TXT.`);
  }

  let rawText = "";
  if (ext === ".pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      rawText = result.text || "";
    } finally {
      await parser.destroy().catch(() => {});
    }
  } else if (ext === ".docx") {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || "";
  } else {
    rawText = buffer.toString("utf-8");
  }

  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/-- \d+ of \d+ --/g, "")
    .trim();

  if (!cleaned) {
    throw new Error("Could not extract readable text from this document.");
  }

  return cleaned;
}

export function splitTextIntoChunks(
  text: string,
  maxChars = 900,
  overlap = 120,
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n\n+/);
  const chunks: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (trimmed.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      let start = 0;
      const step = Math.max(100, maxChars - overlap);
      while (start < trimmed.length) {
        chunks.push(trimmed.slice(start, start + maxChars).trim());
        start += step;
      }
      continue;
    }

    if (current.length + trimmed.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${trimmed}` : trimmed;
    } else {
      if (current) chunks.push(current.trim());
      const maxTail = Math.max(0, maxChars - trimmed.length - 2);
      const tailLen = Math.min(overlap, maxTail);
      const tail = tailLen > 0 && current.length > tailLen ? current.slice(-tailLen).trim() : "";
      current = tail ? `${tail}\n\n${trimmed}` : trimmed;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

export function extractKeyTermsAndTopics(
  text: string,
): { topics: string[]; termPairs: Array<{ term: string; definition: string }> } {
  const topics = new Set<string>();
  const termPairs: Array<{ term: string; definition: string }> = [];
  const seenTerms = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Headings like "# Week 3: Consensus" or "## Topic" or "Module 2 - Trees"
    const headingMatch = line.match(/^(?:#{1,3}\s*(?:(?:Week|Module|Unit|Chapter)\s+\d+[:.\s-]+)?|(?:Week|Module|Unit|Chapter)\s+\d+[:.\s-]+)(.{3,60})$/i);
    if (headingMatch) {
      const topic = headingMatch[1].trim().replace(/[:.\-]+$/, "");
      if (topic.length >= 3 && topic.length <= 55) {
        topics.add(topic);
      }
    }

    const cleanBullet = line.replace(/^[-*•\d.)]+\s*/, "").replace(/\*\*/g, "").trim();
    // "Term: Definition" or "Term - Definition"
    const sepMatch = cleanBullet.match(/^([A-Za-z0-9 ()\/_-]{3,55})\s*(?::|—| - )\s*(.{10,240})$/);
    if (sepMatch) {
      const term = sepMatch[1].trim();
      const definition = sepMatch[2].trim();
      const key = term.toLowerCase();
      if (!seenTerms.has(key) && !/^(http|note|example|figure|table|page)/i.test(term)) {
        seenTerms.add(key);
        termPairs.push({ term, definition });
        if (topics.size < 12) topics.add(term);
      }
      continue;
    }

    // "X is defined as Y" / "X refers to Y"
    const defMatch = cleanBullet.match(/^([A-Z][A-Za-z0-9 ()\/-]{2,45})\s+(?:is defined as|refers to|means)\s+(.{10,220})$/i);
    if (defMatch) {
      const term = defMatch[1].trim();
      const definition = defMatch[2].trim();
      const key = term.toLowerCase();
      if (!seenTerms.has(key)) {
        seenTerms.add(key);
        termPairs.push({ term, definition });
      }
    }
  }

  return {
    topics: Array.from(topics).slice(0, 12),
    termPairs: termPairs.slice(0, 25),
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "what", "when", "where", "which",
  "how", "why", "are", "was", "were", "have", "has", "had", "will", "would", "could",
  "should", "about", "into", "onto", "your", "their", "there", "then", "than", "also",
]);

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export interface RetrievedExcerpt {
  citation: string;
  content: string;
  score: number;
}

export function retrieveRelevantChunks(
  query: string,
  chunks: Array<Pick<MaterialChunkRecord, "content" | "filename" | "chunkIndex">>,
  sourceNotes?: string,
  topK = 4,
): RetrievedExcerpt[] {
  const candidates: Array<{ citation: string; content: string }> = chunks.map((c) => ({
    citation: `${c.filename} §${c.chunkIndex + 1}`,
    content: c.content,
  }));

  if (sourceNotes && sourceNotes.trim()) {
    const noteChunks = splitTextIntoChunks(sourceNotes, 700, 80);
    noteChunks.forEach((nc, idx) => {
      candidates.push({
        citation: `Syllabus Notes §${idx + 1}`,
        content: nc,
      });
    });
  }

  if (candidates.length === 0) return [];

  const qTokens = tokenize(query);
  if (qTokens.length === 0) {
    return candidates.slice(0, topK).map((c) => ({ ...c, score: 1 }));
  }

  const qLower = query.trim().toLowerCase();
  const scored = candidates.map((c) => {
    const lower = c.content.toLowerCase();
    const docWords = new Set(tokenize(c.content));
    let hits = 0;
    let tfBoost = 0;
    for (const token of qTokens) {
      if (docWords.has(token)) {
        hits += 1.2;
      } else if (lower.includes(token)) {
        hits += 0.6;
      }
      const matches = lower.split(token).length - 1;
      if (matches > 1) tfBoost += Math.min(0.3, (matches - 1) * 0.1);
    }
    const phraseBoost = qLower.length >= 8 && lower.includes(qLower) ? 0.5 : 0;
    const score = hits / qTokens.length + tfBoost + phraseBoost;
    return { ...c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const matching = scored.filter((s) => s.score > 0).slice(0, topK);
  return matching.length > 0 ? matching : scored.slice(0, Math.min(2, topK));
}
