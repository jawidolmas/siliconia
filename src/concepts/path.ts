import type { Challenge } from "../challenges/types";
import type { Lesson } from "../lessons/types";
import { isPredict, type Concept } from "./graph";
import type { ConceptMastery } from "./mastery";
import { taggedChallenges } from "./graph";

/**
 * The concepts worth working on next: not mastered, with every prerequisite mastered. Concepts already under way come
 * first, then new ones, each group in graph order. This is advice, never a lock: any challenge can be opened.
 */
export function recommend(graph: Concept[], mastery: Record<string, ConceptMastery>): string[] {
  const open = graph.filter((c) => mastery[c.id].status !== "mastered" && mastery[c.id].ready);
  return [...open.filter((c) => mastery[c.id].status === "learning"), ...open.filter((c) => mastery[c.id].status === "new")].map((c) => c.id);
}

/** Concepts with a counted weak pass, for revision. */
export const reviewList = (graph: Concept[], mastery: Record<string, ConceptMastery>): string[] => graph.filter((c) => mastery[c.id].review).map((c) => c.id);

export type PathAction =
  | { kind: "lesson"; lessonId: string; label: string }
  | { kind: "challenge"; challengeId: string; label: string };

/**
 * What to open for a concept. An unopened lesson that teaches it comes first. Otherwise the next challenge not yet passed,
 * with a predict challenge preferred while the mastery rule still needs one. If everything is passed, the lesson to revise.
 */
export function nextAction(
  concept: ConceptMastery, catalog: Challenge[], lessons: Lesson[],
  ctx: { passed: ReadonlySet<string>; lessonOpened: (lessonId: string) => boolean },
): PathAction | null {
  const teaching = lessons.filter((l) => l.concepts.includes(concept.id));
  const fresh = teaching.find((l) => !ctx.lessonOpened(l.id));
  if (fresh) return { kind: "lesson", lessonId: fresh.id, label: `Open the lesson: ${fresh.title}` };

  const todo = taggedChallenges(catalog, concept.id).filter((c) => !ctx.passed.has(c.id));
  const pick = (concept.needsPredict ? todo.find(isPredict) : undefined) ?? todo[0];
  if (pick) return { kind: "challenge", challengeId: pick.id, label: `Open the challenge: ${pick.title}` };

  if (teaching[0]) return { kind: "lesson", lessonId: teaching[0].id, label: `Review the lesson: ${teaching[0].title}` };
  return null;
}
