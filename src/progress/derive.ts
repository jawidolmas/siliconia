import type { Verdict } from "../challenges/types";
import type { Progress } from "../challenges/types";
import type { AttemptInput, ProgressData } from "./types";

/** Per-challenge progress, computed from the saved attempts. Hints are clamped to the challenge's own hint count. */
export function progressFor(d: ProgressData, c: { id: string; hints: string[] }): Progress {
  const mine = d.attempts.filter((a) => a.challengeId === c.id);
  return { attempts: mine.length, passed: mine.some((a) => a.passed), hintsRevealed: Math.min(d.hints[c.id] ?? 0, c.hints.length) };
}

/** What to save for one checked submission. The caller skips submissions the checker could not read (`verdict.error`). */
export function attemptFrom(challengeId: string, verdict: Verdict, submission: unknown, hintsUsed: number): AttemptInput {
  return {
    challengeId, passed: verdict.passed,
    publicPassed: verdict.publicPassed, publicTotal: verdict.publicTotal, hiddenPassed: verdict.hiddenPassed, hiddenTotal: verdict.hiddenTotal,
    hintsUsed, submission,
  };
}

/**
 * Take a saved lab config and keep only what is safe to hand to the lab: the keys the lab's default config has,
 * with the same type. Anything else is replaced by the default. A damaged or old save can then never crash a lab.
 */
export function sanitizeConfig<C>(defaults: C, saved: unknown): C {
  if (typeof defaults !== "object" || defaults === null || typeof saved !== "object" || saved === null) return defaults;
  const out = { ...defaults } as Record<string, unknown>;
  const src = saved as Record<string, unknown>;
  for (const [k, def] of Object.entries(defaults as Record<string, unknown>)) {
    const v = src[k];
    if (typeof v !== typeof def) continue;
    if (typeof v === "number" && !Number.isFinite(v)) continue;
    if (typeof v === "string" && v.length > 5000) continue;
    out[k] = v;
  }
  return out as C;
}

/** A unique id that works without a secure context (the app also opens from a file). */
export const newId = (prefix = "exp") => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
