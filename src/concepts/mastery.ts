import type { Challenge } from "../challenges/types";
import { summarize } from "../progress/metrics";
import type { ProgressData } from "../progress/types";
import { isPredict, taggedChallenges, type Concept } from "./graph";

/**
 * How well a challenge was first passed. Only attempts the simulator checked count.
 * strong: first attempt. ok: second attempt. weak: three or more attempts, which includes every pass made after the
 * solution unlocked (it only unlocks after two attempts and all hints). Weak passes count, but mark the concept for review.
 */
export type PassQuality = "strong" | "ok" | "weak";
export const passQuality = (attemptsToFirstPass: number): PassQuality => (attemptsToFirstPass <= 1 ? "strong" : attemptsToFirstPass === 2 ? "ok" : "weak");
const RANK: Record<PassQuality, number> = { strong: 0, ok: 1, weak: 2 };

export interface ChallengePass { challengeId: string; attemptsToFirstPass: number; quality: PassQuality; predict: boolean }

/** Every challenge the learner has passed, with the quality of that first pass. Computed from saved attempts only. */
export function passesFrom(data: ProgressData, catalog: Challenge[]): Map<string, ChallengePass> {
  const per = summarize(data).perChallenge;
  const out = new Map<string, ChallengePass>();
  for (const c of catalog) {
    const n = per[c.id]?.attemptsToFirstPass;
    if (n) out.set(c.id, { challengeId: c.id, attemptsToFirstPass: n, quality: passQuality(n), predict: isPredict(c) });
  }
  return out;
}

export type MasteryStatus = "new" | "learning" | "mastered";

export interface ConceptMastery {
  id: string;
  title: string;
  status: MasteryStatus;
  /** Different challenges passed that are tagged with this concept. */
  passes: number;
  /** Passes needed: 2, or 1 for a concept that has only one challenge so far. */
  required: number;
  tagged: number;
  /** True when a predict challenge must be among the passes and none has been passed yet. */
  needsPredict: boolean;
  /** True when a counted pass was weak. */
  review: boolean;
  /** Challenges to practise again: the weak passes that cause the review flag. */
  weakChallenges: string[];
  /** Every concept it needs is mastered. This only orders suggestions. Nothing is ever locked. */
  ready: boolean;
  blockedBy: string[];
}

/** Compute the mastery of every concept. Reading a lesson or revealing a prediction never changes anything here. */
export function computeMastery(graph: Concept[], catalog: Challenge[], data: ProgressData): Record<string, ConceptMastery> {
  const passes = passesFrom(data, catalog);
  const out: Record<string, ConceptMastery> = {};

  for (const concept of graph) {
    const tagged = taggedChallenges(catalog, concept.id);
    const passed = tagged.map((c) => passes.get(c.id)).filter((p): p is ChallengePass => p !== undefined);
    const required = Math.min(2, tagged.length);
    // A concept taught by both predict and other challenges must have at least one predict among its passes.
    const predictRule = tagged.some(isPredict) && tagged.some((c) => !isPredict(c));
    const hasPredictPass = passed.some((p) => p.predict);
    const mastered = required > 0 && passed.length >= required && (!predictRule || hasPredictPass);

    // The passes that count: the strongest ones that satisfy the rule. A weak pass among them marks the concept for review.
    const sorted = [...passed].sort((a, b) => RANK[a.quality] - RANK[b.quality]);
    let counted = sorted.slice(0, required);
    if (mastered && predictRule && !counted.some((p) => p.predict)) counted = [...counted.slice(0, required - 1), sorted.find((p) => p.predict)!];
    const reviewSet = mastered ? counted : passed;
    const weakChallenges = reviewSet.filter((p) => p.quality === "weak").map((p) => p.challengeId);

    out[concept.id] = {
      id: concept.id, title: concept.title,
      status: mastered ? "mastered" : passed.length > 0 ? "learning" : "new",
      passes: passed.length, required, tagged: tagged.length,
      needsPredict: predictRule && !hasPredictPass,
      review: weakChallenges.length > 0, weakChallenges,
      ready: false, blockedBy: [],
    };
  }
  for (const concept of graph) {
    const blockedBy = concept.needs.filter((n) => out[n]?.status !== "mastered");
    out[concept.id].blockedBy = blockedBy;
    out[concept.id].ready = blockedBy.length === 0;
  }
  return out;
}
