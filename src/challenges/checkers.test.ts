import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { CHECKERS, observeFault, type ConfigureCacheInput, type FindBugInput, type PredictInput } from "./checkers";
import { evaluate, validateCatalog, validateChallenge, type Challenge } from "./index";

const mk = <I>(type: string, lab: "cpu" | "cache", cases: Challenge<I>["cases"], reference: unknown): Challenge =>
  ({ id: "t", title: "t", type, lab, concepts: ["x"], prompt: "p", hints: ["h"], solution: "s", cases, reference }) as unknown as Challenge;
const ev = (c: Challenge, s: unknown) => evaluate(c, s, CHECKERS);

describe("starter catalog", () => {
  it("has no authoring errors and every reference solution passes", () => {
    expect(validateCatalog(CATALOG, CHECKERS)).toEqual([]);
  });
  it("uses all three types", () => {
    expect(new Set(CATALOG.map((c) => c.type))).toEqual(new Set(["predict-cpu", "find-bug-cpu", "configure-cache"]));
  });
  it("rejects a wrong answer for each starter challenge", () => {
    const wrong: Record<string, unknown> = {
      "predict-sum-loop": { regs: { "1": 9, "2": 0 } },
      "find-bug-which-signal": { fault: "regwrite-stuck-low" },
      "cache-fit-two-blocks": { size: 128, ways: 1 },
    };
    for (const c of CATALOG) expect(ev(c, wrong[c.id]).passed, c.id).toBe(false);
  });
});

describe("predict-cpu", () => {
  const predict = (input: PredictInput) => mk("predict-cpu", "cpu", [{ id: "a", visibility: "public", label: "A", input }], { regs: {}, mem: {} });
  const neg = predict({ program: "li x1, -1", ask: { regs: [1] } });

  it("accepts decimal, hex and signed or unsigned forms of the same 32-bit value", () => {
    for (const v of [-1, "-1", "0xffffffff", 4294967295]) expect(ev(neg, { regs: { "1": v } }).passed, String(v)).toBe(true);
  });
  it("names the wrong register but never reveals the expected value or a trace", () => {
    const v = ev(predict({ program: "li x1, 5\nli x2, 6", ask: { regs: [1, 2] } }), { regs: { "1": 5, "2": 7 } });
    expect(v.passed).toBe(false);
    expect(v.cases[0].detail).toEqual({ actual: "x1=5, x2=7", note: "Wrong: x2." });
  });
  it("checks data memory words", () => {
    const c = predict({ program: "li x1, 9\nsw x1, 0(x0)", ask: { regs: [], mem: [0] } });
    expect(ev(c, { mem: { "0": 9 } }).passed).toBe(true);
    expect(ev(c, { mem: { "0": 8 } }).passed).toBe(false);
  });
  it("fails with a note when an asked value is missing", () => {
    expect(ev(neg, { regs: {} }).cases[0].detail?.note).toBe("Missing x1.");
  });
  it("returns a readable error for a bad submission", () => {
    expect(ev(neg, 5).error).toMatch(/Submit an object/);
    expect(ev(neg, { regs: { "1": "abc" } }).error).toMatch(/whole number/);
  });
  it("honours a fault", () => {
    const c = predict({ program: "li x1, 5", fault: "regwrite-stuck-low", ask: { regs: [1] } });
    expect(ev(c, { regs: { "1": 0 } }).passed).toBe(true);
    expect(ev(c, { regs: { "1": 5 } }).passed).toBe(false);
  });
  it("is rejected at authoring time for bad programs, bad indexes, no ask, or several cases", () => {
    const err = (i: PredictInput) => validateChallenge(predict(i), CHECKERS).join("\n");
    expect(err({ program: "bogus x1", ask: { regs: [1] } })).toMatch(/Unknown instruction/);
    expect(err({ program: "l: j l", ask: { regs: [1] } })).toMatch(/does not finish|Unknown/);
    expect(err({ program: "li x1, 1", ask: { regs: [40] } })).toMatch(/out of range/);
    expect(err({ program: "li x1, 1", ask: { regs: [] } })).toMatch(/ask is empty/);
    const two = predict({ program: "li x1, 1", ask: { regs: [1] } });
    two.cases.push({ ...two.cases[0], id: "b" });
    expect(validateChallenge(two, CHECKERS).join()).toMatch(/at most 1 case/);
  });
});

describe("find-bug-cpu", () => {
  const jal = (rd: number, a: number, b: number) => `jal x${rd}, 8\nli x${a}, 7\nli x${b}, 9`;
  const bug = (cases: Challenge<FindBugInput>["cases"]) => mk("find-bug-cpu", "cpu", cases, { fault: "alusrc-stuck-low" });
  const zeros = "li x1, 5\nli x2, 3\nadd x3, x1, x2";

  it("builds observations from the real simulator", () => {
    expect(observeFault(jal(1, 2, 3), "alusrc-stuck-low", [1, 2, 3]).regs).toEqual({ "1": 4, "2": 0, "3": 0 });
    expect(observeFault(jal(1, 2, 3), "none", [1, 2, 3]).regs).toEqual({ "1": 4, "2": 0, "3": 9 });
  });
  it("shows expected, actual and a trace on a failed public case", () => {
    const c = bug([
      { id: "a", visibility: "public", label: "A", input: { program: jal(1, 2, 3), observed: observeFault(jal(1, 2, 3), "alusrc-stuck-low", [1, 2, 3]) } },
      { id: "h", visibility: "hidden", label: "Hidden case 1", input: { program: jal(5, 6, 7), observed: observeFault(jal(5, 6, 7), "alusrc-stuck-low", [5, 6, 7]) } },
    ]);
    const v = ev(c, { fault: "regwrite-stuck-low" });
    expect(v.passed).toBe(false);
    expect(v.cases[0].detail?.expected).toBe("Observed: x1=4, x2=0, x3=0");
    expect(v.cases[0].detail?.actual).toBe('With "regwrite-stuck-low": x1=0, x2=0, x3=0');
    expect(v.cases[0].detail?.trace?.length).toBeGreaterThan(0);
    expect(v.cases[1]).toEqual({ id: "h", label: "Hidden case 1", visibility: "hidden", passed: false });
    expect(ev(c, "alusrc-stuck-low").passed).toBe(true); // a bare string is accepted too
  });
  it("uses a hidden case to separate two faults that explain the public case equally well", () => {
    const c = bug([
      { id: "a", visibility: "public", label: "A", input: { program: zeros, observed: observeFault(zeros, "alusrc-stuck-low", [1, 2, 3]) } },
      { id: "h", visibility: "hidden", label: "Hidden case 1", input: { program: jal(1, 2, 3), observed: observeFault(jal(1, 2, 3), "alusrc-stuck-low", [1, 2, 3]) } },
    ]);
    const lazy = ev(c, { fault: "regwrite-stuck-low" });
    expect(lazy.cases[0].passed).toBe(true); // matches what was visible
    expect(lazy.cases[1].passed).toBe(false); // but not the hidden run
    expect(lazy.passed).toBe(false);
    expect(ev(c, { fault: "alusrc-stuck-low" }).passed).toBe(true);
  });
  it("rejects an unknown fault with a readable error", () => {
    const c = bug([{ id: "a", visibility: "public", label: "A", input: { program: zeros, observed: { regs: { "1": 0 } } } }]);
    expect(ev(c, { fault: "alu-melted" }).error).toMatch(/Choose one fault/);
  });
});

describe("configure-cache", () => {
  const trace = Array.from({ length: 4 }, () => "R 0x0000\nR 0x0080").join("\n");
  const base: ConfigureCacheInput = { trace, free: ["size", "ways"], fixed: { block: 16, policy: "lru" }, maxSize: 128, goal: { minHits: 6 } };
  const cfg = (over: Partial<ConfigureCacheInput> = {}) =>
    mk("configure-cache", "cache", [
      { id: "a", visibility: "public", label: "A", input: { ...base, ...over } },
      { id: "h", visibility: "hidden", label: "Hidden case 1", input: { ...base, ...over } },
    ], { size: 128, ways: 2 });

  it("passes 2-way and fully associative, fails direct-mapped", () => {
    expect(ev(cfg(), { size: 128, ways: 2 }).passed).toBe(true);
    expect(ev(cfg(), { size: 128, ways: 0 }).passed).toBe(true);
    const v = ev(cfg(), { size: 128, ways: 1 });
    expect(v.passed).toBe(false);
    expect(v.cases[0].detail?.actual).toMatch(/^0 hits, 8 misses/);
    expect(v.cases[0].detail?.trace?.length).toBeGreaterThan(0);
  });
  it("enforces the size budget", () => {
    expect(ev(cfg(), { size: 256, ways: 1 }).cases[0].detail?.note).toMatch(/over the 128 B budget/);
  });
  it("refuses to change a fixed setting", () => {
    expect(ev(cfg(), { size: 128, ways: 2, policy: "fifo" }).cases[0].detail?.note).toMatch(/"policy" is fixed/);
  });
  it("turns an invalid cache into a readable note", () => {
    expect(ev(cfg(), { size: 100, ways: 2 }).cases[0].detail?.note).toMatch(/powers of two/);
  });
  it("rejects unknown settings and bad policy names", () => {
    expect(ev(cfg(), { sizes: 1 }).error).toMatch(/Unknown setting/);
    expect(ev(cfg({ free: ["size", "ways", "policy"] }), { policy: "mru" }).error).toMatch(/policy must be one of/);
  });
  it("supports an AMAT goal", () => {
    const amat = cfg({ goal: { maxAmat: 26 }, fixed: { block: 16, policy: "lru", hitTime: 1, missPenalty: 100 } });
    expect(ev(amat, { size: 128, ways: 2 }).passed).toBe(true); // 2 misses in 8 reads: 1 + 0.25 * 100 = 26
    expect(ev(amat, { size: 128, ways: 1 }).passed).toBe(false);
  });
  it("is rejected at authoring time for a bad trace, a bad budget or no goal", () => {
    const errs = (o: Partial<ConfigureCacheInput>) => validateChallenge(cfg(o), CHECKERS).join("\n");
    expect(errs({ trace: "hello" })).toMatch(/Line 1/);
    expect(errs({ maxSize: 100 })).toMatch(/power of two/);
    expect(errs({ goal: {} })).toMatch(/needs minHits or maxAmat/);
  });
});
