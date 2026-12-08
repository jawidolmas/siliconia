import type { SimEvent } from "../../engine/types";
import { assemble } from "../../labs/cpu/asm";
import { DATA_WORDS } from "../../labs/cpu/engine";
import { pipelineEngine, type BranchPolicy, type PipelineConfig, type PipelineFault, type PipelineState } from "../../labs/pipeline/engine";
import type { Checker } from "../types";
import { isRecord, parseValue, same32, traceLines } from "./util";

/** Pipeline challenge types. Every answer comes from the real pipeline engine. */

const MAX_CYCLES = 2100;
/** The pipeline engine stops a runaway program at this many cycles and reports a normal halt. */
const ENGINE_CYCLE_LIMIT = 2000;
export const BRANCH_POLICIES: readonly BranchPolicy[] = ["stall", "not-taken", "1-bit", "2-bit"];
export const PIPELINE_FAULT_IDS = ["none", "no-forward-exmem", "no-forward-memwb", "no-load-use-stall", "no-flush"] as const satisfies readonly PipelineFault[];

export interface PipelineRun { state: PipelineState; events: SimEvent[]; finished: boolean }

export function simulatePipeline(config: PipelineConfig): PipelineRun {
  let state = pipelineEngine.init(config);
  const events: SimEvent[] = [];
  if (state.error) return { state, events, finished: false };
  let halted = false;
  for (let i = 0; i < MAX_CYCLES && !halted; i++) {
    const r = pipelineEngine.step(state);
    state = r.state;
    events.push(...r.events);
    halted = r.halted;
  }
  const faulted = events.some((e) => e.kind === "fault");
  return { state, events, finished: !faulted && state.cycle < ENGINE_CYCLE_LIMIT };
}

const base = (source: string, forwarding: boolean, branch: BranchPolicy, fault: PipelineFault = "none"): PipelineConfig =>
  ({ source, forwarding, branch, hazardDetection: true, fault });

function checkProgram(source: string, fault: PipelineFault = "none"): string[] {
  try { assemble(source); } catch (e) { return [e instanceof Error ? e.message : String(e)]; }
  const { state, events, finished } = simulatePipeline(base(source, true, "not-taken", fault));
  if (state.error) return [state.error];
  if (!finished) return [events.find((e) => e.kind === "fault")?.detail ?? `program does not finish within ${ENGINE_CYCLE_LIMIT} cycles.`];
  return [];
}

const parseBranch = (v: unknown): BranchPolicy => {
  if (typeof v === "string" && (BRANCH_POLICIES as readonly string[]).includes(v)) return v as BranchPolicy;
  throw new Error(`Branches must be one of: ${BRANCH_POLICIES.join(", ")}.`);
};
const parseForwarding = (v: unknown): boolean => {
  if (typeof v === "boolean") return v;
  if (v === "on" || v === "true") return true;
  if (v === "off" || v === "false") return false;
  throw new Error('Forwarding must be "on" or "off".');
};

// ---------------------------------------------------------------- Predict the pipeline
export const PIPE_COUNT_KEYS = ["cycles", "retired", "stalls", "squashed", "mispredicts"] as const;
export type PipeCountKey = (typeof PIPE_COUNT_KEYS)[number];
const countOf = (s: PipelineState, k: PipeCountKey): number =>
  ({ cycles: s.cycle, retired: s.stats.retired, stalls: s.stats.stalls, squashed: s.stats.flushed, mispredicts: s.stats.mispredicts })[k];

export interface PredictPipelineInput {
  program: string;
  setup: { forwarding: boolean; branch: BranchPolicy };
  ask: { counts: PipeCountKey[] };
}
export interface PredictPipelineSubmission { counts: Record<string, number> }

export const predictPipeline: Checker<PredictPipelineInput, PredictPipelineSubmission> = {
  type: "predict-pipeline",
  allowsHidden: false,
  maxCases: 1,
  parseSubmission(raw) {
    if (!isRecord(raw) || !isRecord(raw.counts)) throw new Error('Submit an object like {"counts": {"cycles": 12}}.');
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw.counts)) {
      if (!(PIPE_COUNT_KEYS as readonly string[]).includes(k)) throw new Error(`Unknown count "${k}". Use: ${PIPE_COUNT_KEYS.join(", ")}.`);
      counts[k] = parseValue(v, k);
    }
    return { counts };
  },
  validateCase(i) {
    const errs = checkProgram(i.program);
    if (i.ask.counts.length === 0) errs.push("ask is empty.");
    for (const k of i.ask.counts) if (!(PIPE_COUNT_KEYS as readonly string[]).includes(k)) errs.push(`unknown count "${k}".`);
    return errs;
  },
  check(i, sub) {
    const { state } = simulatePipeline(base(i.program, i.setup.forwarding, i.setup.branch));
    const wrong: string[] = [], given: string[] = [];
    for (const k of i.ask.counts) {
      const got = sub.counts[k];
      if (got === undefined) throw new Error(`Missing ${k}.`);
      given.push(`${k}=${got}`);
      if (!same32(got, countOf(state, k))) wrong.push(k);
    }
    // Expected values and the trace are withheld on purpose: either would give the answer away.
    return { passed: wrong.length === 0, actual: given.join(", "), note: wrong.length ? `Wrong: ${wrong.join(", ")}.` : "All correct." };
  },
};

// ---------------------------------------------------------------- Find the pipeline bug
type Values = Record<string, number>;
export interface FindBugPipelineInput {
  program: string;
  /** Branch handling of the machine under test. Forwarding is on and hazard detection is on, apart from the injected fault. */
  branch?: BranchPolicy;
  /** What the broken pipeline really ended with. Build it with `observePipelineFault`, never by hand. */
  observed: { regs: Values; mem?: Values };
}
export interface FindBugPipelineSubmission { fault: PipelineFault }

export function observePipelineFault(program: string, fault: PipelineFault, regs: number[], mem: number[] = [], branch: BranchPolicy = "not-taken"): FindBugPipelineInput["observed"] {
  const { state } = simulatePipeline(base(program, true, branch, fault));
  return {
    regs: Object.fromEntries(regs.map((r) => [String(r), state.regs[r] | 0])),
    mem: Object.fromEntries(mem.map((w) => [String(w), state.mem[w] | 0])),
  };
}

const fmtVals = (v: Values, regs: boolean) => Object.keys(v).map((k) => `${regs ? "x" : "mem["}${k}${regs ? "" : "]"}=${v[k]}`).join(", ");
const badKeys = (keys: string[], max: number, what: string) => {
  const bad = keys.filter((k) => !/^\d+$/.test(k) || Number(k) >= max);
  return bad.length ? [`${what} index out of range (0 to ${max - 1}): ${bad.join(", ")}.`] : [];
};

export const findBugPipeline: Checker<FindBugPipelineInput, FindBugPipelineSubmission> = {
  type: "find-bug-pipeline",
  allowsHidden: true,
  parseSubmission(raw) {
    const f = isRecord(raw) ? raw.fault : raw;
    if (typeof f !== "string" || !(PIPELINE_FAULT_IDS as readonly string[]).includes(f))
      throw new Error(`Choose one fault: ${PIPELINE_FAULT_IDS.join(", ")}.`);
    return { fault: f as PipelineFault };
  },
  validateCase(i) {
    const errs = checkProgram(i.program);
    const regs = Object.keys(i.observed.regs), mem = Object.keys(i.observed.mem ?? {});
    if (regs.length + mem.length === 0) errs.push("observed is empty.");
    errs.push(...badKeys(regs, 32, "register"), ...badKeys(mem, DATA_WORDS, "memory"));
    return errs;
  },
  check(i, sub) {
    const { state, events } = simulatePipeline(base(i.program, true, i.branch ?? "not-taken", sub.fault));
    const mine: Values = {}, mineMem: Values = {};
    let ok = true;
    for (const [k, v] of Object.entries(i.observed.regs)) { mine[k] = state.regs[Number(k)] | 0; if (!same32(mine[k], v)) ok = false; }
    for (const [k, v] of Object.entries(i.observed.mem ?? {})) { mineMem[k] = state.mem[Number(k)] | 0; if (!same32(mineMem[k], v)) ok = false; }
    const join = (r: Values, m: Values) => [fmtVals(r, true), fmtVals(m, false)].filter(Boolean).join(", ");
    return {
      passed: ok,
      expected: `Observed: ${join(i.observed.regs, i.observed.mem ?? {})}`,
      actual: `With "${sub.fault}": ${join(mine, mineMem)}`,
      trace: traceLines(events),
    };
  },
};

// ---------------------------------------------------------------- Configure the pipeline
export interface ConfigurePipelineInput {
  program: string;
  /** What the learner chooses. The other setting comes from `fixed`. Together they must cover both settings. */
  free: ("forwarding" | "branch")[];
  fixed: { forwarding?: boolean; branch?: BranchPolicy };
  goal: { maxCycles?: number; maxStalls?: number; maxSquashed?: number; maxMispredicts?: number };
}
export interface ConfigurePipelineSubmission { forwarding?: boolean; branch?: BranchPolicy }

const GOAL_KEYS = { maxCycles: "cycles", maxStalls: "stalls", maxSquashed: "squashed", maxMispredicts: "mispredicts" } as const;

export const configurePipeline: Checker<ConfigurePipelineInput, ConfigurePipelineSubmission> = {
  type: "configure-pipeline",
  allowsHidden: true,
  parseSubmission(raw) {
    if (!isRecord(raw)) throw new Error('Submit an object like {"forwarding": "on", "branch": "2-bit"}.');
    const out: ConfigurePipelineSubmission = {};
    if (raw.forwarding !== undefined) out.forwarding = parseForwarding(raw.forwarding);
    if (raw.branch !== undefined) out.branch = parseBranch(raw.branch);
    return out;
  },
  validateCase(i) {
    const errs = checkProgram(i.program);
    const covered = new Set<string>([...i.free, ...Object.keys(i.fixed)]);
    for (const k of ["forwarding", "branch"]) if (!covered.has(k)) errs.push(`${k} is neither free nor fixed.`);
    for (const k of i.free) if (k in i.fixed) errs.push(`${k} is both free and fixed.`);
    if (Object.keys(i.goal).length === 0) errs.push("goal is empty.");
    return errs;
  },
  check(i, sub) {
    const setup = { ...i.fixed } as { forwarding?: boolean; branch?: BranchPolicy };
    for (const k of i.free) {
      if (sub[k] === undefined) throw new Error(`Choose ${k}.`);
      (setup as Record<string, unknown>)[k] = sub[k];
    }
    const { state, events } = simulatePipeline(base(i.program, setup.forwarding!, setup.branch!));
    const failed: string[] = [];
    const want: string[] = [];
    for (const [goalKey, countKey] of Object.entries(GOAL_KEYS)) {
      const limit = i.goal[goalKey as keyof ConfigurePipelineInput["goal"]];
      if (limit === undefined) continue;
      want.push(`${countKey} at most ${limit}`);
      if (countOf(state, countKey) > limit) failed.push(countKey);
    }
    return {
      passed: failed.length === 0,
      expected: `Goal: ${want.join(" and ")}`,
      actual: `${setup.forwarding ? "forwarding" : "no forwarding"}, ${setup.branch}: ${PIPE_COUNT_KEYS.map((k) => `${k} ${countOf(state, k)}`).join(", ")}`,
      trace: traceLines(events),
      note: failed.length ? `Too high: ${failed.join(", ")}.` : undefined,
    };
  },
};
