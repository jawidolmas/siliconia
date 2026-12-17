import type { LabId } from "../challenges/types";
import { challengesPassed, type Lesson, type LessonStatus } from "../lessons";

/** Pure view logic for the Learn page. No React here, so it can be tested without a browser. */

/** A lesson belongs to the topic of the first lab it sends the learner to. */
export const TOPIC_BY_LAB: Record<LabId, string> = { cpu: "The CPU", cache: "Memory and cache", ram: "Memory", pipeline: "Pipelining", debugger: "Pointers and memory" };
export const OTHER_TOPIC = "More lessons";

export const topicOf = (l: Lesson): string => {
  const lab = l.blocks.find((b) => b.kind === "lab");
  return lab && lab.kind === "lab" ? TOPIC_BY_LAB[lab.lab] : OTHER_TOPIC;
};

export interface LessonRow { lesson: Lesson; status: LessonStatus; passed: number; topic: string }
export interface TopicGroup { topic: string; rows: LessonRow[] }

export const lessonRows = (lessons: readonly Lesson[], statusOf: (l: Lesson) => LessonStatus, passed: ReadonlySet<string>): LessonRow[] =>
  lessons.map((lesson) => ({ lesson, status: statusOf(lesson), passed: challengesPassed(lesson, passed), topic: topicOf(lesson) }));

/** Topics in the order they first appear, lessons inside a topic in curriculum order. */
export function groupByTopic(rows: readonly LessonRow[]): TopicGroup[] {
  const groups: TopicGroup[] = [];
  for (const r of rows) {
    const g = groups.find((x) => x.topic === r.topic);
    if (g) g.rows.push(r); else groups.push({ topic: r.topic, rows: [r] });
  }
  return groups;
}

export const LESSON_STATE: Record<LessonStatus, string> = { new: "Not started", started: "In progress", done: "Done" };
export const LESSON_GLYPH: Record<LessonStatus, string> = { new: "○", started: "◐", done: "✓" };
