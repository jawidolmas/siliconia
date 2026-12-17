import type { Program } from "./asm";
import { RunningCounts, type OpCounts } from "./counters";
import { Machine, type Fault } from "./machine";
import { DATA_BASE } from "./memmap";

/**
 * Input-size sweeps. The same program runs at several input sizes and the operation counts of each run are compared.
 * The size is a global `int` whose initial value is replaced in the loaded program, so nothing is recompiled and the
 * run is exactly the program the student wrote. Counts are `derived`, as in counters.ts. The growth shape is an
 * ESTIMATE fitted to these runs: it is never a measurement and never a proof about sizes that were not run.
 */

/** Each run stops with a step-limit fault after this many instructions. A run that stops is shown, and left out of the fit. */
export const SWEEP_MAX_STEPS = 1_000_000;
/** Sizes that double each time, so growth shows up as a ratio. The middle set is the default. */
export const SWEEP_SIZES: readonly (readonly number[])[] = [[20, 40, 80, 160], [100, 200, 400, 800], [1000, 2000, 4000, 8000]];

export interface SweepInput { name: string; /** Address of the global. */ at: number; /** C line of its declaration. */ line: number; initial: number }

/** The globals a sweep can vary: plain `int`s. */
export function sweepInputs(program: Program): SweepInput[] {
  const data = program.data ?? [];
  return (program.debug?.globals ?? [])
    .filter((g) => g.type.k === "int" && g.at >= DATA_BASE)
    .map((g) => {
      const i = g.at - DATA_BASE;
      return { name: g.name, at: g.at, line: g.line, initial: (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)) | 0 };
    });
}

/** The same program with the input global starting at `size`. The program it was given is not changed. */
export function withInput(program: Program, input: SweepInput, size: number): Program {
  const data = (program.data ?? []).slice();
  const at = input.at - DATA_BASE;
  while (data.length < at + 4) data.push(0);
  for (let i = 0; i < 4; i++) data[at + i] = (size >>> (8 * i)) & 255;
  return { ...program, data };
}

export interface SweepPoint { size: number; totals: OpCounts; /** Null when the run reached exit. */ fault: Fault | null; exitCode: number | null }

/** Run to the end at one size. Records are added up as they come and not kept, so a long run stays cheap. */
export function runSize(program: Program, input: SweepInput, size: number, maxSteps = SWEEP_MAX_STEPS): SweepPoint {
  const m = new Machine(withInput(program, input, size), { maxSteps });
  const counts = new RunningCounts();
  for (let r = m.step(); r; r = m.step()) counts.add(r);
  return { size, totals: counts.totals, fault: m.fault, exitCode: m.exitCode };
}

export interface SweepMetric { id: string; label: string; value(t: OpCounts): number }
export const SWEEP_METRICS: readonly SweepMetric[] = [
  { id: "instructions", label: "Instructions", value: (t) => t.instructions },
  { id: "accesses", label: "Loads and stores", value: (t) => t.loads + t.stores },
  { id: "recursion", label: "Deepest recursion", value: (t) => t.recursionDepth },
  { id: "stack", label: "Peak stack (bytes)", value: (t) => t.peakStack },
  { id: "heap", label: "Peak heap (bytes)", value: (t) => t.peakHeap },
];

export type Shape = "constant" | "log n" | "n" | "n log n" | "n²" | "n³";
const SHAPES: readonly { shape: Shape; f(n: number): number }[] = [
  { shape: "constant", f: () => 1 },
  { shape: "log n", f: (n) => Math.log2(n) },
  { shape: "n", f: (n) => n },
  { shape: "n log n", f: (n) => n * Math.log2(n) },
  { shape: "n²", f: (n) => n * n },
  { shape: "n³", f: (n) => n * n * n },
];

/** How far a fit may be off, on average, and still be called a fit. */
export const CLEAR_FIT = 0.05;
/** Other shapes this close to the best one are named as also consistent. */
export const ALSO_FIT = 0.01;
export const MIN_RUNS = 3;

export interface Estimate {
  /** The shape that fits best, or null when there are too few runs or no simple shape fits well. */
  best: Shape | null;
  /** Every shape tried with its average relative error, smallest first. */
  fits: { shape: Shape; error: number }[];
  /** Other shapes that fit almost as well as the best one. */
  also: Shape[];
  /** `values[i + 1] / values[i]` for each step up in size, or null when the earlier value is 0. */
  ratios: (number | null)[];
  note: string;
}

const pct = (e: number) => `${(e * 100).toFixed(1)}%`;

/**
 * Fit `value = a * shape(size) + b` for each shape by weighted least squares and rank the shapes by their average relative error.
 * With few runs and two free numbers per shape this can only say which simple shape is closest. It cannot rule others out.
 */
export function estimate(sizes: readonly number[], values: readonly number[]): Estimate {
  const ratios = values.slice(1).map((v, i) => (values[i] > 0 ? v / values[i] : null));
  if (sizes.length < MIN_RUNS || sizes.length !== values.length || sizes.some((n) => !(n > 1))) {
    return { best: null, fits: [], also: [], ratios, note: `Needs at least ${MIN_RUNS} finished runs.` };
  }
  const count = sizes.length;
  // Weighted so that every run counts by its relative error: a size with a big count must not drown out a small one.
  const w = values.map((v) => 1 / Math.max(Math.abs(v), 1) ** 2), wsum = w.reduce((x, y) => x + y, 0);
  const wmean = (xs: readonly number[]) => xs.reduce((sum, x, i) => sum + w[i] * x, 0) / wsum;
  const my = wmean(values);
  const fits = SHAPES.map(({ shape, f }) => {
    let at: (n: number) => number;
    if (shape === "constant") at = () => my;
    else {
      const xs = sizes.map(f), mx = wmean(xs);
      const sxx = xs.reduce((sum, x, i) => sum + w[i] * (x - mx) ** 2, 0);
      const a = sxx === 0 ? 0 : xs.reduce((sum, x, i) => sum + w[i] * (x - mx) * (values[i] - my), 0) / sxx;
      // A shape that falls as the size grows does not describe growth.
      if (a < 0) return { shape, error: Infinity };
      const b = my - a * mx;
      at = (n) => a * f(n) + b;
    }
    const error = Math.sqrt(sizes.reduce((sum, n, i) => sum + w[i] * (values[i] - at(n)) ** 2, 0) / count);
    return { shape, error };
  });
  fits.sort((a, b) => a.error - b.error || SHAPES.findIndex((s) => s.shape === a.shape) - SHAPES.findIndex((s) => s.shape === b.shape));
  const top = fits[0];
  if (values.every((v) => v === values[0])) return { best: "constant", fits, also: [], ratios, note: "The same at every size." };
  if (top.error > CLEAR_FIT) return { best: null, fits, also: [], ratios, note: `No simple shape fits these runs well. The closest is ${top.shape}, off by ${pct(top.error)} on average.` };
  const also = fits.slice(1).filter((x) => x.error <= Math.max(ALSO_FIT, 2 * top.error)).map((x) => x.shape);
  return { best: top.shape, fits, also, ratios, note: `Looks like ${top.shape}, off by ${pct(top.error)} on average over ${count} runs.` };
}

export interface MetricEstimate {
  metric: SweepMetric;
  /** One value per run, in the order the runs were made, or null for a run that stopped early. */
  values: (number | null)[];
  estimate: Estimate;
}

/** Estimate every metric from the runs that finished. A run that faulted or hit the step cap is shown but not fitted. */
export function estimateSweep(points: readonly SweepPoint[]): MetricEstimate[] {
  const done = points.filter((p) => !p.fault);
  return SWEEP_METRICS.map((metric) => ({
    metric,
    values: points.map((p) => (p.fault ? null : metric.value(p.totals))),
    estimate: estimate(done.map((p) => p.size), done.map((p) => metric.value(p.totals))),
  }));
}

export interface SweepExample { id: string; title: string; /** Index into SWEEP_SIZES that suits it. */ sizes: number; source: string }

/** Small programs with a global `N`, each growing in a different way. The shapes are checked in tests, not written by hand. */
export const SWEEP_EXAMPLES: readonly SweepExample[] = [
  {
    id: "sum", title: "Add up N numbers", sizes: 1,
    source: `int N = 100;

int main(void) {
  int s = 0;
  for (int i = 0; i < N; i++) {
    s += i;
  }
  return s % 256;
}
`,
  },
  {
    id: "pairs", title: "Count all pairs of N items", sizes: 0,
    source: `int N = 20;

int main(void) {
  int pairs = 0;
  for (int i = 0; i < N; i++) {
    for (int j = 0; j < N; j++) {
      pairs++;
    }
  }
  return pairs % 256;
}
`,
  },
  {
    id: "halve", title: "Halve N until 1", sizes: 1,
    source: `int N = 100;

int main(void) {
  int n = N;
  int steps = 0;
  while (n > 1) {
    n = n / 2;
    steps++;
  }
  return steps;
}
`,
  },
  {
    id: "recurse", title: "Recurse N levels deep", sizes: 1,
    source: `int N = 100;

int down(int n) {
  if (n == 0) return 0;
  return 1 + down(n - 1);
}

int main(void) {
  return down(N) % 256;
}
`,
  },
  {
    id: "alloc", title: "Allocate N blocks", sizes: 1,
    source: `int N = 100;

int main(void) {
  for (int i = 0; i < N; i++) {
    int *p = malloc(16);
    *p = i;
  }
  return 0;
}
`,
  },
];
