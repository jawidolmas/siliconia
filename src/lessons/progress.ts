import type { Lesson, LessonProgress } from "./types";

export const newLessonProgress = (): LessonProgress => ({ opened: false, predictionsRevealed: [] });

export const openLesson = (p: LessonProgress): LessonProgress => (p.opened ? p : { ...p, opened: true });

export const isRevealed = (p: LessonProgress, blockIndex: number): boolean => p.predictionsRevealed.includes(blockIndex);

/** Reveal one prediction's answer. Revealing twice changes nothing. */
export function revealPrediction(p: LessonProgress, blockIndex: number): LessonProgress {
  if (isRevealed(p, blockIndex)) return p;
  return { opened: true, predictionsRevealed: [...p.predictionsRevealed, blockIndex].sort((a, b) => a - b) };
}

export type LessonStatus = "new" | "started" | "done";

/**
 * A lesson is done only when every challenge that closes it has been passed. Reading it never counts.
 * `passed` holds the ids of challenges the simulator has passed for this learner.
 */
export function lessonStatus(lesson: Lesson, p: LessonProgress, passed: ReadonlySet<string>): LessonStatus {
  if (lesson.challenges.every((id) => passed.has(id))) return "done";
  return p.opened || lesson.challenges.some((id) => passed.has(id)) ? "started" : "new";
}

export const challengesPassed = (lesson: Lesson, passed: ReadonlySet<string>): number => lesson.challenges.filter((id) => passed.has(id)).length;

/** Lessons the learner could take next: not done, and every prerequisite is done. Nothing is ever locked. */
export function nextLessons(lessons: Lesson[], statusOf: (l: Lesson) => LessonStatus): Lesson[] {
  const done = new Set(lessons.filter((l) => statusOf(l) === "done").map((l) => l.id));
  return lessons.filter((l) => statusOf(l) !== "done" && l.requires.every((r) => done.has(r)));
}
