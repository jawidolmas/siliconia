import type { StepRecord } from "./machine";

/**
 * The timeline strip's data. Everything here is read from the step records and nothing is run again: a marker says
 * what a record already says, at the position where the state shows it. Provenance is `derived`.
 */
export type MarkKind = "fault" | "free" | "alloc" | "exit" | "call" | "return";

/** One thing worth jumping to. `at` is the position it shows in: the state after that many steps. */
export interface Mark {
  kind: MarkKind;
  at: number;
  /** The C line to look at: where the heap call or fault happened, or the line a call was made from. */
  line: number | null;
  label: string;
}

/** Which mark stands for a spot when several fall on it: the most important first. */
export const MARK_PRIORITY: readonly MarkKind[] = ["fault", "free", "alloc", "exit", "call", "return"];
/** What Previous event and Next event stop at. Calls and returns are too many to step through that way. */
export const NOTABLE: ReadonlySet<MarkKind> = new Set<MarkKind>(["fault", "free", "alloc", "exit"]);

const bytes = (n: number) => `${n} byte${n === 1 ? "" : "s"}`;

/** Every call, return, allocation, free, fault and exit in the records, in order. `lineAt` names the line a call came from. */
export function marks(records: readonly StepRecord[], lineAt: (pc: number) => number | null = () => null): Mark[] {
  const out: Mark[] = [];
  for (const r of records) {
    const at = r.n + 1;
    const add = (kind: MarkKind, line: number | null, label: string) => out.push({ kind, at, line, label });
    if (r.frame?.kind === "push") add("call", lineAt(r.frame.frame.callPc), `call ${r.frame.frame.func}()`);
    else if (r.frame?.kind === "pop") add("return", r.line, `return from ${r.frame.frame.func}()`);
    if (r.heap) {
      const b = r.heap.after;
      if (b.state === "live") add("alloc", r.line, `allocate ${bytes(b.size)} as block #${r.heap.index + 1}`);
      else add("free", r.line, `free block #${r.heap.index + 1}`);
    }
    if (r.released) add("free", r.line, `free block #${r.released.index + 1}`);
    if (r.fault) add("fault", r.line, r.fault.message);
    else if (r.end === "exit") add("exit", r.line, `exit with code ${r.exitCode}`);
  }
  return out;
}

/** The next (1) or previous (-1) mark of the wanted kinds, strictly after or before `position`. */
export function neighbour(list: readonly Mark[], position: number, dir: 1 | -1, kinds: ReadonlySet<MarkKind> = NOTABLE): Mark | null {
  if (dir === 1) return list.find((m) => m.at > position && kinds.has(m.kind)) ?? null;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].at < position && kinds.has(list[i].kind)) return list[i];
  return null;
}

/**
 * The marks of one kind that fell in one slot of the strip: the first of them stands for the rest, and `count` says how many.
 * `row` is 0 or 1: neighbouring buttons that would overlap take turns on the two rows.
 */
export interface Bucket { lead: Mark; count: number; row: 0 | 1 }

/** How close two buttons may be, as a share of the strip, before they take turns on the two rows. */
export const CROWDED = 0.05;

/**
 * Groups marks in (from, to] into slots, so a long run does not become thousands of buttons. Marks of different kinds are
 * never merged: a free next to the fault it caused must stay two marks.
 */
export function bucketMarks(list: readonly Mark[], from: number, to: number, count: number): Bucket[] {
  const span = Math.max(1, to - from);
  const slots = new Map<number, Mark[]>();
  for (const m of list) {
    if (m.at <= from || m.at > to) continue;
    const slot = Math.min(count - 1, Math.floor(((m.at - from - 1) / span) * count));
    const key = slot * MARK_PRIORITY.length + MARK_PRIORITY.indexOf(m.kind);
    const found = slots.get(key);
    if (found) found.push(m); else slots.set(key, [m]);
  }
  const out = [...slots.values()].map((ms) => ({ lead: ms[0], count: ms.length, row: 0 as 0 | 1 })).sort((a, b) => a.lead.at - b.lead.at);
  for (let i = 1; i < out.length; i++) if ((out[i].lead.at - out[i - 1].lead.at) / span < CROWDED) out[i].row = out[i - 1].row === 0 ? 1 : 0;
  return out;
}

/** The number of live stack frames, at each position where it changed. The first point is 0 steps, 0 frames. */
export interface DepthPoint { at: number; depth: number }

export function depthSteps(records: readonly StepRecord[]): DepthPoint[] {
  const out: DepthPoint[] = [{ at: 0, depth: 0 }];
  let depth = 0;
  for (const r of records) {
    if (!r.frame) continue;
    depth += r.frame.kind === "push" ? 1 : -1;
    out.push({ at: r.n + 1, depth });
  }
  return out;
}

/** The depth after `at` steps. */
export function depthAt(points: readonly DepthPoint[], at: number): number {
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid].at <= at) lo = mid; else hi = mid - 1;
  }
  return points[lo].depth;
}

/** What a key does on the strip. Left and Right move one instruction, with Shift one source line. */
export type SliderMove = "instruction+" | "instruction-" | "line+" | "line-" | "start" | "end" | "event+" | "event-";

export function sliderMove(key: string, shift: boolean): SliderMove | null {
  switch (key) {
    case "ArrowRight": return shift ? "line+" : "instruction+";
    case "ArrowLeft": return shift ? "line-" : "instruction-";
    case "Home": return "start";
    case "End": return "end";
    case "PageDown": return "event+";
    case "PageUp": return "event-";
    default: return null;
  }
}

/** The position under a pointer that is `fraction` of the way along a strip from `start` to `end`. Outside the strip clamps to its ends. */
export function positionAt(fraction: number, start: number, end: number): number {
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return Math.round(start + f * (end - start));
}
