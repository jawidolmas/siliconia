import type { SimEvent } from "../../engine/types";
import { cacheEngine, DEFAULT_CONFIG, parseAccesses, type Allocate, type CacheConfig, type Policy, type WritePolicy } from "../../labs/cache/cacheEngine";
import type { Checker } from "../types";
import { isRecord, parseValue, traceLines } from "./util";

const MAX_STEPS = 2000;
const PARAMS = ["size", "block", "ways", "policy", "write", "allocate"] as const;
type Param = (typeof PARAMS)[number];
const POLICIES: readonly Policy[] = ["lru", "fifo", "random"];
const WRITES: readonly WritePolicy[] = ["back", "through"];
const ALLOCATES: readonly Allocate[] = ["write-allocate", "no-write-allocate"];
const pow2 = (n: number) => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

export interface ConfigureCacheInput {
  /** Access list in the lab's trace format, for example "R 0x0000\nR 0x0080". */
  trace: string;
  /** Parameters the learner may choose. Everything else comes from `fixed`. */
  free: Param[];
  fixed?: Partial<Omit<CacheConfig, "source">>;
  /** Cache size budget in bytes. Stops "just make it huge". */
  maxSize: number;
  goal: { minHits?: number; maxMisses?: number; maxAmat?: number; maxMemWrites?: number };
}
export interface ConfigureCacheSubmission { size?: number; block?: number; ways?: number; policy?: Policy; write?: WritePolicy; allocate?: Allocate }

export const configureCache: Checker<ConfigureCacheInput, ConfigureCacheSubmission> = {
  type: "configure-cache",
  allowsHidden: true,
  parseSubmission(raw) {
    if (!isRecord(raw)) throw new Error('Submit an object like {"size": 128, "ways": 2}.');
    const out: ConfigureCacheSubmission = {};
    for (const k of Object.keys(raw)) if (!(PARAMS as readonly string[]).includes(k)) throw new Error(`Unknown setting "${k}". Settings: ${PARAMS.join(", ")}.`);
    for (const k of ["size", "block", "ways"] as const) {
      if (raw[k] === undefined) continue;
      const v = parseValue(raw[k], k);
      if (v < 0) throw new Error(`${k} cannot be negative.`);
      out[k] = v;
    }
    if (raw.policy !== undefined) {
      if (typeof raw.policy !== "string" || !(POLICIES as readonly string[]).includes(raw.policy)) throw new Error(`policy must be one of: ${POLICIES.join(", ")}.`);
      out.policy = raw.policy as Policy;
    }
    if (raw.write !== undefined) {
      if (typeof raw.write !== "string" || !(WRITES as readonly string[]).includes(raw.write)) throw new Error(`write must be one of: ${WRITES.join(", ")}.`);
      out.write = raw.write as WritePolicy;
    }
    if (raw.allocate !== undefined) {
      if (typeof raw.allocate !== "string" || !(ALLOCATES as readonly string[]).includes(raw.allocate)) throw new Error(`allocate must be one of: ${ALLOCATES.join(", ")}.`);
      out.allocate = raw.allocate as Allocate;
    }
    return out;
  },
  validateCase(i) {
    const errs: string[] = [];
    try { if (parseAccesses(i.trace).length === 0) errs.push("trace is empty."); } catch (e) { errs.push(e instanceof Error ? e.message : String(e)); }
    if (i.free.length === 0) errs.push("free is empty.");
    if (i.free.some((p) => !(PARAMS as readonly string[]).includes(p))) errs.push("free has an unknown setting.");
    if (!pow2(i.maxSize)) errs.push("maxSize must be a power of two.");
    if (Object.values(i.goal).every((v) => v === undefined)) errs.push("goal needs minHits, maxMisses, maxAmat or maxMemWrites.");
    return errs;
  },
  check(i, sub) {
    const used = Object.keys(sub) as Param[];
    const locked = used.find((k) => !i.free.includes(k));
    if (locked) throw new Error(`"${locked}" is fixed in this challenge. You may set: ${i.free.join(", ")}.`);
    const cfg: CacheConfig = { ...DEFAULT_CONFIG, ...i.fixed, ...sub, source: i.trace };
    if (cfg.size > i.maxSize) throw new Error(`Size ${cfg.size} B is over the ${i.maxSize} B budget.`);

    let state = cacheEngine.init(cfg);
    const events: SimEvent[] = [];
    for (let n = 0; n < MAX_STEPS; n++) {
      const r = cacheEngine.step(state);
      state = r.state;
      events.push(...r.events);
      if (r.halted) break;
    }
    if (state.error) throw new Error(state.error);

    const total = state.hits + state.misses;
    const amat = total ? cfg.hitTime + (state.misses / total) * cfg.missPenalty : 0;
    const needs: string[] = [];
    let ok = true;
    if (i.goal.minHits !== undefined) { needs.push(`at least ${i.goal.minHits} hits`); if (state.hits < i.goal.minHits) ok = false; }
    if (i.goal.maxMisses !== undefined) { needs.push(`at most ${i.goal.maxMisses} misses`); if (state.misses > i.goal.maxMisses) ok = false; }
    if (i.goal.maxMemWrites !== undefined) { needs.push(`at most ${i.goal.maxMemWrites} memory writes`); if (state.memWrites > i.goal.maxMemWrites) ok = false; }
    if (i.goal.maxAmat !== undefined) { needs.push(`AMAT at most ${i.goal.maxAmat}`); if (amat > i.goal.maxAmat + 1e-9) ok = false; }
    return {
      passed: ok,
      expected: `${needs.join(" and ")}, size up to ${i.maxSize} B`,
      actual: `${state.hits} hits, ${state.misses} misses, ${state.memWrites} memory writes, AMAT ${amat.toFixed(2)} (${cfg.size} B, ${cfg.ways === 0 ? "fully associative" : cfg.ways + "-way"}, block ${cfg.block}, ${cfg.policy})`,
      trace: traceLines(events),
    };
  },
};