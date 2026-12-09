import type { Challenge } from "../challenges/types";
import { taggedChallenges, type Concept } from "../concepts/graph";
import type { ConceptMastery } from "../concepts/mastery";
import type { ProgressData } from "../progress/types";

/**
 * Spaced revision. A concept starts to age from the first time one of its challenges was passed. It is due again after
 * the first interval, and every correct recall moves it to a longer one. A wrong recall, or a weak first pass, starts it again at the shortest.
 */
export const DAY_MS = 86_400_000;
export const INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

export interface ConceptMemory { conceptId: string; stage: number; lastAt: number; dueAt: number }

export function conceptMemory(concept: Concept, mastery: ConceptMastery, catalog: Challenge[], data: ProgressData): ConceptMemory | null {
  const tagged = new Set(taggedChallenges(catalog, concept.id).map((c) => c.id));
  const passes = data.attempts.filter((a) => a.passed && tagged.has(a.challengeId)).map((a) => a.at);
  if (passes.length === 0) return null;
  let lastAt = Math.min(...passes);
  let stage = mastery.review ? 0 : 1;
  const recalls = data.events
    .filter((e) => e.name === "recall_answered" && e.props?.conceptId === concept.id && e.at >= lastAt)
    .sort((a, b) => a.at - b.at);
  for (const e of recalls) {
    stage = e.props?.correct === true ? Math.min(stage + 1, INTERVAL_DAYS.length - 1) : 0;
    lastAt = e.at;
  }
  return { conceptId: concept.id, stage, lastAt, dueAt: lastAt + INTERVAL_DAYS[stage] * DAY_MS };
}

/** Concepts due for recall at `now`, the most overdue first. Concepts never passed are not listed. */
export function dueConcepts(graph: Concept[], mastery: Record<string, ConceptMastery>, catalog: Challenge[], data: ProgressData, now: number): ConceptMemory[] {
  return graph
    .map((c) => conceptMemory(c, mastery[c.id], catalog, data))
    .filter((m): m is ConceptMemory => m !== null && m.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}
