import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { countOps } from "./counters";
import { REF_C_PROGRAMS } from "./programs";
import { STACK_TOP } from "./memmap";
import { Trace } from "./trace";

const run = (src: string) => {
  const t = new Trace(compile(src).program);
  t.runToEnd();
  return t;
};

const FACT = (n: number) => `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
int main(void) {
  return fact(${n}) % 7;
}`;

describe("operation counters: numbers worked out by hand", () => {
  it("counts calls, call depth and recursion depth of a recursive function", () => {
    const t = run(FACT(4));
    const { totals } = countOps(t.records(), t.length);
    expect(totals.calls).toBe(5); // main, then fact(4), fact(3), fact(2), fact(1)
    expect(totals.callDepth).toBe(5);
    expect(totals.recursionDepth).toBe(4);
  });

  it("reports no recursion when no function calls itself", () => {
    const t = run(`int twice(int x) { return x + x; }
int main(void) { return twice(twice(3)); }`);
    const { totals } = countOps(t.records(), t.length);
    expect(totals.calls).toBe(3);
    expect(totals.callDepth).toBe(2);
    expect(totals.recursionDepth).toBe(1);
  });

  it("counts allocations, frees, live bytes and the most live bytes", () => {
    const t = run(`int main(void) {
  char *a = malloc(10);
  char *b = malloc(20);
  free(a);
  char *c = malloc(5);
  return b != c;
}`);
    const { totals } = countOps(t.records(), t.length);
    expect(totals.allocations).toBe(3);
    expect(totals.frees).toBe(1);
    expect(totals.peakHeap).toBe(30); // 10 + 20 before the free
    expect(totals.heapNow).toBe(25); // 20 + 5 at the end
  });

  it("counts a realloc as one allocation and one free, and the heap follows the sizes", () => {
    const t = run(`int main(void) {
  int *p = malloc(8);
  p = realloc(p, 24);
  free(p);
  return 0;
}`);
    const { totals } = countOps(t.records(), t.length);
    expect(totals.allocations).toBe(2);
    expect(totals.frees).toBe(2);
    expect(totals.peakHeap).toBe(24);
    expect(totals.heapNow).toBe(0);
  });

  it("peak stack grows with recursion depth, by a whole number of frames, and the stack is empty again at the end", () => {
    const peak = (n: number) => { const t = run(FACT(n)); return countOps(t.records(), t.length).totals; };
    const [a, b, c] = [peak(3), peak(5), peak(9)];
    expect(a.peakStack).toBeLessThan(b.peakStack);
    expect(b.peakStack).toBeLessThan(c.peakStack);
    const frame = (b.peakStack - a.peakStack) / 2;
    expect(frame).toBeGreaterThan(0);
    expect(c.peakStack - b.peakStack).toBe(frame * 4);
    for (const x of [a, b, c]) expect(x.stackNow).toBe(0);
  });

  it("finds the hot line of a loop", () => {
    const t = run(`int main(void) {
  int s = 0;
  for (int i = 0; i < 50; i++) {
    s += i * 2;
  }
  return s % 3;
}`);
    const { lines } = countOps(t.records(), t.length);
    expect([3, 4]).toContain(lines[0].line);
    expect(lines[0].instructions).toBeGreaterThanOrEqual(50);
    expect(lines.find((l) => l.line === 2)!.instructions).toBeLessThan(10);
  });
});

describe("operation counters: checked against other ways of counting", () => {
  it("loads, stores and branches agree with the instruction names", () => {
    for (const p of REF_C_PROGRAMS.slice(0, 12)) {
      const t = new Trace(compile(p.source).program, { maxSteps: 20_000 });
      t.runToEnd();
      const recs = t.records().filter((r) => !r.fault);
      const { totals } = countOps(t.records(), t.length);
      const name = (r: { text: string }) => r.text.split(" ")[0];
      expect(totals.instructions, p.id).toBe(recs.length);
      expect(totals.loads, p.id).toBe(recs.filter((r) => /^l[bhw]u?$/.test(name(r))).length);
      expect(totals.stores, p.id).toBe(recs.filter((r) => /^s[bhw]$/.test(name(r))).length);
      expect(totals.branches, p.id).toBe(recs.filter((r) => /^b(eq|ne|lt|ge|ltu|geu)$/.test(name(r))).length);
      // A branch was taken when the next instruction to run is not the one after it. Read from the next record, not from `nextPc`.
      const all = t.records();
      const taken = all.filter((r, i) => !r.fault && /^b(eq|ne|lt|ge|ltu|geu)$/.test(name(r)) && all[i + 1] && all[i + 1].pc !== r.pc + 4).length;
      expect(totals.branchesTaken, p.id).toBe(taken);
      expect(totals.branchesTaken, p.id).toBeLessThanOrEqual(totals.branches);
      expect(totals.calls, p.id).toBe(recs.filter((r) => name(r) === "jal" && r.text.includes("ra")).length);
    }
  });

  it("per-line counts add up to the total, less the startup instructions that have no line", () => {
    const t = run(FACT(6));
    const { totals, lines } = countOps(t.records(), t.length);
    const noLine = t.records().filter((r) => !r.fault && r.line === null).length;
    expect(noLine).toBeGreaterThan(0);
    expect(lines.reduce((n, l) => n + l.instructions, 0)).toBe(totals.instructions - noLine);
    expect(lines.reduce((n, l) => n + l.loads, 0)).toBeLessThanOrEqual(totals.loads);
    expect(lines.reduce((n, l) => n + l.stores, 0)).toBeLessThanOrEqual(totals.stores);
  });

  it("stack bytes agree with the stack pointer the machine really had", () => {
    const t = new Trace(compile(FACT(5)).program);
    let deepest = 0;
    while (t.forward()) deepest = Math.max(deepest, STACK_TOP - (t.machine.regs[2] >>> 0));
    const { totals } = countOps(t.records(), t.length);
    expect(totals.peakStack).toBe(deepest);
  });

  it("does not count an instruction that faulted", () => {
    const t = run(`int main(void) {
  int *p = NULL;
  return *p;
}`);
    expect(t.machine.fault?.kind).toBe("null-deref");
    const { totals } = countOps(t.records(), t.length);
    expect(totals.instructions).toBe(t.length - 1);
  });
});

describe("operation counters follow the trace position", () => {
  // Long enough to pass several checkpoints, so the stored totals are really used.
  const SRC = `int main(void) {
  int a[8];
  int s = 0;
  for (int i = 0; i < 200; i++) {
    a[i % 8] = i;
    s += a[(i + 3) % 8];
  }
  return s % 5;
}`;
  const t = run(SRC);
  const n = t.length;

  /** The slow way: add up the first `p` records with no checkpoints and no cache. */
  const slow = (p: number) => {
    const recs = t.records().slice(0, p).filter((r) => !r.fault);
    return {
      instructions: recs.length,
      loads: recs.filter((r) => r.access?.kind === "R").length,
      stores: recs.filter((r) => r.access?.kind === "W").length,
    };
  };

  it("is all zero before the first step", () => {
    const { totals, lines } = countOps(t.records(), 0);
    expect(totals.instructions + totals.loads + totals.stores + totals.peakStack + totals.peakHeap + totals.calls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("matches the slow count at any position, asked in any order", () => {
    expect(n).toBeGreaterThan(1500);
    for (const p of [n, 1, 255, 256, 257, 511, 512, 1000, 3, n - 1, 768, 0, 512]) {
      const { totals } = countOps(t.records(), p);
      const want = slow(p);
      expect(totals.instructions, `position ${p}`).toBe(want.instructions);
      expect(totals.loads, `position ${p}`).toBe(want.loads);
      expect(totals.stores, `position ${p}`).toBe(want.stores);
    }
  });

  it("only goes up as the run moves forward, and the same position always gives the same answer", () => {
    let before = 0;
    for (let p = 0; p <= n; p += 97) {
      const { totals } = countOps(t.records(), p);
      expect(totals.instructions).toBeGreaterThanOrEqual(before);
      before = totals.instructions;
    }
    expect(countOps(t.records(), 700)).toEqual(countOps(t.records(), 700));
  });

  it("matches while the run is still being recorded and after stepping back", () => {
    const live = new Trace(compile(SRC).program);
    for (let i = 0; i < 600; i++) live.forward();
    const mid = countOps(live.records(), live.position).totals;
    for (let i = 0; i < 400; i++) live.back();
    expect(countOps(live.records(), live.position).totals.instructions).toBe(200);
    live.seek(600);
    expect(countOps(live.records(), live.position).totals).toEqual(mid);
  });
});
