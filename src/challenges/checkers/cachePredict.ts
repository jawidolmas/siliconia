import { cacheEngine, DEFAULT_CONFIG, parseAccesses, type CacheConfig, type CacheTrace } from "../../labs/cache/cacheEngine";
import type { Checker } from "../types";
import { isRecord, parseValue } from "./util";

const MAX_STEPS = 2000;
export const COUNT_KEYS = ["hits", "misses", "compulsory", "conflict", "capacity"] as const;
export type CountKey = (typeof COUNT_KEYS)[number];
const PARTS = ["tag", "index", "offset"] as const;
type Part = (typeof PARTS)[number];

export interface PredictCacheInput {
  /** Cache shape. Anything missing comes from the lab defaults. */
  config: Partial<Omit<CacheConfig, "source">>;
  /** Access list in the lab's trace format. */
  trace: string;
  ask: {
    counts?: CountKey[];
    /** 1-based positions in the access list whose tag, index and offset the learner must give. */
    splits?: number[];
  };
}
export interface PredictCacheSubmission {
  counts: Partial<Record<CountKey, number>>;
  splits: Record<string, Partial<Record<Part, number>>>;
}

function run(i: PredictCacheInput) {
  const cfg: CacheConfig = { ...DEFAULT_CONFIG, ...i.config, source: i.trace };
  let state = cacheEngine.init(cfg);
  const steps: CacheTrace[] = [];
  for (let n = 0; n < MAX_STEPS; n++) {
    const r = cacheEngine.step(state);
    state = r.state;
    if (state.last) steps.push(state.last);
    if (r.halted) break;
  }
  return { state, steps };
}

export const predictCache: Checker<PredictCacheInput, PredictCacheSubmission> = {
  type: "predict-cache",
  allowsHidden: false,
  maxCases: 1,
  parseSubmission(raw) {
    if (!isRecord(raw)) throw new Error('Submit an object like {"counts": {"hits": 2}}.');
    const counts: PredictCacheSubmission["counts"] = {};
    if (raw.counts !== undefined) {
      if (!isRecord(raw.counts)) throw new Error("counts must be an object.");
      for (const [k, v] of Object.entries(raw.counts)) {
        if (!(COUNT_KEYS as readonly string[]).includes(k)) throw new Error(`Unknown count "${k}". Counts: ${COUNT_KEYS.join(", ")}.`);
        counts[k as CountKey] = parseValue(v, k);
      }
    }
    const splits: PredictCacheSubmission["splits"] = {};
    if (raw.splits !== undefined) {
      if (!isRecord(raw.splits)) throw new Error("splits must be an object.");
      for (const [pos, parts] of Object.entries(raw.splits)) {
        if (!isRecord(parts)) throw new Error(`splits[${pos}] must be an object with tag, index and offset.`);
        splits[pos] = {};
        for (const [p, v] of Object.entries(parts)) {
          if (!(PARTS as readonly string[]).includes(p)) throw new Error(`Unknown address part "${p}". Parts: ${PARTS.join(", ")}.`);
          splits[pos][p as Part] = parseValue(v, `${p} of access ${pos}`);
        }
      }
    }
    return { counts, splits };
  },
  validateCase(i) {
    const errs: string[] = [];
    let n = 0;
    try { n = parseAccesses(i.trace).length; } catch (e) { return [e instanceof Error ? e.message : String(e)]; }
    if (n === 0) errs.push("trace is empty.");
    const counts = i.ask.counts ?? [], splits = i.ask.splits ?? [];
    if (counts.length + splits.length === 0) errs.push("ask is empty.");
    if (counts.some((c) => !(COUNT_KEYS as readonly string[]).includes(c))) errs.push("ask has an unknown count.");
    if (splits.some((p) => !Number.isInteger(p) || p < 1 || p > n)) errs.push(`ask.splits positions must be 1 to ${n}.`);
    if (errs.length === 0) { const { state } = run(i); if (state.error) errs.push(state.error); }
    return errs;
  },
  check(i, sub) {
    const { state, steps } = run(i);
    if (state.error) throw new Error(state.error);
    const truth: Record<CountKey, number> = {
      hits: state.hits, misses: state.misses, compulsory: state.compulsory, conflict: state.conflict, capacity: state.capacity,
    };
    const wrong: string[] = [], given: string[] = [];
    for (const k of i.ask.counts ?? []) {
      const got = sub.counts[k];
      if (got === undefined) throw new Error(`Missing ${k}.`);
      given.push(`${k}=${got}`);
      if (got !== truth[k]) wrong.push(k);
    }
    for (const pos of i.ask.splits ?? []) {
      const t = steps[pos - 1];
      const mine = sub.splits[String(pos)] ?? {};
      for (const p of PARTS) {
        const got = mine[p];
        if (got === undefined) throw new Error(`Missing ${p} of access ${pos}.`);
        given.push(`#${pos} ${p}=${got}`);
        if (got !== t[p]) wrong.push(`${p} of access ${pos}`);
      }
    }
    // Expected values and the trace are withheld: either would give the answer away.
    return { passed: wrong.length === 0, actual: given.join(", "), note: wrong.length ? `Wrong: ${wrong.join(", ")}.` : "All correct." };
  },
};
