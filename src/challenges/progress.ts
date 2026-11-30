import type { Challenge, Progress, Verdict } from "./types";

export const MIN_ATTEMPTS_FOR_SOLUTION = 2;

export const newProgress = (): Progress => ({ attempts: 0, hintsRevealed: 0, passed: false });

export function recordAttempt(p: Progress, v: Verdict): Progress {
  // A submission that could not be parsed is not an attempt at the problem.
  if (v.error) return p;
  return { ...p, attempts: p.attempts + 1, passed: p.passed || v.passed };
}

/** Reveal the next hint. Hints come out in order and stop at the last one. */
export function revealHint(p: Progress, c: Challenge): { progress: Progress; hint: string | null } {
  if (p.hintsRevealed >= c.hints.length) return { progress: p, hint: null };
  return { progress: { ...p, hintsRevealed: p.hintsRevealed + 1 }, hint: c.hints[p.hintsRevealed] };
}

export const visibleHints = (p: Progress, c: Challenge): string[] => c.hints.slice(0, p.hintsRevealed);

/** The editorial solution unlocks after a pass, or after every hint is used and at least two real attempts. */
export const solutionUnlocked = (p: Progress, c: Challenge): boolean =>
  p.passed || (p.hintsRevealed >= c.hints.length && p.attempts >= MIN_ATTEMPTS_FOR_SOLUTION);
