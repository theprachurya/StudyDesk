import assert from "node:assert/strict";
import zlib from "node:zlib";
import { describe, it } from "node:test";
import {
  extractKeyTermsAndTopics,
  extractTextFromBuffer,
  retrieveRelevantChunks,
  splitTextIntoChunks,
} from "../src/lib/materials.ts";
import { generateFallbackQuiz, gradeQuiz } from "../src/lib/quiz.ts";
import { computeCourseMetrics, computeSemesterGpa } from "../src/lib/grades.ts";
import {
  addOrUpdateScheduleBlock,
  buildFallbackSchedule,
  blockCompletionKey,
  deleteScheduleBlock,
  rescheduleMissedBlocks,
} from "../src/lib/planner.ts";

describe("InkQuest Materials, Quiz, Grades & Adaptive Rescheduling", () => {
  it("extracts text from TXT/MD and synthetic PDF buffers, chunks cleanly, and retrieves relevant citations", async () => {
    const md = [
      "# Week 1: Consensus",
      "Quorum: Minimum overlapping replicas required to reach consensus.",
      "Raft: Leader-based consensus algorithm with randomized election timeouts.",
      "MVCC: Multi-version concurrency control provides snapshot isolation.",
    ].join("\n\n");

    const extracted = await extractTextFromBuffer(Buffer.from(md, "utf-8"), "lecture1.md");
    assert.match(extracted, /Quorum/);

    const { topics, termPairs } = extractKeyTermsAndTopics(extracted);
    assert.ok(topics.includes("Consensus"));
    assert.ok(termPairs.some((tp) => tp.term === "Quorum"));

    const chunks = splitTextIntoChunks(extracted, 140, 20);
    assert.ok(chunks.length >= 2);

    const hits = retrieveRelevantChunks(
      "How does Raft avoid split votes?",
      chunks.map((content, chunkIndex) => ({ content, filename: "lecture1.md", chunkIndex })),
      undefined,
      2,
    );
    assert.ok(hits.length >= 1);
    assert.match(hits[0].content, /Raft/);
    assert.match(hits[0].citation, /lecture1\.md §/);

    // Minimal valid PDF extraction test
    const pdfBytes = Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 18 Tf 72 720 Td (Hello InkQuest PDF) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000334 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
404
%%EOF`);
    const pdfText = await extractTextFromBuffer(pdfBytes, "syllabus.pdf");
    assert.match(pdfText, /Hello InkQuest PDF/);
  });

  it("generates and grades active-recall quizzes offline with weak-subject tracking", () => {
    const questions = generateFallbackQuiz(
      {
        _id: "nb_1",
        title: "CS301",
        subjects: ["Consensus", "Indexing"],
        topicsBySubject: { Consensus: ["Raft"], Indexing: ["B+ Tree"] },
        sourceNotes: "Quorum: Overlapping node majority required for safe commit.\nWAL: Write-Ahead Log before page mutation.",
      },
      [],
      [],
      { count: 4 },
    );

    assert.equal(questions.length, 4);
    for (const q of questions) {
      assert.ok(q.options.length >= 2);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < q.options.length);
    }

    const picked = questions.map((q, idx) => (idx === 0 ? q.correctIndex : (q.correctIndex + 1) % q.options.length));
    const graded = gradeQuiz(questions, picked);
    assert.equal(graded.score, 1);
    assert.equal(graded.total, 4);
    assert.equal(graded.accuracyPct, 25);
    assert.equal(graded.missedQuestions.length, 3);
    assert.ok(graded.weakSubjects.length >= 1);
  });

  it("computes required final score and semester GPA/CGPA accurately", () => {
    const course = {
      courseName: "Algorithms",
      credits: 4,
      targetPct: 90,
      assessments: [
        { id: "1", name: "Labs", weightPct: 20, scorePct: 95 },
        { id: "2", name: "Midterm", weightPct: 30, scorePct: 80 },
        { id: "3", name: "Final", weightPct: 50, scorePct: null },
      ],
    };

    const metrics = computeCourseMetrics(course);
    assert.equal(metrics.completedWeight, 50);
    assert.equal(metrics.remainingWeight, 50);
    assert.equal(metrics.earnedWeightedPoints, 43); // 19 + 24
    assert.equal(metrics.currentStandingPct, 86);
    assert.equal(metrics.requiredOnRemainingPct, 94); // (90 - 43) / 50 * 100 = 94%
    assert.equal(metrics.isTargetReachable, true);
    assert.equal(metrics.maxPossiblePct, 93);

    const sem = computeSemesterGpa([
      course,
      {
        courseName: "Databases",
        credits: 3,
        targetPct: 90,
        assessments: [{ id: "d1", name: "Final", weightPct: 100, scorePct: 95 }],
      },
    ]);
    assert.equal(sem.totalCredits, 7);
    assert.ok(sem.gpa4 > 3.0 && sem.gpa4 <= 4.0);
    assert.ok(sem.cgpa10 > 8.0 && sem.cgpa10 <= 10.0);
  });

  it("supports adding, deleting, and adaptively rescheduling missed study blocks", () => {
    const input = {
      title: "Prep",
      startDate: "2026-11-01",
      endDate: "2026-11-04",
      hoursPerDay: 2,
      offDays: ["Wed"],
    };
    const schedule = buildFallbackSchedule(input, ["Math", "Physics"]);
    const day1 = schedule["2026-11-01"];
    assert.ok(day1.length >= 2);
    const doneKey = blockCompletionKey("2026-11-01", day1[0].start_time, day1[0].subject);

    const { schedule: repaired, movedCount } = rescheduleMissedBlocks(
      schedule,
      [doneKey],
      input,
      "2026-11-02",
    );
    assert.equal(movedCount, day1.length - 1);
    assert.equal(repaired["2026-11-01"].length, 1);

    const edited = addOrUpdateScheduleBlock(repaired, "2026-11-03", {
      start_time: "18:00",
      end_time: "19:00",
      subject: "Math",
      task: "Custom Review",
    });
    assert.ok(edited["2026-11-03"].some((b) => b.task === "Custom Review"));

    const idx = edited["2026-11-03"].findIndex((b) => b.task === "Custom Review");
    const removed = deleteScheduleBlock(edited, "2026-11-03", idx);
    assert.ok(!removed["2026-11-03"].some((b) => b.task === "Custom Review"));
  });

  it("enforces maxChars chunk bounds, generates cloze questions from prose, avoids reschedule slot collisions, and parses DOCX archives", async () => {
    // 1. Chunking must stay <= maxChars even with large paragraphs + overlap
    const p1 = "A".repeat(120);
    const p2 = "B".repeat(120);
    const p3 = "C".repeat(120);
    const boundedChunks = splitTextIntoChunks(`${p1}\n\n${p2}\n\n${p3}`, 140, 60);
    for (const ch of boundedChunks) {
      assert.ok(ch.length <= 140, `Chunk exceeded maxChars: ${ch.length}`);
    }

    // 2. Cloze generation from prose notes (no colons)
    const proseQuiz = generateFallbackQuiz(
      {
        _id: "nb_prose",
        title: "Distributed Systems",
        subjects: ["Consensus"],
        sourceNotes: [
          "Randomized election timeouts resolve split-vote stalls in Raft clusters cleanly.",
          "Lamport timestamps establish happened-before causal ordering across asynchronous replicas.",
          "Write-ahead logging flushes sequential mutation records prior to page overwrites.",
        ].join("\n"),
      },
      [],
      [],
      { count: 3 },
    );
    assert.equal(proseQuiz.length, 3);
    assert.ok(proseQuiz.some((q) => q.prompt.includes("________")));

    // 3. Minimal valid OOXML DOCX zip extraction
    function buildMinimalDocx(documentXml: string): Buffer {
      const files: Array<{ name: string; data: Buffer }> = [
        {
          name: "[Content_Types].xml",
          data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
        },
        {
          name: "_rels/.rels",
          data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
        },
        { name: "word/document.xml", data: Buffer.from(documentXml) },
      ];
      const localParts: Buffer[] = [];
      const centralParts: Buffer[] = [];
      let offset = 0;
      for (const f of files) {
        const nameBuf = Buffer.from(f.name, "utf-8");
        const crc = zlib.crc32(f.data);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0, 8); // store
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(f.data.length, 18);
        lh.writeUInt32LE(f.data.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        localParts.push(lh, nameBuf, f.data);

        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(20, 4);
        ch.writeUInt16LE(20, 6);
        ch.writeUInt32LE(crc, 16);
        ch.writeUInt32LE(f.data.length, 20);
        ch.writeUInt32LE(f.data.length, 24);
        ch.writeUInt16LE(nameBuf.length, 28);
        ch.writeUInt32LE(offset, 42);
        centralParts.push(ch, nameBuf);
        offset += 30 + nameBuf.length + f.data.length;
      }
      const cd = Buffer.concat(centralParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(files.length, 8);
      eocd.writeUInt16LE(files.length, 10);
      eocd.writeUInt32LE(cd.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...localParts, cd, eocd]);
    }

    const docxBuf = buildMinimalDocx(
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Binary DOCX Extraction Works</w:t></w:r></w:p></w:body></w:document>',
    );
    const docxText = await extractTextFromBuffer(docxBuf, "syllabus.docx");
    assert.match(docxText, /Binary DOCX Extraction Works/);

    // 4. Reschedule avoids 22:00 key collisions
    const crowded = {
      "2026-11-01": [
        { start_time: "09:00", end_time: "10:00", subject: "Math", task: "T1" },
        { start_time: "11:00", end_time: "12:00", subject: "Math", task: "T2" },
        { start_time: "13:00", end_time: "14:00", subject: "Math", task: "T3" },
      ],
      "2026-11-02": [
        { start_time: "21:30", end_time: "22:30", subject: "Math", task: "Late" },
      ],
    };
    const { schedule: noCollide } = rescheduleMissedBlocks(
      crowded,
      [],
      { endDate: "2026-11-02", offDays: [] },
      "2026-11-02",
    );
    const keys = (noCollide["2026-11-02"] || []).map((b) => blockCompletionKey("2026-11-02", b.start_time, b.subject));
    assert.equal(new Set(keys).size, keys.length);
  });
});
