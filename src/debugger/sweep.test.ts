import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { countOps } from "./counters";
import { Machine } from "./machine";
import { Trace } from "./trace";
import { SWEEP_EXAMPLES, SWEEP_SIZES, estimate, estimateSweep, runSize, sweepInputs, withInput } from "./sweep";

const SIZES = [100, 200, 400, 800];
const best = (f: (n: number) => number) => estimate(SIZES, SIZES.map(f));
const log2 = Math.log2;

describe("growth estimate from runs of several sizes", () => {
  it("names the shape of exact series, lower-order terms and all", () => {
    expect(best(() => 42).best).toBe("constant");
    expect(best((n) => 3 * log2(n) + 5).best).toBe("log n");
    expect(best((n) => 7 * n + 20).best).toBe("n");
    expect(best((n) => 2 * n * log2(n) + 10).best).toBe("n log n");
    expect(best((n) => 3 * n * n + 5 * n + 9).best).toBe("n²");
    expect(best((n) => n ** 3 + 10 * n * n + 7).best).toBe("n³");
  });

  it("ranks every shape it tried, smallest error first, and the first is the best", () => {
    const e = best((n) => 7 * n + 20);
    expect(e.fits).toHaveLength(6);
    expect(e.fits[0].shape).toBe("n");
    expect(e.fits[0].error).toBeLessThan(1e-9);
    for (let i = 1; i < e.fits.length; i++) expect(e.fits[i].error).toBeGreaterThanOrEqual(e.fits[i - 1].error);
  });

  it("does not call n log n linear, or the other way round", () => {
    expect(best((n) => n * log2(n)).best).toBe("n log n");
    expect(best((n) => 5 * n).best).toBe("n");
    expect(best((n) => n * log2(n)).fits.find((f) => f.shape === "n")!.error).toBeGreaterThan(0.01);
  });

  it("names a second shape as also consistent only when it fits almost as well", () => {
    expect(best((n) => 7 * n + 20).also).toEqual([]);
    // Nearly flat growth: a line and a logarithm are both close, and the estimate says so.
    const flat = estimate([100, 200, 400, 800], [1000, 1002, 1004, 1010]);
    expect(flat.best).not.toBeNull();
    expect(flat.also.length).toBeGreaterThan(0);
  });

  it("refuses to guess from too few runs, from sizes it cannot use, and from data no simple shape fits", () => {
    expect(estimate([100, 200], [1, 2]).best).toBeNull();
    expect(estimate([100, 200], [1, 2]).note).toContain("at least 3");
    expect(estimate([1, 2, 3], [1, 2, 3]).best).toBeNull();
    const erratic = estimate(SIZES, [10, 500, 12, 900]);
    expect(erratic.best).toBeNull();
    expect(erratic.note).toContain("No simple shape fits");
    expect(estimate(SIZES, [100, 50, 25, 12]).best).toBeNull(); // falling is not growth
    expect(estimate(SIZES, [950, 900, 800, 600]).best).toBeNull(); // a line fits this exactly, but it slopes down
  });

  it("gives the ratio of each step up in size, and none where the earlier value is 0", () => {
    expect(best((n) => 7 * n).ratios).toEqual([2, 2, 2]);
    expect(best((n) => n * n).ratios).toEqual([4, 4, 4]);
    expect(estimate(SIZES, [0, 5, 10, 20]).ratios).toEqual([null, 2, 2]);
  });
});

describe("input globals", () => {
  const SRC = `int N = 100;
int K = -5;
int U;
char c = 1;
int a[4];
int *p;
unsigned int big = 7;
int main(void) { return N + K + U + c + a[0] + big; }`;
  const program = compile(SRC).program;

  it("lists plain int globals with their starting values, and nothing else", () => {
    const names = sweepInputs(program).map((i) => [i.name, i.initial]);
    expect(names).toEqual([["N", 100], ["K", -5], ["U", 0], ["big", 7]]);
    expect(sweepInputs(compile("int main(void) { return 0; }").program)).toEqual([]);
  });

  it("starts the program with the new value and leaves the original program alone", () => {
    const before = JSON.stringify(program);
    const input = sweepInputs(program).find((i) => i.name === "N")!;
    const m = new Machine(withInput(program, input, 0x12345678));
    expect(m.mem[input.at] | (m.mem[input.at + 1] << 8) | (m.mem[input.at + 2] << 16) | (m.mem[input.at + 3] << 24)).toBe(0x12345678);
    expect(JSON.stringify(program)).toBe(before);
    const k = new Machine(withInput(program, sweepInputs(program).find((i) => i.name === "K")!, -9));
    expect(k.mem.subarray(sweepInputs(program)[1].at, sweepInputs(program)[1].at + 4)).toEqual(new Uint8Array([0xf7, 0xff, 0xff, 0xff]));
  });

  it("can set a global that has no initial value", () => {
    const bare = compile("int U;\nint main(void) { return U; }").program;
    const m = new Machine(withInput(bare, sweepInputs(bare)[0], 9));
    while (m.step()) { /* run */ }
    expect(m.exitCode).toBe(9);
  });
});

describe("a program whose data image is shorter than the global", () => {
  it("is padded with zeros up to the global before the new value is written", () => {
    const bare = compile("int A;\nint U;\nint main(void) { return A + U; }").program;
    const short = { ...bare, data: [] as number[] };
    const patched = withInput(short, sweepInputs(bare)[1], 0x01020304);
    expect(patched.data).toEqual([0, 0, 0, 0, 4, 3, 2, 1]);
    expect(short.data).toEqual([]);
  });
});

describe("a sweep run", () => {
  it("gives exactly what recompiling the source with that number gives, counted another way", () => {
    for (const ex of SWEEP_EXAMPLES) {
      const program = compile(ex.source).program, input = sweepInputs(program).find((i) => i.name === "N")!;
      for (const size of [5, 37]) {
        const swept = runSize(program, input, size);
        // No patching here: the number is in the source, and the counts come from a kept trace through countOps.
        const t = new Trace(compile(ex.source.replace(/int N = \d+;/, `int N = ${size};`)).program);
        t.runToEnd();
        expect(swept.fault, `${ex.id} at ${size}`).toBeNull();
        expect(swept.totals, `${ex.id} at ${size}`).toEqual(countOps(t.records(), t.length).totals);
        expect(swept.exitCode).toBe(t.machine.exitCode);
      }
    }
  });

  it("stops at the step cap, says so, and leaves that run out of the fit", () => {
    const ex = SWEEP_EXAMPLES[0], program = compile(ex.source).program, input = sweepInputs(program)[0];
    const capped = runSize(program, input, 800, 1000);
    expect(capped.fault?.kind).toBe("step-limit");
    expect(capped.totals.instructions).toBeLessThanOrEqual(1000);
    const points = [100, 200, 400].map((s) => runSize(program, input, s)).concat(capped);
    const est = estimateSweep(points)[0];
    expect(est.values).toEqual([...points.slice(0, 3).map((p) => p.totals.instructions), null]);
    expect(est.estimate.best).toBe("n");
    expect(est.estimate.note).toContain("3 runs");
  });

  it("reports a memory fault at a size the program cannot handle, instead of a number", () => {
    const program = compile("int N = 4;\nint a[8];\nint main(void) {\n  for (int i = 0; i < N; i++) a[i] = i;\n  return 0;\n}").program;
    const input = sweepInputs(program)[0];
    expect(runSize(program, input, 8).fault).toBeNull();
    expect(runSize(program, input, 100).fault?.kind).toBe("array-overflow");
  });
});

describe("the built-in examples grow the way their names say", () => {
  const sweep = (id: string) => {
    const ex = SWEEP_EXAMPLES.find((e) => e.id === id)!;
    const program = compile(ex.source).program, input = sweepInputs(program).find((i) => i.name === "N")!;
    const sizes = [...SWEEP_SIZES[ex.sizes]];
    const points = sizes.map((s) => runSize(program, input, s));
    return { sizes, points, by: Object.fromEntries(estimateSweep(points).map((m) => [m.metric.id, m.estimate.best])) };
  };

  it("add up N numbers: linear", () => expect(sweep("sum").by).toMatchObject({ instructions: "n", accesses: "n", recursion: "constant", heap: "constant" }));
  it("count all pairs: quadratic", () => {
    const { points } = sweep("pairs");
    expect(sweep("pairs").by).toMatchObject({ instructions: "n²", stack: "constant" });
    // Every run counts by its relative error, so the small sizes are fitted as closely as the large ones.
    expect(estimateSweep(points)[0].estimate.fits[0].error).toBeLessThan(0.02);
  });
  it("halve N: logarithmic", () => expect(sweep("halve").by.instructions).toBe("log n"));
  it("recurse N levels: depth and stack grow with N", () => {
    const { by, sizes, points } = sweep("recurse");
    expect(by).toMatchObject({ instructions: "n", recursion: "n", stack: "n", heap: "constant" });
    expect(points.map((p) => p.totals.recursionDepth)).toEqual(sizes.map((n) => n + 1)); // N + 1 calls of down()
  });
  it("allocate N blocks: the heap grows 16 bytes each", () => {
    const { by, sizes, points } = sweep("alloc");
    expect(by).toMatchObject({ heap: "n", recursion: "constant", stack: "constant" });
    expect(points.map((p) => p.totals.peakHeap)).toEqual(sizes.map((n) => 16 * n));
  });
});
