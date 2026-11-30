import type { CaseDetail, CaseResult, Challenge, CheckerRegistry, Outcome, Verdict } from "./types";

export const MAX_TRACE_LINES = 40;
export const MAX_LINE_CHARS = 200;

const clip = (lines: string[] | undefined) =>
  lines?.slice(0, MAX_TRACE_LINES).map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS - 1) + "…" : l));

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Run every case of a challenge against a raw submission. Pure apart from the checker's simulator runs. */
export function evaluate(challenge: Challenge, raw: unknown, checkers: CheckerRegistry): Verdict {
  const checker = checkers[challenge.type];
  if (!checker) throw new Error(`No checker registered for challenge type "${challenge.type}".`);

  const total = (v: "public" | "hidden") => challenge.cases.filter((c) => c.visibility === v).length;
  const empty = { publicPassed: 0, hiddenPassed: 0, publicTotal: total("public"), hiddenTotal: total("hidden") };

  let submission: unknown;
  try {
    submission = checker.parseSubmission(raw);
  } catch (e) {
    return { challengeId: challenge.id, passed: false, error: message(e), cases: [], ...empty };
  }

  const cases: CaseResult[] = challenge.cases.map((c) => {
    let outcome: Outcome;
    try {
      outcome = checker.check(c.input, submission);
    } catch (e) {
      outcome = { passed: false, note: message(e) };
    }
    const result: CaseResult = { id: c.id, label: c.label, visibility: c.visibility, passed: outcome.passed };
    if (c.visibility === "public") {
      const detail: CaseDetail = {};
      if (outcome.expected !== undefined) detail.expected = outcome.expected;
      if (outcome.actual !== undefined) detail.actual = outcome.actual;
      if (outcome.note !== undefined) detail.note = outcome.note;
      if (!outcome.passed && outcome.trace) detail.trace = clip(outcome.trace);
      if (Object.keys(detail).length) result.detail = detail;
    }
    return result;
  });

  const count = (v: "public" | "hidden") => cases.filter((c) => c.visibility === v && c.passed).length;
  return {
    challengeId: challenge.id,
    passed: cases.length > 0 && cases.every((c) => c.passed),
    cases,
    publicPassed: count("public"),
    publicTotal: empty.publicTotal,
    hiddenPassed: count("hidden"),
    hiddenTotal: empty.hiddenTotal,
  };
}
