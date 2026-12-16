import { cacheEngine, DEFAULT_CONFIG, hex, type CacheState } from "../labs/cache/cacheEngine";
import type { SimEvent } from "../engine/types";
import type { StepRecord } from "./machine";
import { STACK_LIMIT } from "./memmap";

/** Bits needed for every address of the debugger's memory map (up to 0x7ffff). */
export const DEBUG_ADDR_BITS = 19;
/** Each cache step copies its history, so long runs are cut here and the panel says so. */
export const MAX_ACCESSES = 4000;

export interface Geometry { size: number; block: number; ways: number; stack: boolean }
export const DEFAULT_GEOMETRY: Geometry = { size: 128, block: 16, ways: 1, stack: true };

export interface LineCost { line: number; accesses: number; misses: number; compulsory: number; conflict: number; capacity: number }
export interface CacheRun { state: CacheState; events: SimEvent[]; lines: LineCost[]; cut: number }

/**
 * Run the loads and stores of the first `position` steps through the cache lab's engine, and charge each access to the
 * C line that made it. Instruction fetches and copies made inside the runtime (calloc, realloc, printing) are not included.
 */
export function runCache(records: readonly StepRecord[], position: number, g: Geometry): CacheRun {
  const made = records.slice(0, position).flatMap((r) => (r.access && (g.stack || r.access.addr < STACK_LIMIT) ? [{ ...r.access, line: r.line }] : []));
  const used = made.slice(0, MAX_ACCESSES);
  let state = cacheEngine.init({ ...DEFAULT_CONFIG, size: g.size, block: g.block, ways: g.ways, source: "R 0" });
  state = { ...state, cfg: { ...state.cfg, tagBits: DEBUG_ADDR_BITS - state.cfg.offsetBits - state.cfg.indexBits }, accesses: used.map((a) => ({ kind: a.kind, addr: a.addr, text: `${a.kind} ${hex(a.addr, 5)}` })) };
  let events: SimEvent[] = [];
  const by = new Map<number, LineCost>();
  for (const a of used) {
    const r = cacheEngine.step(state);
    state = r.state;
    events = r.events.filter((e) => e.kind !== "halt");
    if (a.line === null) continue;
    const c = by.get(a.line) ?? { line: a.line, accesses: 0, misses: 0, compulsory: 0, conflict: 0, capacity: 0 };
    c.accesses++;
    if (state.last!.missKind) { c.misses++; c[state.last!.missKind]++; }
    by.set(a.line, c);
  }
  return { state, events, lines: [...by.values()].sort((a, b) => b.misses - a.misses || a.line - b.line), cut: made.length - used.length };
}
