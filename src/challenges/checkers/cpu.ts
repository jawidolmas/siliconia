import type { SimEvent } from "../../engine/types";
import { assemble } from "../../labs/cpu/asm";
import { cpuEngine, DATA_WORDS, type FaultId } from "../../labs/cpu/engine";
import type { Checker } from "../types";
import { isRecord, parseValue, same32, traceLines } from "./util";

export const FAULT_IDS = [
  "none", "regwrite-stuck-low", "alusrc-stuck-low", "memwrite-stuck-low", "memtoreg-stuck-low", "branch-inverted", "alu-sub-as-add",
] as const satisfies readonly FaultId[];
const MAX_CYCLES = 600;
/** The CPU engine stops a runaway program at this many cycles and reports a normal halt, not an error. */
const ENGINE_CYCLE_LIMIT = 500;

export function simulateCpu(source: string, fault: FaultId) {
  let state = cpuEngine.init({ source, fault });
  const events: SimEvent[] = [];
  let halted = false;
  for (let i = 0; i < MAX_CYCLES && !halted; i++) {
    const r = cpuEngine.step(state);
    state = r.state;
    events.push(...r.events);
    halted = r.halted;
  }
  return { state, events, halted };
}

type Values = Record<string, number>;
const regName = (k: string) => `x${k}`;
const memName = (k: string) => `mem[${k}]`;

function readValues(raw: unknown, what: string): Values {
  if (raw === undefined) return {};
  if (!isRecord(raw)) throw new Error(`${what} must be an object like {"1": 5}.`);
  const out: Values = {};
  for (const [k, v] of Object.entries(raw)) out[k] = parseValue(v, `${what}[${k}]`);
  return out;
}

function checkProgram(source: string, fault: FaultId): string[] {
  try { assemble(source); } catch (e) { return [e instanceof Error ? e.message : String(e)]; }
  const { state } = simulateCpu(source, fault);
  if (state.error) return [state.error];
  if (state.cycle >= ENGINE_CYCLE_LIMIT) return [`program does not finish within ${ENGINE_CYCLE_LIMIT} cycles.`];
  return [];
}

function checkKeys(keys: string[], max: number, what: string): string[] {
  const bad = keys.filter((k) => !/^\d+$/.test(k) || Number(k) >= max);
  return bad.length ? [`${what} index out of range (0 to ${max - 1}): ${bad.join(", ")}.`] : [];
}

const fmt = (vals: Values, regs: boolean) => Object.keys(vals).map((k) => `${(regs ? regName : memName)(k)}=${vals[k]}`).join(", ");

// ---------------------------------------------------------------- Predict the execution
export interface PredictInput {
  program: string;
  fault?: FaultId;
  /** Registers and data-memory words the learner must predict. */
  ask: { regs: number[]; mem?: number[] };
}
export interface PredictSubmission { regs: Values; mem: Values }

export const predictCpu: Checker<PredictInput, PredictSubmission> = {
  type: "predict-cpu",
  allowsHidden: false,
  maxCases: 1,
  parseSubmission(raw) {
    if (!isRecord(raw)) throw new Error('Submit an object like {"regs": {"3": 8}}.');
    return { regs: readValues(raw.regs, "regs"), mem: readValues(raw.mem, "mem") };
  },
  validateCase(i) {
    const errs = checkProgram(i.program, i.fault ?? "none");
    const regs = i.ask.regs.map(String), mem = (i.ask.mem ?? []).map(String);
    if (regs.length + mem.length === 0) errs.push("ask is empty.");
    errs.push(...checkKeys(regs, 32, "register"), ...checkKeys(mem, DATA_WORDS, "memory"));
    return errs;
  },
  check(i, sub) {
    const { state } = simulateCpu(i.program, i.fault ?? "none");
    const wrong: string[] = [];
    const given: string[] = [];
    for (const r of i.ask.regs) {
      const got = sub.regs[String(r)];
      if (got === undefined) throw new Error(`Missing ${regName(String(r))}.`);
      given.push(`${regName(String(r))}=${got}`);
      if (!same32(got, state.regs[r])) wrong.push(regName(String(r)));
    }
    for (const w of i.ask.mem ?? []) {
      const got = sub.mem[String(w)];
      if (got === undefined) throw new Error(`Missing ${memName(String(w))}.`);
      given.push(`${memName(String(w))}=${got}`);
      if (!same32(got, state.mem[w])) wrong.push(memName(String(w)));
    }
    // The expected values and the trace are withheld on purpose: either one would give the answer away.
    return { passed: wrong.length === 0, actual: given.join(", "), note: wrong.length ? `Wrong: ${wrong.join(", ")}.` : "All correct." };
  },
};

// ---------------------------------------------------------------- Find the bug
export interface FindBugInput {
  program: string;
  /** What the faulty machine really ended with. Build it with `observeFault`, never by hand. */
  observed: { regs: Values; mem?: Values };
}
export interface FindBugSubmission { fault: FaultId }

/** Authoring helper: run the real simulator with a fault and record the chosen registers and memory words. */
export function observeFault(program: string, fault: FaultId, regs: number[], mem: number[] = []): FindBugInput["observed"] {
  const { state } = simulateCpu(program, fault);
  return {
    regs: Object.fromEntries(regs.map((r) => [String(r), state.regs[r] | 0])),
    mem: Object.fromEntries(mem.map((w) => [String(w), state.mem[w] | 0])),
  };
}

export const findBugCpu: Checker<FindBugInput, FindBugSubmission> = {
  type: "find-bug-cpu",
  allowsHidden: true,
  parseSubmission(raw) {
    const f = isRecord(raw) ? raw.fault : raw;
    if (typeof f !== "string" || !(FAULT_IDS as readonly string[]).includes(f))
      throw new Error(`Choose one fault: ${FAULT_IDS.join(", ")}.`);
    return { fault: f as FaultId };
  },
  validateCase(i) {
    const errs = checkProgram(i.program, "none");
    const regs = Object.keys(i.observed.regs), mem = Object.keys(i.observed.mem ?? {});
    if (regs.length + mem.length === 0) errs.push("observed is empty.");
    errs.push(...checkKeys(regs, 32, "register"), ...checkKeys(mem, DATA_WORDS, "memory"));
    return errs;
  },
  check(i, sub) {
    const { state, events } = simulateCpu(i.program, sub.fault);
    const mine: Values = {}, mineMem: Values = {};
    let ok = true;
    for (const [k, v] of Object.entries(i.observed.regs)) { mine[k] = state.regs[Number(k)] | 0; if (!same32(mine[k], v)) ok = false; }
    for (const [k, v] of Object.entries(i.observed.mem ?? {})) { mineMem[k] = state.mem[Number(k)] | 0; if (!same32(mineMem[k], v)) ok = false; }
    const join = (r: Values, m: Values) => [fmt(r, true), fmt(m, false)].filter(Boolean).join(", ");
    return {
      passed: ok,
      expected: `Observed: ${join(i.observed.regs, i.observed.mem ?? {})}`,
      actual: `With "${sub.fault}": ${join(mine, mineMem)}`,
      trace: traceLines(events),
    };
  },
};