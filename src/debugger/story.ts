import { decode } from "./isa";
import type { Machine, StepRecord } from "./machine";
import { DATA_BASE, MEM_SIZE, regionOf } from "./memmap";
import { describeAddress, type DebugInfo, type Frame } from "./vars";

/**
 * The line story's data: what one source line did, read from the step records. Nothing is run again and nothing is
 * guessed. Provenance is `derived`, like the timeline.
 */

/** Call depth before each record: 0 in the startup code, 1 in `main`. Calls are `jal ra`, returns are `jalr zero, ra`. */
export function callDepths(records: readonly StepRecord[]): Int32Array {
  const out = new Int32Array(records.length);
  let depth = 0;
  records.forEach((r, i) => {
    out[i] = depth;
    if (r.fault) return;
    const d = decode(r.word);
    if (!d) return;
    if (d.fmt === "JAL" && d.rd === 1) depth++;
    else if (d.fmt === "JALR" && d.rd === 0 && d.rs1 === 1 && depth > 0) depth--;
  });
  return out;
}

/** One time the run went through a line: the records [from, to). Calls made from the line are part of the visit. */
export interface Visit { line: number; from: number; to: number }

/**
 * Every visit to `line`, in the order they start. A visit is one activation of the line: the run stays on it at the same
 * call depth, and goes through the calls the line makes (the callee's instructions have other lines, and may even be the
 * same line again, as in recursion, so visits can nest). It ends when the run moves to another line, leaves the function, or
 * jumps backwards without leaving the line (a loop written on one line starts a new visit each turn).
 */
export function visitsOf(records: readonly StepRecord[], depth: Int32Array, line: number): Visit[] {
  const out: Visit[] = [];
  /** The visit still going at each call depth, and the last record of it at that depth. */
  const open: ({ v: Visit; last: number } | undefined)[] = [];
  for (let i = 0; i < records.length; i++) {
    const d = depth[i];
    for (let k = open.length - 1; k > d; k--) { const o = open[k]; if (o) o.v.to = i; }
    if (open.length > d + 1) open.length = d + 1;
    const o = open[d];
    if (records[i].line === line) {
      const turned = !!o && o.last === i - 1 && records[o.last].nextPc <= records[o.last].pc;
      if (o && !turned) { o.last = i; continue; }
      if (o) o.v.to = i;
      const v: Visit = { line, from: i, to: records.length };
      out.push(v);
      open[d] = { v, last: i };
    } else if (o) {
      o.v.to = i;
      open[d] = undefined;
    }
  }
  return out;
}

/** One row of a visit: an instruction of the line itself, or a whole call made from it, folded into one row. */
export type StoryRow =
  | { kind: "step"; index: number }
  | { kind: "call"; from: number; to: number; func: string; lines: [number, number] | null };

export function storyRows(records: readonly StepRecord[], depth: Int32Array, v: Visit): StoryRow[] {
  const base = depth[v.from];
  const rows: StoryRow[] = [];
  let i = v.from;
  while (i < v.to) {
    if (depth[i] <= base) { rows.push({ kind: "step", index: i }); i++; continue; }
    let j = i, lo = Infinity, hi = -Infinity, func = "";
    for (; j < v.to && depth[j] > base; j++) {
      const r = records[j];
      if (r.line !== null) { lo = Math.min(lo, r.line); hi = Math.max(hi, r.line); }
      if (!func && r.frame?.kind === "push") func = r.frame.frame.func;
    }
    rows.push({ kind: "call", from: i, to: j, func: func || "a function", lines: lo <= hi ? [lo, hi] : null });
    i = j;
  }
  return rows;
}

/** Where a visit stands at `position` steps: finished, being run right now, or not started. */
export type VisitState = "done" | "running" | "later";
export const visitState = (v: { from: number; to: number }, position: number): VisitState =>
  position >= v.to ? "done" : position > v.from ? "running" : "later";

/**
 * The visit to show: the innermost one being run right now, else the one that finished last, else the first one that has not
 * started. -1 when the line has none.
 */
export function currentVisit(list: readonly Visit[], position: number): number {
  let running = -1, done = -1;
  list.forEach((v, k) => {
    if (v.from < position && position < v.to) running = k;
    else if (v.to <= position && (done < 0 || v.to > list[done].to || (v.to === list[done].to && v.from > list[done].from))) done = k;
  });
  return running >= 0 ? running : done >= 0 ? done : list.length ? 0 : -1;
}

/** What a visit has done so far, counting only the steps already run at `position`. */
export interface Tally { own: number; inCalls: number; loads: number; stores: number; regWrites: number }

export function tally(records: readonly StepRecord[], rows: readonly StoryRow[], position: number): Tally {
  const t: Tally = { own: 0, inCalls: 0, loads: 0, stores: 0, regWrites: 0 };
  for (const row of rows) {
    if (row.kind === "call") { t.inCalls += Math.max(0, Math.min(row.to, position) - row.from); continue; }
    if (row.index >= position) continue;
    const r = records[row.index];
    t.own++;
    if (r.access?.kind === "R") t.loads++;
    if (r.access?.kind === "W") t.stores++;
    if (r.reg) t.regWrites++;
  }
  return t;
}

/** What hovering a row points at in the other panels: a register, a run of bytes, an instruction. */
export interface Hover { reg?: number; addr?: number; size?: number; pc?: number }

export const hoverOf = (r: StepRecord): Hover => ({ pc: r.pc, reg: r.reg?.reg, addr: r.mem?.addr ?? r.access?.addr, size: r.mem?.size ?? r.access?.size });

/** True when the hovered bytes overlap [addr, addr + size). */
export const hotBytes = (h: Hover | null, addr: number, size: number): boolean =>
  !!h && h.addr !== undefined && h.addr < addr + size && h.addr + (h.size ?? 1) > addr;

export const hotReg = (h: Hover | null, reg: number): boolean => !!h && h.reg === reg;
export const hotPc = (h: Hover | null, pc: number): boolean => !!h && h.pc === pc;

/** A value written by an instruction: signed, and for anything that could be an address, with the address beside it. */
export function showValue(value: number, size = 4): string {
  const bits = size * 8, u = size === 4 ? value >>> 0 : value;
  const signed = size === 4 ? value | 0 : u >= 2 ** (bits - 1) ? u - 2 ** bits : u;
  const addr = size === 4 && u >= DATA_BASE && u < MEM_SIZE;
  return addr ? `${signed} (0x${u.toString(16).padStart(8, "0")})` : String(signed);
}

const hex = (n: number) => "0x" + (n >>> 0).toString(16).padStart(8, "0");

/**
 * The program's name for the address each of the records touched, as it was at that moment: the frames that were live
 * then, and the heap blocks that already existed. `indices` must be in increasing order. An address the program has no
 * name for is given as its hex value and region.
 */
export function addressLabels(records: readonly StepRecord[], indices: readonly number[], m: Machine, debug: DebugInfo | undefined): Map<number, string> {
  const out = new Map<number, string>();
  const stack: Frame[] = [];
  const blocks = m.allocations();
  let k = 0;
  for (let i = 0; k < indices.length && i < records.length; i++) {
    if (i === indices[k]) {
      k++;
      const r = records[i], addr = r.mem?.addr ?? r.access?.addr;
      if (addr !== undefined) {
        const region = regionOf(addr, m.codeEnd, m.rodataEnd);
        let label: string | undefined;
        if (region === "heap") {
          let b = -1;
          blocks.forEach((x, j) => { if (addr >= x.addr && addr < x.addr + Math.max(1, x.cap) && x.allocStep <= i) b = j; });
          if (b >= 0) label = `heap #${b + 1}${addr > blocks[b].addr ? ` +${addr - blocks[b].addr}` : ""}`;
        } else if (debug) label = describeAddress(debug, stack, addr)?.label;
        out.set(i, label ?? `${hex(addr)} (${region})`);
      }
    }
    const f = records[i].frame;
    if (f) { if (f.kind === "push") stack.push(f.frame); else stack.pop(); }
  }
  return out;
}
