import { describe, expect, it } from "vitest";
import {
  evaluate, MAX_LINE_CHARS, MAX_TRACE_LINES, newProgress, recordAttempt, revealHint, solutionUnlocked,
  validateCatalog, validateChallenge, visibleHints,
  type Challenge, type Checker, type CheckerRegistry,
} from "./index";

// A toy type: "add two numbers". It stands in for a real simulator so the runner can be tested alone.
interface In { a: number; b: number }
const adder: Checker<In, number> = {
  type: "toy-add",
  allowsHidden: true,
  parseSubmission(raw) {
    if (typeof raw !== "number" || !Number.isFinite(raw)) throw new Error("Submit a number.");
    return raw;
  },
  validateCase: (i) => (Number.isFinite(i.a) && Number.isFinite(i.b) ? [] : ["inputs must be numbers"]),
  check(i, sub) {
    if (sub === 13) throw new Error("boom");
    const want = i.a + i.b;
    return {
      passed: sub === want, expected: String(want), actual: String(sub),
      trace: Array.from({ length: 100 }, (_, k) => `line ${k} ` + "x".repeat(300)),
    };
  },
};
const noHidden: Checker<In, number> = { ...adder, type: "toy-nohidden", allowsHidden: false };
const reg: CheckerRegistry = { "toy-add": adder, "toy-nohidden": noHidden };

const good = (): Challenge<In, number> => ({
  id: "toy-sum", title: "Sum", type: "toy-add", lab: "cpu", concepts: ["alu"],
  prompt: "Add them.", hints: ["Think addition.", "a plus b."], solution: "a + b.", reference: 5,
  cases: [
    { id: "p1", visibility: "public", label: "Example", input: { a: 2, b: 3 } },
    { id: "h1", visibility: "hidden", label: "Hidden case 1", input: { a: 2, b: 3 } },
  ],
});

describe("evaluate", () => {
  it("passes the reference and counts cases", () => {
    const v = evaluate(good(), 5, reg);
    expect(v).toMatchObject({ passed: true, publicPassed: 1, publicTotal: 1, hiddenPassed: 1, hiddenTotal: 1 });
  });
  it("fails a wrong answer and shows expected vs actual for public cases", () => {
    const v = evaluate(good(), 6, reg);
    expect(v.passed).toBe(false);
    expect(v.cases[0].detail).toMatchObject({ expected: "5", actual: "6" });
  });
  it("hides everything about hidden cases except pass or fail", () => {
    const v = evaluate(good(), 6, reg);
    expect(v.cases[1]).toEqual({ id: "h1", label: "Hidden case 1", visibility: "hidden", passed: false });
    expect(JSON.stringify(v.cases[1])).not.toMatch(/expected|trace/);
  });
  it("gives a trace only for a failed public case, clipped", () => {
    const fail = evaluate(good(), 6, reg).cases[0].detail!.trace!;
    expect(fail).toHaveLength(MAX_TRACE_LINES);
    expect(fail.every((l) => l.length <= MAX_LINE_CHARS)).toBe(true);
    expect(evaluate(good(), 5, reg).cases[0].detail?.trace).toBeUndefined();
  });
  it("returns an error and runs no case for an unreadable submission", () => {
    const v = evaluate(good(), "five", reg);
    expect(v).toMatchObject({ passed: false, error: "Submit a number.", cases: [] });
    expect(v.publicTotal).toBe(1);
  });
  it("turns a checker crash into a failed case, not an exception", () => {
    const v = evaluate(good(), 13, reg);
    expect(v.passed).toBe(false);
    expect(v.cases[0].detail?.note).toBe("boom");
  });
  it("throws for an unregistered type (authoring bug)", () => {
    expect(() => evaluate({ ...good(), type: "nope" }, 5, reg)).toThrow(/No checker/);
  });
  it("never passes a challenge with no cases", () => {
    expect(evaluate({ ...good(), cases: [] }, 5, reg).passed).toBe(false);
  });
});

describe("validateChallenge", () => {
  it("accepts a good challenge", () => expect(validateChallenge(good(), reg)).toEqual([]));
  it("catches basic authoring mistakes", () => {
    const c = { ...good(), id: "Bad ID", hints: [], concepts: [], solution: " " };
    const errs = validateChallenge(c, reg).join("\n");
    expect(errs).toMatch(/kebab-case/);
    expect(errs).toMatch(/hints/);
    expect(errs).toMatch(/concept/);
    expect(errs).toMatch(/solution is empty/);
  });
  it("needs a public and, where allowed, a hidden case", () => {
    const c = good();
    expect(validateChallenge({ ...c, cases: [c.cases[0]] }, reg).join()).toMatch(/hidden case/);
    expect(validateChallenge({ ...c, cases: [c.cases[1]] }, reg).join()).toMatch(/public case/);
  });
  it("rejects hidden cases where the type does not allow them", () => {
    expect(validateChallenge({ ...good(), type: "toy-nohidden" }, reg).join()).toMatch(/does not allow hidden/);
  });
  it("rejects duplicate case ids and bad case input", () => {
    const c = good();
    const dup = { ...c, cases: [c.cases[0], { ...c.cases[1], id: "p1" }] };
    expect(validateChallenge(dup, reg).join()).toMatch(/duplicate case id/);
    const bad = { ...c, cases: [{ ...c.cases[0], input: { a: NaN, b: 1 } }, c.cases[1]] };
    expect(validateChallenge(bad, reg).join()).toMatch(/inputs must be numbers/);
  });
  it("fails a challenge whose reference solution does not pass", () => {
    expect(validateChallenge({ ...good(), reference: 99 }, reg).join()).toMatch(/reference solution does not pass/);
  });
  it("reports an unknown type and duplicate ids across a catalog", () => {
    expect(validateChallenge({ ...good(), type: "nope" }, reg).join()).toMatch(/no checker/);
    expect(validateCatalog([good(), good()], reg).join()).toMatch(/duplicate challenge id/);
  });
});

describe("progress", () => {
  const c = good();
  it("counts attempts and remembers a pass", () => {
    let p = recordAttempt(newProgress(), evaluate(c, 6, reg));
    expect(p).toMatchObject({ attempts: 1, passed: false });
    p = recordAttempt(p, evaluate(c, 5, reg));
    p = recordAttempt(p, evaluate(c, 6, reg));
    expect(p).toMatchObject({ attempts: 3, passed: true });
  });
  it("does not count an unreadable submission as an attempt", () => {
    expect(recordAttempt(newProgress(), evaluate(c, "x", reg)).attempts).toBe(0);
  });
  it("reveals hints in order and stops at the last", () => {
    let p = newProgress();
    const first = revealHint(p, c); p = first.progress;
    expect(first.hint).toBe("Think addition.");
    const second = revealHint(p, c); p = second.progress;
    expect(second.hint).toBe("a plus b.");
    expect(revealHint(p, c)).toEqual({ progress: p, hint: null });
    expect(visibleHints(p, c)).toEqual(c.hints);
  });
  it("unlocks the solution after a pass, or after all hints plus two attempts", () => {
    expect(solutionUnlocked(newProgress(), c)).toBe(false);
    expect(solutionUnlocked({ attempts: 1, hintsRevealed: 0, passed: true }, c)).toBe(true);
    expect(solutionUnlocked({ attempts: 1, hintsRevealed: 2, passed: false }, c)).toBe(false);
    expect(solutionUnlocked({ attempts: 2, hintsRevealed: 1, passed: false }, c)).toBe(false);
    expect(solutionUnlocked({ attempts: 2, hintsRevealed: 2, passed: false }, c)).toBe(true);
  });
  it("survives a JSON round trip", () => {
    const p = { attempts: 2, hintsRevealed: 1, passed: false };
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
});
