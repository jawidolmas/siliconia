import { describe, expect, it } from "vitest";
import { evaluate, validateCatalog } from "./index";
import { WAVE5_DEBUGGER } from "./catalog-wave5";
import { CHECKERS, findBug, memoryAt, type MemoryBugInput, type PredictMemoryInput } from "./checkers";

const byId = (id: string) => WAVE5_DEBUGGER.find((c) => c.id === id)!;
const input = <T>(id: string, n = 0) => byId(id).cases[n].input as T;

describe("debugger challenges", () => {
  it("has no authoring errors, and every reference passes", () => {
    expect(validateCatalog(WAVE5_DEBUGGER, CHECKERS)).toEqual([]);
  });
  it("reads the machine as worked out by hand", () => {
    expect(memoryAt(input<PredictMemoryInput>("predict-pointer-write"))).toEqual({ a: 9, b: 18 });
    expect(memoryAt(input<PredictMemoryInput>("predict-heap-count"))).toEqual({ blocks: 2, bytes: 48 });
    expect(memoryAt(input<PredictMemoryInput>("predict-list-sum"))).toEqual({ first: 9, second: 4, blocks: 3 });
    expect(memoryAt(input<PredictMemoryInput>("predict-swap"))).toEqual({ first: 2, a: 7, b: 2 });
  });
  it("finds the same bug in the seen and the hidden case", () => {
    for (const [id, line, kind] of [["bug-use-after-free", 5, "use-after-free"], ["bug-off-by-one", 4, "heap-overflow"], ["bug-lost-block", 2, "leak"], ["bug-double-free", 6, "double-free"], ["bug-stack-array", 5, "array-overflow"], ["bug-list-null", 10, "null-deref"]] as const) {
      for (const n of [0, 1]) expect(findBug(input<MemoryBugInput>(id, n))).toEqual({ line, kind });
    }
  });
  it("fails a wrong answer and rejects an unreadable one", () => {
    expect(evaluate(byId("predict-pointer-write"), { values: { a: "3", b: "18" } }, CHECKERS).passed).toBe(false);
    expect(evaluate(byId("bug-off-by-one"), { line: "3", kind: "heap-overflow" }, CHECKERS).passed).toBe(false);
    expect(evaluate(byId("bug-off-by-one"), { line: "x", kind: "leak" }, CHECKERS).error).toMatch(/whole number/);
  });
});
