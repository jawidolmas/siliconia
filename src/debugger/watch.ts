import type { Type } from "./cc/types";
import type { Machine, StepRecord } from "./machine";
import { alive, regionAt, type Selection } from "./select";

/**
 * Watches and reverse-continue. A watch pins one object (a variable, a heap block or a word of memory) and asks the recorded
 * run when its bytes changed. Everything is read from the step records: nothing runs again, and "run until it changes" or
 * "go back to the last change" is only a move to a position that the records already say. Provenance is `derived`.
 */
export interface Watch {
  name: string;
  addr: number;
  size: number;
  type?: Type;
  /** Which kind of storage it is. This decides how its life ends. */
  kind: "stack" | "heap" | "static";
  /** The record that created the storage: the call for a local, the malloc for a heap block, 0 for static data. */
  born: number;
  /**
   * The position at which the storage stops existing: the state after the function returned or the block was freed, or one
   * past the end of the run for static data. The watch looks at the records [born, until - 1).
   */
  until: number;
}

export const watchKey = (w: Pick<Watch, "addr" | "size" | "born">): string => `${w.addr}:${w.size}:${w.born}`;

/** A watch and every record that changed its bytes, in order. */
export interface Tracked { w: Watch; changes: number[] }

/** True while the storage exists in the state after `position` steps. */
export const inScope = (w: Watch, position: number): boolean => w.born < position && position < w.until;

/** One past the last position the storage lives in, found by reading the records after its birth. */
export function lifetimeEnd(records: readonly StepRecord[], kind: Watch["kind"], born: number): number {
  const never = records.length + 1;
  if (kind === "stack") {
    let depth = 1;
    for (let i = born + 1; i < records.length; i++) {
      const f = records[i].frame;
      if (!f) continue;
      depth += f.kind === "push" ? 1 : -1;
      if (depth === 0) return i + 1;
    }
    return never;
  }
  if (kind === "heap") {
    const index = records[born]?.heap?.index;
    if (index === undefined) return never;
    for (let i = born + 1; i < records.length; i++) {
      const r = records[i];
      if ((r.heap?.index === index && r.heap.after.state === "freed") || r.released?.index === index) return i + 1;
    }
  }
  return never;
}

/** A watch on what a selection follows, or null when that storage does not exist at `position`. */
export function makeWatch(m: Machine, records: readonly StepRecord[], position: number, s: Selection): Watch | null {
  if (!alive(m, records, position, s)) return null;
  const region = regionAt(m, s.addr);
  const kind = region === "stack" ? "stack" : region === "heap" ? "heap" : "static";
  return { name: s.name, addr: s.addr, size: s.size, type: s.type, kind, born: s.born, until: lifetimeEnd(records, kind, s.born) };
}

/** True when the record changed at least one byte of [addr, addr + size). Writing the value that was already there is not a change. */
export function changesValue(r: Pick<StepRecord, "mem" | "bulk">, addr: number, size: number): boolean {
  const m = r.mem;
  if (m) {
    for (let k = 0; k < m.size; k++) {
      const at = m.addr + k;
      if (at >= addr && at < addr + size && ((m.before >>> (8 * k)) & 255) !== ((m.after >>> (8 * k)) & 255)) return true;
    }
  }
  const b = r.bulk;
  if (b) {
    for (let k = 0; k < b.after.length; k++) {
      const at = b.addr + k;
      if (at >= addr && at < addr + size && b.before[k] !== b.after[k]) return true;
    }
  }
  return false;
}

/** The old and new value when the record wrote exactly the watched object and nothing else. Null for a partial write. */
export function exactChange(r: Pick<StepRecord, "mem">, w: Pick<Watch, "addr" | "size">): { before: number; after: number; size: 1 | 2 | 4 } | null {
  const m = r.mem;
  return m && m.addr === w.addr && m.size === w.size ? { before: m.before, after: m.after, size: m.size } : null;
}

/** The records that changed the watched bytes during the storage's life. */
export function changeIndices(records: readonly StepRecord[], w: Watch): number[] {
  const out: number[] = [];
  const end = Math.min(w.until - 1, records.length);
  for (let i = Math.max(0, w.born); i < end; i++) if (changesValue(records[i], w.addr, w.size)) out.push(i);
  return out;
}

export const track = (records: readonly StepRecord[], w: Watch): Tracked => ({ w, changes: changeIndices(records, w) });

/** The position in a sorted list of the first value that is at least `n`. */
function lowerBound(list: readonly number[], n: number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < n) lo = mid + 1; else hi = mid; }
  return lo;
}

/** The next change that has not run yet at `position`. */
export function nextChange(changes: readonly number[], position: number): number | null {
  const k = lowerBound(changes, position);
  return k < changes.length ? changes[k] : null;
}

/**
 * The last change before the state we are in. A change that is the very last step applied (we stand just after it) is skipped,
 * so pressing back again goes to the one before instead of staying where it is.
 */
export function prevChange(changes: readonly number[], position: number): number | null {
  const k = lowerBound(changes, position - 1);
  return k > 0 ? changes[k - 1] : null;
}

/** Where a move landed, and why it stopped there. */
export interface Move {
  /** The position to go to. */
  to: number;
  reason: "changed" | "scope" | "end" | "created";
  watch: Watch;
  /** The record that changed it, when `reason` is "changed". */
  index?: number;
}

/**
 * "Run until it changes": the nearest change ahead of `position` in any of the watches, as the state just after it. With none
 * ahead, the point just before the nearest watched object goes out of scope (or the end of the run), so the learner can see
 * what is left. Null when nothing is ahead at all.
 */
export function runUntilChange(tracked: readonly Tracked[], position: number): Move | null {
  let best: Move | null = null;
  for (const { w, changes } of tracked) {
    const i = nextChange(changes, position);
    if (i !== null && (best === null || best.reason !== "changed" || i + 1 < best.to)) best = { to: i + 1, reason: "changed", watch: w, index: i };
  }
  if (best) return best;
  for (const { w } of tracked) {
    const to = w.until - 1;
    if (to > position && (best === null || to < best.to)) best = { to, reason: w.kind === "static" ? "end" : "scope", watch: w };
  }
  return best;
}

/**
 * "Go back to the last change": the nearest change behind the state in any watch, as the state just after it. With none behind,
 * the state just after the nearest watched object was created. Null when there is nothing behind (`home` is where the run starts).
 */
export function reverseToChange(tracked: readonly Tracked[], position: number, home: number): Move | null {
  let best: Move | null = null;
  for (const { w, changes } of tracked) {
    const i = prevChange(changes, position);
    if (i !== null && (best === null || best.reason !== "changed" || i + 1 > best.to)) best = { to: i + 1, reason: "changed", watch: w, index: i };
  }
  if (best) return best;
  for (const { w } of tracked) {
    const to = Math.max(w.born + 1, home);
    if (to < position && (best === null || to > best.to)) best = { to, reason: "created", watch: w };
  }
  return best;
}
