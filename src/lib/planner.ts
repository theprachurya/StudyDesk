export interface ScheduleBlock {
  start_time: string;
  end_time: string;
  subject: string;
  task: string;
  completed?: boolean;
}

export type ScheduleMap = Record<string, ScheduleBlock[]>;

export type DayName = "Sun" | "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat";

export interface PlannerInput {
  title: string;
  startDate: string;
  endDate: string;
  hoursPerDay: number;
  offDays: string[];
  subjectDifficulties?: Record<string, string>;
  subjectPriorities?: Record<string, "low" | "medium" | "high">;
  subjectExamDates?: Record<string, string>;
  topicsBySubject?: Record<string, string[]>;
  learningGoal?: string;
}

export interface SubjectBreakdownItem {
  subject: string;
  hours: number;
}

export interface PlanAnalytics {
  totalSessions: number;
  completedSessions: number;
  progressPct: number;
  totalHours: number;
  activeDays: number;
  subjectBreakdown: SubjectBreakdownItem[];
}

export interface NotebookRecord {
  _id: string;
  userId: string;
  title: string;
  description?: string;
  subjects: string[];
  startDate: string;
  endDate: string;
  hoursPerDay: number;
  offDays: string[];
  difficulty?: Record<string, string>;
  subjectPriorities?: Record<string, "low" | "medium" | "high">;
  subjectExamDates?: Record<string, string>;
  topicsBySubject?: Record<string, string[]>;
  learningGoal?: string;
  status?: string;
  generatedGuide?: string;
  generatedSchedule?: ScheduleMap | string;
  resources?: string;
  sourceNotes?: string;
  completedBlocks?: string[];
  createdAt?: string | Date;
}

export const DAY_NAMES: readonly DayName[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_MS = 24 * 60 * 60 * 1000;

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function minutesToHhmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hour = Math.floor(clamped / 60).toString().padStart(2, "0");
  const minute = (clamped % 60).toString().padStart(2, "0");
  return `${hour}:${minute}`;
}

export function hhmmToMinutes(hhmm: string, defaultMinutes = 9 * 60): number {
  const parts = String(hhmm ?? "").trim().split(":");
  const h = Number.parseInt(parts[0] ?? "", 10);
  const m = parts.length > 1 ? Number.parseInt(parts[1] ?? "0", 10) : 0;
  if (Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
    return h * 60 + m;
  }
  return defaultMinutes;
}

export function extractJsonFromText(text: string): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to regex extraction below
  }
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isValidScheduleMap(candidate: unknown): candidate is ScheduleMap {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
  return Object.values(candidate).some((items) => Array.isArray(items) && items.length > 0);
}

export function buildFallbackSchedule(data: PlannerInput, subjects: string[]): ScheduleMap {
  const safeSubjects = subjects.length > 0 ? subjects : ["General Study"];
  const schedule: ScheduleMap = {};
  const start = new Date(`${data.startDate}T00:00:00.000Z`);
  const end = new Date(`${data.endDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) {
    return schedule;
  }

  const totalMinutes = Math.max(30, Math.round((data.hoursPerDay || 2) * 60));
  const sessionCount = Math.max(1, Math.floor((totalMinutes + 10) / 60));
  const sessionMinutes = Math.max(
    25,
    Math.min(50, Math.floor((totalMinutes - (sessionCount - 1) * 10) / sessionCount)),
  );
  const sessionsBySubject = new Map<string, number>();
  const topicIndexBySubject = new Map<string, number>();
  const priorityWeight: Record<string, number> = { high: 2, medium: 1, low: 0 };
  const difficultyWeight: Record<string, number> = { hard: 1, medium: 0.5, easy: 0 };
  const taskTypes = ["Learn and outline", "Practice recall and questions", "Review and summarize"];
  let dayOffset = 0;

  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    const dayName = DAY_NAMES[date.getUTCDay()];
    const dayKey = date.toISOString().slice(0, 10);

    if (data.offDays.includes(dayName)) {
      schedule[dayKey] = [];
      continue;
    }

    const blocks: ScheduleBlock[] = [];
    for (let blockIndex = 0; blockIndex < sessionCount; blockIndex++) {
      const rankedSubjects = [...safeSubjects].sort((left, right) => {
        const score = (subject: string) => {
          const priority = data.subjectPriorities?.[subject] || "medium";
          const difficulty = data.subjectDifficulties?.[subject] || "medium";
          const examDate = data.subjectExamDates?.[subject];
          const daysUntilExam = examDate
            ? Math.floor((Date.parse(`${examDate}T00:00:00.000Z`) - date.getTime()) / DAY_MS)
            : Number.POSITIVE_INFINITY;
          const examWeight =
            daysUntilExam >= 0 && daysUntilExam <= 21 ? ((22 - daysUntilExam) / 22) * 1.5 : 0;
          return (
            (priorityWeight[priority] ?? 1) * 1.3 +
            (difficultyWeight[difficulty] ?? 0.5) * 0.7 +
            examWeight -
            (sessionsBySubject.get(subject) || 0) * 0.12
          );
        };
        return score(right) - score(left);
      });

      const subject = rankedSubjects[0] || safeSubjects[0];
      const topics = data.topicsBySubject?.[subject] || [];
      const topicIndex = topicIndexBySubject.get(subject) || 0;
      const topic = topics.length > 0 ? topics[topicIndex % topics.length] : null;
      const activity = taskTypes[(dayOffset + blockIndex) % taskTypes.length];
      const startMinutes = 9 * 60 + blockIndex * (sessionMinutes + 10);

      blocks.push({
        start_time: minutesToHhmm(startMinutes),
        end_time: minutesToHhmm(startMinutes + sessionMinutes),
        subject,
        task: topic ? `${activity}: ${topic}` : `${activity} for ${subject}`,
      });
      sessionsBySubject.set(subject, (sessionsBySubject.get(subject) || 0) + 1);
      if (topics.length > 0) topicIndexBySubject.set(subject, topicIndex + 1);
    }

    if (blocks.length > 0) schedule[dayKey] = blocks;
    dayOffset++;
  }

  return schedule;
}

/** Normalize an AI or raw schedule into consistent HH:MM blocks over the date range. */
export function normalizeSchedule(
  rawSchedule: unknown,
  input: PlannerInput,
  subjects: string[],
): ScheduleMap {
  if (!rawSchedule || typeof rawSchedule !== "object" || Array.isArray(rawSchedule)) {
    return buildFallbackSchedule(input, subjects);
  }

  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  const end = new Date(`${input.endDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) {
    return buildFallbackSchedule(input, subjects);
  }

  const fallback = buildFallbackSchedule(input, subjects);
  const rawMap = rawSchedule as Record<string, unknown>;
  const normalized: ScheduleMap = {};

  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    const dayKey = date.toISOString().slice(0, 10);
    const dayName = DAY_NAMES[date.getUTCDay()];
    if (input.offDays.includes(dayName)) {
      normalized[dayKey] = [];
      continue;
    }

    const rawBlocks = rawMap[dayKey];
    if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) {
      normalized[dayKey] = fallback[dayKey] ?? [];
      continue;
    }

    const cleanBlocks: ScheduleBlock[] = [];
    for (const item of rawBlocks) {
      if (!item || typeof item !== "object") continue;
      const b = item as Record<string, unknown>;
      const startMin = hhmmToMinutes(String(b.start_time ?? "09:00"), 9 * 60);
      let endMin = hhmmToMinutes(String(b.end_time ?? ""), startMin + 45);
      if (endMin <= startMin) {
        endMin = Math.min(23 * 60, startMin + 45);
      }
      cleanBlocks.push({
        start_time: minutesToHhmm(startMin),
        end_time: minutesToHhmm(endMin),
        subject: String(b.subject || subjects[0] || "Study").trim() || "Study",
        task: String(b.task || "Study session").trim() || "Study session",
      });
    }
    normalized[dayKey] = cleanBlocks.length > 0 ? cleanBlocks : fallback[dayKey] ?? [];
  }

  return normalized;
}

export function blockCompletionKey(dateStr: string, startTime: string, subject: string): string {
  return `${dateStr}|${startTime}|${subject}`;
}

export function computePlanAnalytics(
  schedule: unknown,
  completedBlocks: string[] = [],
): PlanAnalytics {
  let totalSessions = 0;
  let totalMinutes = 0;
  let activeDays = 0;
  const subjectMinutes = new Map<string, number>();
  const validKeys = new Set<string>();

  if (schedule && typeof schedule === "object" && !Array.isArray(schedule)) {
    for (const [dateStr, blocks] of Object.entries(schedule as Record<string, unknown>)) {
      if (!Array.isArray(blocks)) continue;
      if (blocks.length > 0) activeDays += 1;

      for (const rawBlock of blocks) {
        if (!rawBlock || typeof rawBlock !== "object") continue;
        const block = rawBlock as Partial<ScheduleBlock>;
        totalSessions += 1;
        const startMin = hhmmToMinutes(block.start_time || "09:00", 9 * 60);
        const endMin = hhmmToMinutes(block.end_time || "10:00", startMin + 45);
        const duration = Math.max(15, endMin - startMin);
        totalMinutes += duration;
        const subject = String(block.subject || "Study").trim() || "Study";
        subjectMinutes.set(subject, (subjectMinutes.get(subject) || 0) + duration);
        validKeys.add(blockCompletionKey(dateStr, block.start_time || "", subject));
      }
    }
  }

  const completedSet = new Set(completedBlocks.filter((key) => validKeys.has(key)));
  const completedSessions = completedSet.size;
  const progressPct = totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0;

  const subjectBreakdown = Array.from(subjectMinutes.entries())
    .map(([subject, mins]) => ({ subject, hours: Math.round((mins / 60) * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours);

  return {
    totalSessions,
    completedSessions,
    progressPct,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    activeDays,
    subjectBreakdown,
  };
}

function escapeIcsText(val: string): string {
  return String(val || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Export a notebook schedule as an RFC 5545 iCalendar (.ics) string. */
export function scheduleToIcs(
  title: string,
  schedule: unknown,
  planId: string,
  extraEvents: Array<{ date: string; summary: string; description?: string }> = [],
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//InkQuest//Study Schedule//EN",
    `X-WR-CALNAME:${escapeIcsText(title)}`,
  ];

  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

  if (schedule && typeof schedule === "object" && !Array.isArray(schedule)) {
    const entries = Object.entries(schedule as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [dateStr, rawBlocks] of entries) {
      if (!Array.isArray(rawBlocks)) continue;
      const compactDate = dateStr.replace(/-/g, "");
      if (!/^\d{8}$/.test(compactDate)) continue;

      rawBlocks.forEach((rawBlock, idx) => {
        if (!rawBlock || typeof rawBlock !== "object") return;
        const block = rawBlock as Partial<ScheduleBlock>;
        const sHm = minutesToHhmm(hhmmToMinutes(block.start_time || "09:00", 9 * 60)).replace(":", "");
        const eHm = minutesToHhmm(hhmmToMinutes(block.end_time || "10:00", 10 * 60)).replace(":", "");
        const subject = block.subject || "Study";
        const task = block.task || "Study session";
        lines.push(
          "BEGIN:VEVENT",
          `UID:plan-${planId}-${compactDate}-${idx}@study-quest`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART:${compactDate}T${sHm}00`,
          `DTEND:${compactDate}T${eHm}00`,
          `SUMMARY:${escapeIcsText(`${subject} — ${task}`)}`,
          `DESCRIPTION:${escapeIcsText(title)}`,
          "END:VEVENT",
        );
      });
    }
  }

  extraEvents.forEach((ev, idx) => {
    const compactDate = (ev.date || "").replace(/-/g, "");
    if (!/^\d{8}$/.test(compactDate)) return;
    lines.push(
      "BEGIN:VEVENT",
      `UID:extra-${planId}-${compactDate}-${idx}@inkquest`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compactDate}`,
      `SUMMARY:${escapeIcsText(ev.summary)}`,
      `DESCRIPTION:${escapeIcsText(ev.description || title)}`,
      "END:VEVENT",
    );
  });

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function addOrUpdateScheduleBlock(
  schedule: ScheduleMap,
  dateStr: string,
  block: ScheduleBlock,
  replace?: { date: string; index: number },
): ScheduleMap {
  const next: ScheduleMap = {};
  for (const [day, list] of Object.entries(schedule || {})) {
    next[day] = Array.isArray(list) ? list.map((b) => ({ ...b })) : [];
  }

  if (replace && Array.isArray(next[replace.date]) && replace.index >= 0 && replace.index < next[replace.date].length) {
    next[replace.date].splice(replace.index, 1);
  }

  const startMin = hhmmToMinutes(block.start_time, 9 * 60);
  let endMin = hhmmToMinutes(block.end_time, startMin + 45);
  if (endMin <= startMin) endMin = Math.min(23 * 60 + 59, startMin + 45);

  const cleanBlock: ScheduleBlock = {
    start_time: minutesToHhmm(startMin),
    end_time: minutesToHhmm(endMin),
    subject: String(block.subject || "Study").trim() || "Study",
    task: String(block.task || "Study session").trim() || "Study session",
  };

  if (!Array.isArray(next[dateStr])) next[dateStr] = [];
  next[dateStr].push(cleanBlock);
  next[dateStr].sort((a, b) => hhmmToMinutes(a.start_time) - hhmmToMinutes(b.start_time));
  return next;
}

export function deleteScheduleBlock(
  schedule: ScheduleMap,
  dateStr: string,
  index: number,
): ScheduleMap {
  const next: ScheduleMap = {};
  for (const [day, list] of Object.entries(schedule || {})) {
    next[day] = Array.isArray(list) ? list.map((b) => ({ ...b })) : [];
  }
  if (Array.isArray(next[dateStr]) && index >= 0 && index < next[dateStr].length) {
    next[dateStr].splice(index, 1);
  }
  return next;
}

/**
 * Finds incomplete study blocks from past days (< todayStr) and redistributes them
 * cleanly into upcoming active study days (>= todayStr) up to endDate.
 */
export function rescheduleMissedBlocks(
  schedule: ScheduleMap,
  completedBlocks: string[],
  input: Pick<PlannerInput, "endDate" | "offDays">,
  todayStr: string,
): { schedule: ScheduleMap; movedCount: number } {
  const completedSet = new Set(completedBlocks || []);
  const next: ScheduleMap = {};
  const missedBlocks: ScheduleBlock[] = [];

  for (const [dateStr, blocks] of Object.entries(schedule || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Array.isArray(blocks)) continue;
    if (dateStr < todayStr) {
      const kept: ScheduleBlock[] = [];
      for (const b of blocks) {
        const key = blockCompletionKey(dateStr, b.start_time, b.subject);
        if (completedSet.has(key)) {
          kept.push({ ...b });
        } else {
          missedBlocks.push({ ...b });
        }
      }
      next[dateStr] = kept;
    } else {
      next[dateStr] = blocks.map((b) => ({ ...b }));
    }
  }

  if (missedBlocks.length === 0) {
    return { schedule: next, movedCount: 0 };
  }

  // Collect candidate dates from todayStr through max(endDate, todayStr + 14 days)
  const start = new Date(`${todayStr}T00:00:00.000Z`);
  const parsedEnd = isValidDate(input.endDate) ? new Date(`${input.endDate}T00:00:00.000Z`) : start;
  const minEnd = new Date(start.getTime() + 6 * DAY_MS);
  const targetEnd = parsedEnd > start ? parsedEnd : minEnd;

  const candidateDays: string[] = [];
  for (const d = new Date(start); d <= targetEnd; d.setUTCDate(d.getUTCDate() + 1)) {
    const dayName = DAY_NAMES[d.getUTCDay()];
    if (!input.offDays.includes(dayName)) {
      candidateDays.push(d.toISOString().slice(0, 10));
    }
  }
  if (candidateDays.length === 0) {
    candidateDays.push(todayStr);
  }

  missedBlocks.forEach((blk) => {
    // Pick the candidate day with the fewest scheduled blocks
    candidateDays.sort((a, b) => (next[a]?.length || 0) - (next[b]?.length || 0) || a.localeCompare(b));
    const destDate = candidateDays[0];
    if (!Array.isArray(next[destDate])) next[destDate] = [];

    const existing = next[destDate];
    const duration = Math.max(25, hhmmToMinutes(blk.end_time) - hhmmToMinutes(blk.start_time));
    const usedStarts = new Set(existing.map((e) => hhmmToMinutes(e.start_time)));
    const lastEnd =
      existing.length > 0
        ? Math.max(...existing.map((e) => hhmmToMinutes(e.end_time)))
        : 9 * 60 - 10;
    let startMin = Math.min(22 * 60, lastEnd + 10);
    while (usedStarts.has(startMin) && startMin < 23 * 60 + 45) {
      startMin += 15;
    }
    const endMin = Math.min(23 * 60 + 59, startMin + duration);

    next[destDate].push({
      start_time: minutesToHhmm(startMin),
      end_time: minutesToHhmm(endMin),
      subject: blk.subject,
      task: blk.task.startsWith("[Rescheduled]") ? blk.task : `[Rescheduled] ${blk.task}`,
    });
  });

  return { schedule: next, movedCount: missedBlocks.length };
}
