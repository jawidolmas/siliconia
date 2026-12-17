import type { StepRecord } from "./machine";
import { STACK_TOP } from "./memmap";

/**
 * Operation counters. Everything here is `derived` provenance: it is added up from the step records the machine
 * already produced, never measured and never guessed. Counts are of simulated RV32IM instructions, not real CPU cycles,
 * and memory sizes are those of Siliconia's execution model, not of the user's computer.
 *
 * A faulting instruction is not counted: it changed nothing, and the run stopped there.
 */
export interface OpCounts {
  instructions: number;
  loads: number;
  stores: number;
  bytesLoaded: number;
  bytesStored: number;
  branches: number;
  branchesTaken: number;
  /** Function calls, main included (the startup code calls it). Calls to malloc, free and print are not counted: they are environment calls. */
  calls: number;
  allocations: number;
  frees: number;
  /** Most frames alive at once, of any functions. */
  callDepth: number;
  /** Most frames of one function alive at once. 1 means no recursion. */
  recursionDepth: number;
  /** Stack bytes in use now (from the stack top down to the stack pointer), and the most there has been. */
  stackNow: number;
  peakStack: number;
  /** Bytes the program asked for in live heap blocks, now and at most. */
  heapNow: number;
  peakHeap: number;
  /** The most stack and live heap bytes at the same moment. */
  peakTotal: number;
}

export interface LineOps { line: number; instructions: number; loads: number; stores: number }
export interface OpRun { totals: OpCounts; lines: LineOps[] }

const BRANCHES = new Set(["beq", "bne", "blt", "bge", "bltu", "bgeu"]);
/** A checkpoint of the running totals is kept every this many steps, so asking for any position is cheap. */
const STRIDE = 256;

/** The running totals after some number of records. Adding one record changes it by exactly what that instruction did. */
class Tally {
  c: OpCounts = {
    instructions: 0, loads: 0, stores: 0, bytesLoaded: 0, bytesStored: 0, branches: 0, branchesTaken: 0, calls: 0, allocations: 0, frees: 0,
    callDepth: 0, recursionDepth: 0, stackNow: 0, peakStack: 0, heapNow: 0, peakHeap: 0, peakTotal: 0,
  };
  alive: Record<string, number> = {};
  depth = 0;
  lineInstr: number[] = [];
  lineLoads: number[] = [];
  lineStores: number[] = [];

  clone(): Tally {
    const t = new Tally();
    t.c = { ...this.c };
    t.alive = { ...this.alive };
    t.depth = this.depth;
    t.lineInstr = this.lineInstr.slice();
    t.lineLoads = this.lineLoads.slice();
    t.lineStores = this.lineStores.slice();
    return t;
  }

  add(r: StepRecord): void {
    if (r.fault) return;
    const c = this.c;
    c.instructions++;
    const bump = (a: number[]) => { if (r.line !== null) a[r.line] = (a[r.line] ?? 0) + 1; };
    bump(this.lineInstr);

    if (r.access) {
      if (r.access.kind === "R") { c.loads++; c.bytesLoaded += r.access.size; bump(this.lineLoads); }
      else { c.stores++; c.bytesStored += r.access.size; bump(this.lineStores); }
    }
    if (BRANCHES.has(r.text.split(" ")[0])) {
      c.branches++;
      if (r.nextPc !== r.pc + 4) c.branchesTaken++;
    }

    if (r.frame) {
      const f = r.frame.frame.func;
      if (r.frame.kind === "push") {
        c.calls++;
        this.depth++;
        this.alive[f] = (this.alive[f] ?? 0) + 1;
        c.callDepth = Math.max(c.callDepth, this.depth);
        c.recursionDepth = Math.max(c.recursionDepth, this.alive[f]);
      } else {
        this.depth--;
        this.alive[f]--;
      }
    }

    // The stack pointer is register 2. An allocation table change gives the live bytes before and after.
    if (r.reg && r.reg.reg === 2) c.stackNow = STACK_TOP - (r.reg.after >>> 0);
    for (const d of [r.heap, r.released]) {
      if (!d) continue;
      const was = d.before?.state === "live", is = d.after.state === "live";
      c.heapNow += (is ? d.after.size : 0) - (was ? d.before!.size : 0);
      if (is && !was) c.allocations++;
      if (!is && was) c.frees++;
    }
    c.peakStack = Math.max(c.peakStack, c.stackNow);
    c.peakHeap = Math.max(c.peakHeap, c.heapNow);
    c.peakTotal = Math.max(c.peakTotal, c.stackNow + c.heapNow);
  }
}

/** Adds up records one at a time, for runs too long to keep every record (the input-size sweep). */
export class RunningCounts {
  private t = new Tally();
  add(r: StepRecord): void { this.t.add(r); }
  get totals(): OpCounts { return { ...this.t.c }; }
}

interface Cache { tally: Tally; n: number; marks: Tally[] }
/** Records only ever grow, so what was added up for them stays true. One cache per record list. */
const caches = new WeakMap<readonly StepRecord[], Cache>();

/**
 * The counts for the first `position` steps of a run, and the same counts per source line. Going back gives smaller numbers
 * and going forward larger ones, exactly as the trace does. Startup code has no source line, so lines add up to a little less than the total.
 */
export function countOps(records: readonly StepRecord[], position: number): OpRun {
  let cache = caches.get(records);
  if (!cache) { const tally = new Tally(); cache = { tally, n: 0, marks: [tally.clone()] }; caches.set(records, cache); }
  const p = Math.max(0, Math.min(Math.floor(position), records.length));
  const k = Math.floor(p / STRIDE);
  while (cache.n < k * STRIDE) {
    cache.tally.add(records[cache.n++]);
    if (cache.n % STRIDE === 0) cache.marks[cache.n / STRIDE] = cache.tally.clone();
  }
  const t = cache.marks[k].clone();
  for (let i = k * STRIDE; i < p; i++) t.add(records[i]);

  const lines: LineOps[] = [];
  t.lineInstr.forEach((instructions, line) => {
    if (instructions) lines.push({ line, instructions, loads: t.lineLoads[line] ?? 0, stores: t.lineStores[line] ?? 0 });
  });
  lines.sort((a, b) => b.instructions - a.instructions || a.line - b.line);
  return { totals: t.c, lines };
}
